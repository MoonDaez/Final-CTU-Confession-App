import { Router } from "express";
import { pool } from "../db.js";

// Mounted behind requireAuth + requireAdmin (see index.js).
// Admins NEVER see author_id, names, emails or reporter ids. Accounts are
// shown only as a 6-character alias.
const router = Router();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DELETE_REASONS = ["names-person", "harassment", "spam", "inappropriate"];
const ACCOUNT_REASONS = ["repeated-harassment", "repeated-violations", "spam"];

router.param("id", (req, res, next, id) =>
  UUID_RE.test(id) ? next() : res.status(404).json({ error: "Not found." }),
);

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Wraps a handler so thrown HttpErrors become clean JSON responses.
const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: "Server error." });
  }
};

// An admin action and its moderation_log row always succeed or fail together.
async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const out = await fn(client);
    await client.query("COMMIT");
    return out;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// Posts the author deleted themselves (or deleted with their account) are
// not moderation items.
const NOT_SELF_DELETED =
  `c.deleted_reason IS DISTINCT FROM 'author'
   AND c.deleted_reason IS DISTINCT FROM 'account_deleted'`;
const DISMISSED_AT = `(SELECT MAX(r.resolved_at) FROM reports r
                       WHERE r.confession_id = q.confession_id AND r.status = 'dismissed')`;

// ---- GET /admin/summary  (badge on the Admin tab) ------------------------
router.get("/summary", handle(async (req, res) => {
  const posts = await pool.query(
    `SELECT COUNT(*)::int AS pending
     FROM admin_report_queue q JOIN confessions c ON c.id = q.confession_id
     WHERE q.tab = 'pending' AND ${NOT_SELF_DELETED}`,
  );
  const comments = await pool.query(
    `SELECT COUNT(DISTINCT cr.comment_id)::int AS pending
     FROM comment_reports cr JOIN comments cm ON cm.id = cr.comment_id
     WHERE cr.status = 'open' AND cm.deleted_at IS NULL`,
  );
  res.json({ pending: posts.rows[0].pending + comments.rows[0].pending });
}));

// ---- GET /admin/reports?tab=pending|resolved|dismissed --------------------
router.get("/reports", handle(async (req, res) => {
  const tab = ["pending", "resolved", "dismissed"].includes(req.query.tab)
    ? req.query.tab
    : "pending";

  const counts = { pending: 0, resolved: 0, dismissed: 0 };
  const c = await pool.query(
    `SELECT q.tab, COUNT(*)::int AS n
     FROM admin_report_queue q JOIN confessions c ON c.id = q.confession_id
     WHERE ${NOT_SELF_DELETED} GROUP BY q.tab`,
  );
  c.rows.forEach((r) => (counts[r.tab] = r.n));

  const order =
    tab === "pending"
      ? "q.open_reports DESC, q.last_reported_at DESC"
      : tab === "resolved"
        ? "c.deleted_at DESC"
        : `${DISMISSED_AT} DESC NULLS LAST`;

  const { rows } = await pool.query(
    `SELECT q.confession_id AS id,
            q.confession_no::int AS number,
            q.total_reports::int AS "totalReports",
            q.open_reports::int AS "openReports",
            q.reported_again AS "reportedAgain",
            q.last_reported_at AS "lastReportedAt",
            q.top_reason AS "topReason",
            CASE WHEN q.tab = 'resolved' THEN NULL ELSE q.body END AS text,
            c.deleted_at AS "deletedAt",
            c.deleted_reason AS "deletedReason",
            ${DISMISSED_AT} AS "dismissedAt"
     FROM admin_report_queue q
     JOIN confessions c ON c.id = q.confession_id
     WHERE q.tab = $1 AND ${NOT_SELF_DELETED}
     ORDER BY ${order}`,
    [tab],
  );
  res.json({ tab, counts, reports: rows });
}));

