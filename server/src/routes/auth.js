import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import nodemailer from "nodemailer";
import { pool } from "../db.js";
import { requireAuth } from "../middleware/requireAuth.js";

const router = Router();

const USERNAME_RE = /^[A-Za-z0-9_.-]{3,30}$/;

const makeToken = (user) =>
  jwt.sign({ sub: user.id, role: user.role }, process.env.JWT_SECRET, {
    expiresIn: "7d",
  });

// Default username = the part of the CTU email before the @, cleaned up
// so it passes the database format check.
function usernameFromEmail(email) {
  const base = email.split("@")[0].replace(/[^A-Za-z0-9_.-]/g, "_").slice(0, 30);
  return base.padEnd(3, "_");
}

router.post("/register", async (req, res) => {
  try {
    const { full_name, password, recovery_email } = req.body;
    const email = (req.body.email ?? "").trim().toLowerCase();

    if (!full_name || !email || !password || password.length < 8 || !recovery_email) {
      return res
        .status(400)
        .json({ error: "Missing fields, or password shorter than 8." });
    }

    const hash = await bcrypt.hash(password, 10);
    const baseUsername = usernameFromEmail(email);

    // If another user already took that username, retry with a short number.
    for (let attempt = 0; attempt < 4; attempt++) {
      const username =
        attempt === 0
          ? baseUsername
          : `${baseUsername.slice(0, 25)}${Math.floor(1000 + Math.random() * 9000)}`;
      try {
        const { rows } = await pool.query(
          `INSERT INTO users (full_name, username, email, password_hash, recovery_email)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING id, full_name, username, email, role`,
          [full_name.trim(), username, email, hash, recovery_email.trim().toLowerCase()],
        );
        return res.status(201).json({ user: rows[0], token: makeToken(rows[0]) });
      } catch (err) {
        if (err.code === "23505" && err.constraint === "users_username_lower_key") continue;
        throw err;
      }
    }
    res.status(409).json({ error: "Could not create a username. Try again." });
  } catch (err) {
    if (err.code === "23505")
      return res
        .status(409)
        .json({ error: "That email is already registered.", field: "email" });
    if (err.code === "23514")
      return res
        .status(400)
        .json({ error: "Use your CTU email (name@ctu.edu.ph).", field: "email" });
    console.error(err);
    res.status(500).json({ error: "Server error." });
  }
});

