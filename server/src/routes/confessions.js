import { Router } from "express";
import { pool } from "../db.js";

// Mounted behind requireAuth, so req.user.id is always set.
const router = Router();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REACTIONS = ["heart", "laugh", "sad"];
const REPORT_REASONS = ["names-person", "harassment", "hate", "explicit", "spam", "other"];

router.param("id", (req, res, next, id) =>
  UUID_RE.test(id) ? next() : res.status(404).json({ error: "Not found." }),
);

// ---- helpers ---------------------------------------------------------
// Public confession shape. author_id is NEVER selected. `mine` and
// `myReactions` are only about the person asking.
const FEED_SELECT = `
  SELECT f.id,
         f.confession_no::int AS number,
         f.created_at,
         f.category,
         f.body AS text,
         f.hearts::int,
         f.laughs::int,
         f.sads::int,
         f.comment_count::int AS comment_count,
         (c.author_id = $1) AS mine,
         ARRAY(SELECT r.type FROM reactions r
               WHERE r.confession_id = f.id AND r.user_id = $1) AS my
  FROM confession_feed f
  JOIN confessions c ON c.id = f.id`;

const toConfession = (r) => ({
  id: r.id,
  number: r.number,
  createdAt: r.created_at,
  category: r.category,
  text: r.text,
  hearts: r.hearts,
  laughs: r.laughs,
  sads: r.sads,
  commentCount: r.comment_count,
  mine: r.mine,
  myReactions: {
    heart: r.my.includes("heart"),
    laugh: r.my.includes("laugh"),
    sad: r.my.includes("sad"),
  },
});

async function getConfession(id, userId) {
  const { rows } = await pool.query(`${FEED_SELECT} WHERE f.id = $2`, [userId, id]);
  return rows[0] ? toConfession(rows[0]) : null;
}

// "Anonymous #N": N is the order in which each person first commented on
// THIS confession. It is stable, unique per thread, and reveals no identity.
async function listComments(confessionId, userId) {
  const { rows } = await pool.query(
    `WITH firsts AS (
       SELECT author_id,
              ROW_NUMBER() OVER (ORDER BY MIN(created_at), author_id) AS n
       FROM comments WHERE confession_id = $1
       GROUP BY author_id
     )
     SELECT cm.id, cm.body AS text, cm.created_at, f.n::int AS anon_no,
            (cm.author_id = $2) AS mine
     FROM comments cm
     JOIN firsts f ON f.author_id = cm.author_id
     WHERE cm.confession_id = $1 AND cm.deleted_at IS NULL
     ORDER BY cm.created_at`,
    [confessionId, userId],
  );
  return rows.map((r) => ({
    id: r.id,
    author: r.mine ? "You · Anonymous" : `Anonymous #${r.anon_no}`,
    text: r.text,
    createdAt: r.created_at,
    mine: r.mine,
  }));
}

const fail = (res, err) => {
  console.error(err);
  res.status(500).json({ error: "Server error." });
};