// ---- GET /admin/reports/:id  (detail; :id = confession id) ----------------
router.get("/reports/:id", handle(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT q.confession_id AS id,
            q.confession_no::int AS number,
            q.body AS text,
            q.posted_at AS "postedAt",
            q.tab,
            q.total_reports::int AS "totalReports",
            q.open_reports::int AS "openReports",
            q.reported_again AS "reportedAgain",
            c.deleted_at AS "deletedAt",
            c.deleted_reason AS "deletedReason",
            ${DISMISSED_AT} AS "dismissedAt"
     FROM admin_report_queue q JOIN confessions c ON c.id = q.confession_id
     WHERE q.confession_id = $1`,
    [req.params.id],
  );
  const report = rows[0];
  if (!report) throw new HttpError(404, "Report not found.");

  // Reasons breakdown: only the open reports if any, otherwise all of them.
  const reasons = await pool.query(
    `SELECT reason, COUNT(*)::int AS count FROM reports
     WHERE confession_id = $1 AND ($2::boolean = FALSE OR status = 'open')
     GROUP BY reason ORDER BY count DESC`,
    [req.params.id, report.openReports > 0],
  );
  res.json({ report: { ...report, reasons: reasons.rows } });
}));

// ---- POST /admin/reports/:id/dismiss  (also the "Undo" target is reopen) --
router.post("/reports/:id/dismiss", handle(async (req, res) => {
  await tx(async (db) => {
    const r = await db.query(
      `UPDATE reports SET status = 'dismissed', resolved_by = $2, resolved_at = NOW()
       WHERE confession_id = $1 AND status = 'open'`,
      [req.params.id, req.user.id],
    );
    if (!r.rowCount) throw new HttpError(409, "No pending reports on this confession.");
    await db.query(
      `INSERT INTO moderation_log (admin_id, confession_id, action) VALUES ($1, $2, 'dismissed')`,
      [req.user.id, req.params.id],
    );
  });
  res.json({ ok: true });
}));

// ---- POST /admin/reports/:id/reopen ---------------------------------------
router.post("/reports/:id/reopen", handle(async (req, res) => {
  await tx(async (db) => {
    const r = await db.query(
      `UPDATE reports SET status = 'open', resolved_by = NULL, resolved_at = NULL
       WHERE confession_id = $1 AND status = 'dismissed'`,
      [req.params.id],
    );
    if (!r.rowCount) throw new HttpError(409, "Nothing to reopen.");
    await db.query(
      `INSERT INTO moderation_log (admin_id, confession_id, action) VALUES ($1, $2, 'reopened')`,
      [req.user.id, req.params.id],
    );
  });
  res.json({ ok: true });
}));

// ---- POST /admin/confessions/:id/delete  { reason } -----------------------
router.post("/confessions/:id/delete", handle(async (req, res) => {
  const reason = req.body.reason;
  if (!DELETE_REASONS.includes(reason)) throw new HttpError(400, "Pick a reason.");
  await tx(async (db) => {
    const r = await db.query(
      `UPDATE confessions SET deleted_at = NOW(), deleted_by = $2, deleted_reason = $3
       WHERE id = $1 AND deleted_at IS NULL`,
      [req.params.id, req.user.id, reason],
    );
    if (!r.rowCount) throw new HttpError(409, "Already deleted, or not found.");
    await db.query(
      `UPDATE reports SET status = 'removed', resolved_by = $2, resolved_at = NOW()
       WHERE confession_id = $1 AND status = 'open'`,
      [req.params.id, req.user.id],
    );
    await db.query(
      `INSERT INTO moderation_log (admin_id, confession_id, action, reason)
       VALUES ($1, $2, 'deleted', $3)`,
      [req.user.id, req.params.id, reason],
    );
  });
  res.json({ ok: true });
}));

// ---- POST /admin/confessions/:id/restore -----------------------------------
// Brings the post back and puts its reports back to Pending.
router.post("/confessions/:id/restore", handle(async (req, res) => {
  await tx(async (db) => {
    const { rows } = await db.query(
      `SELECT deleted_at, deleted_reason FROM confessions WHERE id = $1 FOR UPDATE`,
      [req.params.id],
    );
    if (!rows[0]) throw new HttpError(404, "Confession not found.");
    if (!rows[0].deleted_at) throw new HttpError(409, "This confession is not deleted.");
    if (rows[0].deleted_reason === "author")
      throw new HttpError(409, "The author deleted this post. It can't be restored.");
    if (rows[0].deleted_reason === "account_deleted")
      throw new HttpError(409, "The author deleted their account. It can't be restored.");

    await db.query(
      `UPDATE confessions SET deleted_at = NULL, deleted_by = NULL, deleted_reason = NULL
       WHERE id = $1`,
      [req.params.id],
    );
    await db.query(
      `UPDATE reports SET status = 'open', resolved_by = NULL, resolved_at = NULL
       WHERE confession_id = $1 AND status = 'removed'`,
      [req.params.id],
    );
    await db.query(
      `INSERT INTO moderation_log (admin_id, confession_id, action) VALUES ($1, $2, 'restored')`,
      [req.user.id, req.params.id],
    );
  });
  res.json({ ok: true });
}));

// ---- GET /admin/log?filter=all|deleted|dismissed|restored -----------------
router.get("/log", handle(async (req, res) => {
  const filter = ["deleted", "dismissed", "restored"].includes(req.query.filter)
    ? req.query.filter
    : null;
  const actions = filter
    ? [filter, `comment_${filter}`]
    : null;
  const { rows } = await pool.query(
    `SELECT m.id, m.action, m.reason, m.created_at AS "createdAt",
            c.confession_no::int AS number,
            CASE WHEN m.target_user_id IS NOT NULL
                 THEN UPPER(SUBSTR(MD5(m.target_user_id::text), 1, 6)) END AS alias
     FROM moderation_log m
     LEFT JOIN confessions c ON c.id = m.confession_id
     WHERE ($1::text[] IS NULL OR m.action = ANY($1))
     ORDER BY m.created_at DESC
     LIMIT 100`,
    [actions],
  );
  res.json({ log: rows });
}));

// ---- GET /admin/accounts?tab=flagged|deleted --------------------------------
router.get("/accounts", handle(async (req, res) => {
  const deletedTab = req.query.tab === "deleted";
  const counts = await pool.query(
    `SELECT COUNT(*) FILTER (WHERE disabled_at IS NULL)::int AS flagged,
            COUNT(*) FILTER (WHERE disabled_at IS NOT NULL)::int AS deleted
     FROM admin_flagged_accounts`,
  );
  const { rows } = await pool.query(
    `SELECT account_id AS id, alias,
            disabled_at AS "disabledAt", disabled_reason AS "disabledReason",
            deleted_confessions::int AS "deletedConfessions",
            reports_received::int AS "reportsReceived",
            open_reports::int AS "openReports"
     FROM admin_flagged_accounts
     WHERE (disabled_at IS NOT NULL) = $1::boolean
     ORDER BY deleted_confessions DESC, reports_received DESC`,
    [deletedTab],
  );
  res.json({
    tab: deletedTab ? "deleted" : "flagged",
    counts: counts.rows[0],
    accounts: rows.map((a) => ({
      ...a,
      badge: a.deletedConfessions >= 1
        ? `${a.deletedConfessions} ${a.deletedConfessions === 1 ? "STRIKE" : "STRIKES"}`
        : "WATCH",
    })),
  });
}));

// ---- GET /admin/accounts/:id -------------------------------------------------
router.get("/accounts/:id", handle(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT account_id AS id, alias,
            disabled_at AS "disabledAt", disabled_reason AS "disabledReason",
            deleted_confessions::int AS "deletedConfessions",
            reports_received::int AS "reportsReceived",
            open_reports::int AS "openReports"
     FROM admin_flagged_accounts WHERE account_id = $1`,
    [req.params.id],
  );
  if (!rows[0]) throw new HttpError(404, "Account not found.");
  const deleted = await pool.query(
    `SELECT confession_no::int AS number, deleted_reason AS reason, deleted_at AS "deletedAt"
     FROM confessions
     WHERE author_id = $1 AND deleted_at IS NOT NULL
       AND deleted_by IS DISTINCT FROM author_id
     ORDER BY deleted_at DESC`,
    [req.params.id],
  );
  res.json({
    account: {
      ...rows[0],
      status: rows[0].disabledAt ? "DELETED" : "ACTIVE",
      deletedList: deleted.rows,
    },
  });
}));