router.post("/login", async (req, res) => {
  try {
    const { email = "", password = "" } = req.body;
    const { rows } = await pool.query(
      `SELECT id, full_name, username, email, role, is_active, disabled_at, password_hash
       FROM users WHERE email = $1 AND deleted_at IS NULL`,
      [email.trim().toLowerCase()],
    );
    const user = rows[0];
    const ok =
      user &&
      user.is_active &&
      !user.disabled_at &&
      (await bcrypt.compare(password, user.password_hash));
    if (!ok) return res.status(401).json({ error: "Invalid email or password." });

    delete user.password_hash;
    delete user.disabled_at;
    res.json({ user, token: makeToken(user) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error." });
  }
});

// Who am I? Used when the app opens and right after login.
router.get("/me", requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, full_name, username, email, role, is_active, created_at
       FROM users WHERE id = $1 AND deleted_at IS NULL`,
      [req.user.id],
    );
    const user = rows[0];
    if (!user || !user.is_active)
      return res.status(401).json({ error: "Account not available." });
    res.json({ user });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error." });
  }
});

router.patch("/me", requireAuth, async (req, res) => {
  try {
    const full_name = (req.body.full_name ?? "").trim();
    const email = (req.body.email ?? "").trim().toLowerCase();
    const username =
      req.body.username === undefined ? null : String(req.body.username).trim();
    if (!full_name || !email)
      return res.status(400).json({ error: "Name and email are required." });
    if (username !== null && !USERNAME_RE.test(username))
      return res.status(400).json({
        error: "Username: 3-30 letters, numbers, dots, dashes or underscores.",
        field: "username",
      });
    const { rows } = await pool.query(
      `UPDATE users SET full_name = $1, email = $2, username = COALESCE($3, username)
       WHERE id = $4 AND is_active AND disabled_at IS NULL AND deleted_at IS NULL
       RETURNING id, full_name, username, email, role, created_at`,
      [full_name, email, username, req.user.id],
    );
    if (!rows[0]) return res.status(401).json({ error: "Account not available." });
    res.json({ user: rows[0] });
  } catch (err) {
    if (err.code === "23505")
      return res.status(409).json(
        err.constraint === "users_username_lower_key"
          ? { error: "That username is taken.", field: "username" }
          : { error: "That email is already used by another account.", field: "email" },
      );
    if (err.code === "23514")
      return res.status(400).json({
        error:
          err.constraint === "users_full_name_not_blank"
            ? "Please enter your name."
            : "Use your CTU email (name@ctu.edu.ph).",
        field: err.constraint === "users_full_name_not_blank" ? "fullName" : "email",
      });
    console.error(err);
    res.status(500).json({ error: "Server error." });
  }
});

// ---------------------------------------------------------------------
// DELETE /auth/me  { password }
// Permanently deletes the caller's OWN account. The target comes from the
// verified token only, so no request can address somebody else's account.
// Personal data is erased, sessions die immediately (requireAuth re-reads
// the row on every request), and authored content is removed while other
// people's threads and the anonymous numbering stay intact.
// ---------------------------------------------------------------------
router.delete("/me", requireAuth, async (req, res) => {
  const password = String(req.body?.password ?? "");
  if (!password)
    return res
      .status(400)
      .json({ error: "Enter your password to confirm.", field: "password" });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const found = await client.query(
      `SELECT id, email, is_active, disabled_at, deleted_at, password_hash
       FROM users WHERE id = $1 FOR UPDATE`,
      [req.user.id],
    );
    const user = found.rows[0];
    if (!user || !user.is_active || user.disabled_at || user.deleted_at) {
      await client.query("ROLLBACK");
      return res.status(401).json({ error: "Account not available." });
    }
    if (!(await bcrypt.compare(password, user.password_hash))) {
      await client.query("ROLLBACK");
      return res
        .status(400)
        .json({ error: "Password is incorrect.", field: "password" });
    }

    // Activity with no value once the person is gone.
    await client.query("DELETE FROM reactions WHERE user_id = $1", [user.id]);
    await client.query(
      "DELETE FROM otp_codes WHERE user_id = $1 OR email = $2",
      [user.id, user.email],
    );

    // Present in some deployments, unused by the current mobile API.
    const optional = await client.query(
      `SELECT to_regclass('public.blocks')         AS blocks,
              to_regclass('public.push_tokens')    AS push_tokens,
              to_regclass('public.comment_reports') AS comment_reports`,
    );
    if (optional.rows[0].blocks)
      await client.query(
        "DELETE FROM blocks WHERE blocker_id = $1 OR blocked_id = $1",
        [user.id],
      );
    if (optional.rows[0].push_tokens)
      await client.query("DELETE FROM push_tokens WHERE user_id = $1", [user.id]);

    // Authored content is hidden, not physically removed: the rows keep
    // other people's comment threads and anonymous numbering coherent.
    const confessions = await client.query(
      `UPDATE confessions
       SET deleted_at = NOW(), deleted_by = $1, deleted_reason = 'account_deleted'
       WHERE author_id = $1 AND deleted_at IS NULL
       RETURNING id`,
      [user.id],
    );
    if (confessions.rowCount)
      await client.query(
        `UPDATE reports SET status = 'dismissed', resolved_at = NOW()
         WHERE status = 'open'
           AND confession_id IN (SELECT id FROM confessions WHERE author_id = $1)`,
        [user.id],
      );
    if (optional.rows[0].comment_reports)
      await client.query(
        `UPDATE comment_reports SET status = 'dismissed', resolved_at = NOW()
         WHERE status = 'open'
           AND comment_id IN (SELECT id FROM comments WHERE author_id = $1)`,
        [user.id],
      );
    // Older schemas have only deleted_at on comments; newer ones also track
    // who deleted them and why, which the admin screens rely on.
    const commentCols = await client.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'comments'
         AND column_name IN ('deleted_by', 'deleted_reason')`,
    );
    const hasDeletedBy = commentCols.rows.some((r) => r.column_name === "deleted_by");
    const hasDeletedReason = commentCols.rows.some(
      (r) => r.column_name === "deleted_reason",
    );
    const commentSets = ["deleted_at = NOW()"];
    if (hasDeletedBy) commentSets.push("deleted_by = $1");
    if (hasDeletedReason) commentSets.push("deleted_reason = 'account_deleted'");
    await client.query(
      `UPDATE comments SET ${commentSets.join(", ")}
       WHERE author_id = $1 AND deleted_at IS NULL`,
      [user.id],
    );

    // Erase the identity. The old email and username become free again, and
    // the unguessable hash keeps the tombstone unusable even if a future
    // query forgets to check deleted_at.
    const unusableHash = await bcrypt.hash(
      crypto.randomBytes(32).toString("hex"),
      10,
    );
    const suffix = user.id.replace(/-/g, "");
    await client.query(
      `UPDATE users
       SET full_name = 'Deleted account',
           email = $2,
           username = $3,
           password_hash = $4,
           recovery_email = $2,
           is_active = FALSE,
           disabled_at = NOW(),
           disabled_by = id,
           disabled_reason = 'self_deleted',
           deleted_at = NOW()
       WHERE id = $1`,
      [
        user.id,
        `deleted+${user.id}@ctu.edu.ph`,
        `deleted_${suffix.slice(0, 20)}`,
        unusableHash,
      ],
    );

    await client.query("COMMIT");
    res.json({ ok: true });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error(err);
    res.status(500).json({ error: "Server error." });
  } finally {
    client.release();
  }
});

