// Rejects anyone whose profiles.role isn't admin. Mount after authMiddleware,
// which sets req.user.role.
const requireAdmin = (req, res, next) =>
  req.user?.role === 'admin'
    ? next()
    : res.status(403).json({ error: 'Forbidden' });

module.exports = { requireAdmin };