// ---- POST /admin/accounts/:id/delete  { reason }  ("Delete account") ----------
// Blocks login, hides their confessions from the feed. Nothing is erased.
router.post("/accounts/:id/delete", handle(async (req, res) => {
  const reason = req.body.reason;
  if (!ACCOUNT_REASONS.includes(reason)) throw new HttpError(400, "Pick a reason.");
  await tx(async (db) => {
    const r = await db.query(
      `UPDATE users
       SET is_active = FALSE, disabled_at = NOW(), disabled_by = $2, disabled_reason = $3
       WHERE id = $1 AND role = 'student' AND disabled_at IS NULL`,
      [req.params.id, req.user.id, reason],
    );
    if (!r.rowCount) throw new HttpError(409, "Account not found, or already deleted.");
    await db.query(
      `INSERT INTO moderation_log (admin_id, target_user_id, action, reason)
       VALUES ($1, $2, 'account_disabled', $3)`,
      [req.user.id, req.params.id, reason],
    );
  });
  res.json({ ok: true });
}));

// ---- POST /admin/accounts/:id/keep  ("Keep account": clears the flag) ----------
router.post("/accounts/:id/keep", handle(async (req, res) => {
  await tx(async (db) => {
    const r = await db.query(
      `UPDATE users SET flags_cleared_at = NOW()
       WHERE id = $1 AND role = 'student' AND disabled_at IS NULL`,
      [req.params.id],
    );
    if (!r.rowCount) throw new HttpError(409, "Account not found, or already deleted.");
    await db.query(
      `INSERT INTO moderation_log (admin_id, target_user_id, action)
       VALUES ($1, $2, 'account_kept')`,
      [req.user.id, req.params.id],
    );
  });
  res.json({ ok: true });
}));

