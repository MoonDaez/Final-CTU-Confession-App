import jwt from "jsonwebtoken";
import { pool } from "../db.js";

// Checks the token AND the database on every request, so a disabled account
// is locked out immediately and a promoted/demoted role applies right away.
export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Not logged in." });

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ error: "Session expired. Please log in again." });
  }

  try {
    const { rows } = await pool.query(
      `SELECT id, role FROM users
       WHERE id = $1 AND is_active AND disabled_at IS NULL AND deleted_at IS NULL`,
      [payload.sub],
    );
    if (!rows[0]) return res.status(401).json({ error: "Account not available." });
    req.user = { id: rows[0].id, role: rows[0].role }; // role comes from the DB
    next();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error." });
  }
}
