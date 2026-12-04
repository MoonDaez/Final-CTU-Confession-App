import { Router } from "express";
import { pool } from "../db.js";

const router = Router();

const PLATFORMS = ["ios", "android"];

// POST /notifications/register  { token, platform }
// One token per device; if the device logs into another account, move it.
router.post("/register", async (req, res) => {
  try {
    const token = String(req.body.token ?? "").trim();
    const platform = String(req.body.platform ?? "");
    if (!/^Expo(nent)?PushToken\[.+\]$/.test(token))
      return res.status(400).json({ error: "Invalid push token." });
    if (!PLATFORMS.includes(platform))
      return res.status(400).json({ error: "Unknown platform." });

    await pool.query(
      `INSERT INTO push_tokens (user_id, token, platform)
       VALUES ($1, $2, $3)
       ON CONFLICT (token) DO UPDATE
         SET user_id = EXCLUDED.user_id,
             platform = EXCLUDED.platform,
             updated_at = NOW()`,
      [req.user.id, token, platform],
    );
    res.status(201).json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error." });
  }
});

// DELETE /notifications  { token }  — called on logout.
router.delete("/", async (req, res) => {
  try {
    const token = String(req.body?.token ?? "").trim();
    if (!token) return res.status(400).json({ error: "Missing token." });
    await pool.query(
      `DELETE FROM push_tokens WHERE token = $1 AND user_id = $2`,
      [token, req.user.id],
    );
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error." });
  }
});

export default router;