// ---- GET /confessions?category=&sort=trending|newest&q=&limit=&offset= --
router.get("/", async (req, res) => {
  try {
    const params = [req.user.id];
    const where = [];

    // Posts this person already reported stay hidden from their feed.
    where.push(
      `NOT EXISTS (SELECT 1 FROM reports rp
                   WHERE rp.confession_id = f.id AND rp.reporter_id = $1)`,
    );

    const category = String(req.query.category ?? "");
    if (category && category !== "All") {
      params.push(category);
      where.push(`f.category = $${params.length}`);
    }

    const q = String(req.query.q ?? "").trim();
    if (q) {
      const num = q.match(/^#?(\d{1,9})$/);
      if (num) {
        params.push(Number(num[1]));
        where.push(`f.confession_no = $${params.length}`);
      } else {
        params.push(`%${q.replace(/[\\%_]/g, "\\$&")}%`);
        where.push(`f.body ILIKE $${params.length}`);
      }
    }

    const order =
      req.query.sort === "trending"
        ? "(f.hearts + f.comment_count) DESC, f.created_at DESC" // formula still to confirm
        : "f.created_at DESC";

    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 30, 1), 100);
    const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
    params.push(limit, offset);

    const { rows } = await pool.query(
      `${FEED_SELECT}
       ${where.length ? "WHERE " + where.join(" AND ") : ""}
       ORDER BY ${order}
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    res.json({ confessions: rows.map(toConfession) });
  } catch (err) {
    fail(res, err);
  }
});

// ---- GET /confessions/mine  (Profile: stats + my own list) -------------
router.get("/mine", async (req, res) => {
  try {
    const stats = await pool.query(
      `SELECT confessions::int, hearts::int, comments::int
       FROM user_profile_stats WHERE user_id = $1`,
      [req.user.id],
    );
    const { rows } = await pool.query(
      `${FEED_SELECT} WHERE c.author_id = $1 ORDER BY f.created_at DESC`,
      [req.user.id],
    );
    res.json({
      stats: stats.rows[0] ?? { confessions: 0, hearts: 0, comments: 0 },
      confessions: rows.map(toConfession),
    });
  } catch (err) {
    fail(res, err);
  }
});

// ---- POST /confessions  { text, category } -----------------------------
router.post("/", async (req, res) => {
  try {
    const text = String(req.body.text ?? req.body.body ?? "").trim();
    const category = String(req.body.category ?? "");
    if (!text || text.length > 400)
      return res.status(400).json({ error: "Write 1 to 400 characters.", field: "text" });

    const ins = await pool.query(
      `INSERT INTO confessions (author_id, category_id, body)
       SELECT $1, id, $3 FROM categories WHERE name = $2
       RETURNING id`,
      [req.user.id, category, text],
    );
    if (!ins.rows[0])
      return res.status(400).json({ error: "Pick a category.", field: "category" });

    res.status(201).json({ confession: await getConfession(ins.rows[0].id, req.user.id) });
  } catch (err) {
    fail(res, err);
  }
});

// ---- DELETE /confessions/:id  (the author removes their own post) -------
// Soft delete. Open reports on it are closed so admins don't see it.
router.delete("/:id", async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const del = await client.query(
      `UPDATE confessions
       SET deleted_at = NOW(), deleted_by = $2, deleted_reason = 'author'
       WHERE id = $1 AND author_id = $2 AND deleted_at IS NULL`,
      [req.params.id, req.user.id],
    );
    if (!del.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Post not found." });
    }
    await client.query(
      `UPDATE reports SET status = 'removed', resolved_at = NOW()
       WHERE confession_id = $1 AND status = 'open'`,
      [req.params.id],
    );
    await client.query("COMMIT");
    res.json({ ok: true });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    fail(res, err);
  } finally {
    client.release();
  }
});

// ---- POST /confessions/:id/reactions  { type } (toggles on/off) ---------
router.post("/:id/reactions", async (req, res) => {
  try {
    const type = req.body.type;
    if (!REACTIONS.includes(type))
      return res.status(400).json({ error: "Unknown reaction." });
    if (!(await getConfession(req.params.id, req.user.id)))
      return res.status(404).json({ error: "Post not found." });

    const del = await pool.query(
      `DELETE FROM reactions WHERE confession_id = $1 AND user_id = $2 AND type = $3`,
      [req.params.id, req.user.id, type],
    );
    if (!del.rowCount)
      await pool.query(
        `INSERT INTO reactions (confession_id, user_id, type) VALUES ($1, $2, $3)
         ON CONFLICT DO NOTHING`,
        [req.params.id, req.user.id, type],
      );
    res.json({ confession: await getConfession(req.params.id, req.user.id) });
  } catch (err) {
    fail(res, err);
  }
});

// ---- GET /confessions/:id/comments --------------------------------------
router.get("/:id/comments", async (req, res) => {
  try {
    if (!(await getConfession(req.params.id, req.user.id)))
      return res.status(404).json({ error: "Post not found." });
    res.json({ comments: await listComments(req.params.id, req.user.id) });
  } catch (err) {
    fail(res, err);
  }
});

// ---- POST /confessions/:id/comments  { text } ---------------------------
router.post("/:id/comments", async (req, res) => {
  try {
    const text = String(req.body.text ?? req.body.body ?? "").trim();
    if (!text || text.length > 300)
      return res.status(400).json({ error: "Write 1 to 300 characters." });
    if (!(await getConfession(req.params.id, req.user.id)))
      return res.status(404).json({ error: "Post not found." });

    const ins = await pool.query(
      `INSERT INTO comments (confession_id, author_id, body) VALUES ($1, $2, $3) RETURNING id`,
      [req.params.id, req.user.id, text],
    );
    const all = await listComments(req.params.id, req.user.id);
    res.status(201).json({ comment: all.find((c) => c.id === ins.rows[0].id) });
  } catch (err) {
    fail(res, err);
  }
});

// ---- POST /confessions/:id/report  { reason, details? } -----------------
// Anonymous both ways. Reporting twice is silently ignored.
router.post("/:id/report", async (req, res) => {
  try {
    const reason = req.body.reason;
    const details = String(req.body.details ?? "").trim().slice(0, 255) || null;
    if (!REPORT_REASONS.includes(reason))
      return res.status(400).json({ error: "Pick a reason." });
    if (!(await getConfession(req.params.id, req.user.id)))
      return res.status(404).json({ error: "Post not found." });

    await pool.query(
      `INSERT INTO reports (confession_id, reporter_id, reason, details)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (confession_id, reporter_id) DO NOTHING`,
      [req.params.id, req.user.id, reason, details],
    );
    res.status(201).json({ ok: true });
  } catch (err) {
    fail(res, err);
  }
});

export default router;
