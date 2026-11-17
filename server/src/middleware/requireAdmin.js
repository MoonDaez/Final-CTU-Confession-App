// Use AFTER requireAuth. req.user.role is read from the database there.
export function requireAdmin(req, res, next) {
  if (req.user?.role !== "admin")
    return res.status(403).json({ error: "Admins only." });
  next();
}