// ---- Comment reports ------------------------------------------------------
// One row per reported comment. The author is shown only as an alias.
const COMMENT_ROW = `
  SELECT cm.id,
         cm.confession_id AS "confessionId",
         c.confession_no::int AS "confessionNumber",
         cm.body AS text,
         cm.created_at AS "createdAt",
         cm.deleted_at AS "deletedAt",
         cm.deleted_reason AS "deletedReason",
         c.body AS "confessionText",
         u.is_active AS "authorActive",
         UPPER(SUBSTR(MD5(cm.author_id::text), 1, 6)) AS alias,
         COUNT(*)::int AS "totalReports",
         COUNT(*) FILTER (WHERE cr.status = 'open')::int AS "openReports",
         (ARRAY_AGG(cr.reason ORDER BY cr.created_at DESC))[1] AS "topReason",
         MAX(cr.created_at) AS "lastReportedAt",
         (SELECT MAX(cr2.resolved_at) FROM comment_reports cr2
           WHERE cr2.comment_id = cm.id AND cr2.status = 'dismissed') AS "dismissedAt"
  FROM comment_reports cr
  JOIN comments cm ON cm.id = cr.comment_id
  JOIN confessions c ON c.id = cm.confession_id
  JOIN users u ON u.id = cm.author_id
  WHERE cm.deleted_reason IS DISTINCT FROM 'account_deleted'
  GROUP BY cm.id, c.confession_no, c.body, u.is_active`;

const commentStatus = (r) =>
  r.openReports > 0 ? "open" : r.deletedAt ? "removed" : "dismissed";

// GET /admin/comments?tab=open|removed|dismissed
router.get("/comments", handle(async (req, res) => {
  const tab = ["open", "removed", "dismissed"].includes(req.query.tab)
    ? req.query.tab
    : "open";

  const { rows } = await pool.query(COMMENT_ROW);
  const counted = rows.map((r) => ({ ...r, status: commentStatus(r) }));
  const counts = { open: 0, removed: 0, dismissed: 0 };
  counted.forEach((r) => (counts[r.status] += 1));

  const key = tab === "removed" ? "deletedAt" : tab === "dismissed" ? "dismissedAt" : "lastReportedAt";
  const comments = counted
    .filter((r) => r.status === tab)
    .sort((a, b) => String(b[key] ?? "").localeCompare(String(a[key] ?? "")));

  res.json({ tab, counts, comments });
}));

