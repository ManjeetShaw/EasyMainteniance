import jwt from 'jsonwebtoken';
import User from '../models/User.js';

export async function protect(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ message: 'Not authenticated' });
    const { id } = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(id);
    if (!user || !user.isActive) return res.status(401).json({ message: 'Account unavailable' });
    req.user = user;
    next();
  } catch {
    res.status(401).json({ message: 'Invalid or expired token' });
  }
}

export const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user?.role) ? next() : res.status(403).json({ message: 'Forbidden' });

export const adminOnly = requireRole('ADMIN');

// Residents may only touch their own flat's data. Use on any :flatId route.
export function ownFlatOrAdmin(param = 'flatId') {
  return (req, res, next) => {
    if (req.user.role === 'ADMIN') return next();
    if (req.user.flat && String(req.user.flat) === req.params[param]) return next();
    res.status(403).json({ message: 'You can only view your own flat' });
  };
}