// ---------------------------------------------------------------------
// Password recovery (OTP sent to the recovery Gmail)
// POST /auth/forgot-password  { email, recovery_email }  -> emails a 6-digit code
// POST /auth/reset-password   { email, otp, newPassword } -> checks the code, sets the password
// ---------------------------------------------------------------------
const OTP_MINUTES = 5;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_SECONDS = 60;

let mailer;
const getMailer = () =>
  (mailer ??= nodemailer.createTransport({
    service: "gmail",
    auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
  }));

router.post("/forgot-password", async (req, res) => {
  try {
    const email = String(req.body.email ?? "").trim().toLowerCase();
    const recovery = String(req.body.recovery_email ?? "").trim().toLowerCase();
    if (!email || !recovery)
      return res.status(400).json({ error: "Enter your CTU email and recovery Gmail." });

    const { rows } = await pool.query(
      `SELECT id, recovery_email FROM users
       WHERE email = $1 AND recovery_email = $2
         AND is_active AND disabled_at IS NULL AND deleted_at IS NULL`,
      [email, recovery],
    );
    if (!rows[0])
      return res
        .status(400)
        .json({ error: "No account found matching that CTU email and Recovery Gmail." });
    const user = rows[0];

    // Don't let someone spam a person's inbox with codes.
    const recent = await pool.query(
      `SELECT 1 FROM otp_codes
       WHERE user_id = $1 AND purpose = 'reset_password'
         AND created_at > NOW() - make_interval(secs => $2)`,
      [user.id, OTP_RESEND_SECONDS],
    );
    if (recent.rowCount)
      return res
        .status(429)
        .json({ error: "Please wait a minute before asking for another code." });

    const otp = String(crypto.randomInt(100000, 1000000)); // secure 6-digit code
    const codeHash = await bcrypt.hash(otp, 10);
    const expiresAt = new Date(Date.now() + OTP_MINUTES * 60 * 1000);

    await pool.query(
      `DELETE FROM otp_codes WHERE user_id = $1 AND purpose = 'reset_password'`,
      [user.id],
    );
    const ins = await pool.query(
      `INSERT INTO otp_codes (user_id, email, purpose, code_hash, expires_at)
       VALUES ($1, $2, 'reset_password', $3, $4) RETURNING id`,
      [user.id, email, codeHash, expiresAt],
    );

    try {
      await getMailer().sendMail({
        from: `"CTU Confessions" <${process.env.EMAIL_USER}>`,
        to: user.recovery_email,
        subject: "Your Password Reset Code",
        html: `
          <h2>Password Reset</h2>
          <p>Your 6-digit verification code is:</p>
          <h1 style="color: #b91c1c; font-size: 32px; letter-spacing: 5px;">${otp}</h1>
          <p>This code expires in ${OTP_MINUTES} minutes. If you didn't ask for it, ignore this email.</p>
        `,
      });
    } catch (mailErr) {
      console.error("Could not send OTP email:", mailErr);
      await pool.query("DELETE FROM otp_codes WHERE id = $1", [ins.rows[0].id]);
      return res
        .status(502)
        .json({ error: "We couldn't send the email. Please try again in a moment." });
    }

    res.status(200).json({ message: "OTP sent successfully." });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error." });
  }
});

router.post("/reset-password", async (req, res) => {
  try {
    const email = String(req.body.email ?? "").trim().toLowerCase();
    const otp = String(req.body.otp ?? "").trim();
    const newPassword = String(req.body.newPassword ?? "");
    if (!email || !otp || newPassword.length < 8)
      return res.status(400).json({ error: "Missing fields or password too short." });

    const bad = { error: "Invalid or expired OTP." };
    const userRes = await pool.query(
      `SELECT id FROM users
       WHERE email = $1 AND is_active AND disabled_at IS NULL AND deleted_at IS NULL`,
      [email],
    );
    if (!userRes.rows[0]) return res.status(400).json(bad);
    const userId = userRes.rows[0].id;

    const { rows } = await pool.query(
      `SELECT id, code_hash, attempts FROM otp_codes
       WHERE user_id = $1 AND purpose = 'reset_password'
         AND expires_at > NOW() AND used_at IS NULL
       ORDER BY created_at DESC LIMIT 1`,
      [userId],
    );
    const record = rows[0];
    if (!record) return res.status(400).json(bad);
    if (record.attempts >= OTP_MAX_ATTEMPTS)
      return res
        .status(429)
        .json({ error: "Too many wrong tries. Please request a new code." });

    if (!(await bcrypt.compare(otp, record.code_hash))) {
      await pool.query("UPDATE otp_codes SET attempts = attempts + 1 WHERE id = $1", [record.id]);
      return res.status(400).json(bad);
    }

    const hash = await bcrypt.hash(newPassword, 10);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("UPDATE users SET password_hash = $1 WHERE id = $2", [hash, userId]);
      await client.query("UPDATE otp_codes SET used_at = NOW() WHERE id = $1", [record.id]);
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      client.release();
    }

    res.status(200).json({ message: "Password updated successfully." });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error." });
  }
});

export default router;