// GET /admin/comments/:id  (detail; :id = comment id)
router.get("/comments/:id", handle(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT * FROM (${COMMENT_ROW}) x WHERE x.id = $1`,
    [req.params.id],
  );
  const comment = rows[0];
  if (!comment) throw new HttpError(404, "Comment not found.");

  const reasons = await pool.query(
    `SELECT reason, COUNT(*)::int AS count FROM comment_reports
     WHERE comment_id = $1 AND ($2::boolean = FALSE OR status = 'open')
     GROUP BY reason ORDER BY count DESC`,
    [req.params.id, comment.openReports > 0],
  );
  res.json({
    comment: { ...comment, status: commentStatus(comment), reasons: reasons.rows },
  });
}));

// POST /admin/comments/:id/delete  { reason }
router.post("/comments/:id/delete", handle(async (req, res) => {
  const reason = req.body.reason;
  if (!DELETE_REASONS.includes(reason)) throw new HttpError(400, "Pick a reason.");
  await tx(async (db) => {
    const { rows } = await db.query(
      `SELECT confession_id, deleted_at, deleted_reason FROM comments
       WHERE id = $1 FOR UPDATE`,
      [req.params.id],
    );
    const comment = rows[0];
    if (!comment) throw new HttpError(404, "Comment not found.");
    if (comment.deleted_at) throw new HttpError(409, "This comment is already deleted.");

    await db.query(
      `UPDATE comments SET deleted_at = NOW(), deleted_by = $2, deleted_reason = $3
       WHERE id = $1`,
      [req.params.id, req.user.id, reason],
    );
    await db.query(
      `UPDATE comment_reports SET status = 'removed', resolved_by = $2, resolved_at = NOW()
       WHERE comment_id = $1 AND status = 'open'`,
      [req.params.id, req.user.id],
    );
    await db.query(
      `INSERT INTO moderation_log (admin_id, confession_id, action, reason)
       VALUES ($1, $2, 'comment_deleted', $3)`,
      [req.user.id, comment.confession_id, reason],
    );
  });
  res.json({ ok: true });
}));

// POST /admin/comments/:id/dismiss
router.post("/comments/:id/dismiss", handle(async (req, res) => {
  await tx(async (db) => {
    const { rows } = await db.query(
      `SELECT confession_id FROM comments WHERE id = $1 FOR UPDATE`,
      [req.params.id],
    );
    if (!rows[0]) throw new HttpError(404, "Comment not found.");
    const r = await db.query(
      `UPDATE comment_reports SET status = 'dismissed', resolved_by = $2, resolved_at = NOW()
       WHERE comment_id = $1 AND status = 'open'`,
      [req.params.id, req.user.id],
    );
    if (!r.rowCount) throw new HttpError(409, "No pending reports on this comment.");
    await db.query(
      `INSERT INTO moderation_log (admin_id, confession_id, action)
       VALUES ($1, $2, 'comment_dismissed')`,
      [req.user.id, rows[0].confession_id],
    );
  });
  res.json({ ok: true });
}));

// POST /admin/comments/:id/restore
router.post("/comments/:id/restore", handle(async (req, res) => {
  await tx(async (db) => {
    const { rows } = await db.query(
      `SELECT confession_id, deleted_at, deleted_reason FROM comments
       WHERE id = $1 FOR UPDATE`,
      [req.params.id],
    );
    const comment = rows[0];
    if (!comment) throw new HttpError(404, "Comment not found.");
    if (!comment.deleted_at) throw new HttpError(409, "This comment is not deleted.");
    if (comment.deleted_reason === "account_deleted")
      throw new HttpError(409, "The author deleted their account. It can't be restored.");

    await db.query(
      `UPDATE comments SET deleted_at = NULL, deleted_by = NULL, deleted_reason = NULL
       WHERE id = $1`,
      [req.params.id],
    );
    await db.query(
      `UPDATE comment_reports SET status = 'open', resolved_by = NULL, resolved_at = NULL
       WHERE comment_id = $1 AND status = 'removed'`,
      [req.params.id],
    );
    await db.query(
      `INSERT INTO moderation_log (admin_id, confession_id, action)
       VALUES ($1, $2, 'comment_restored')`,
      [req.user.id, comment.confession_id],
    );
  });
  res.json({ ok: true });
}));

export default router;
