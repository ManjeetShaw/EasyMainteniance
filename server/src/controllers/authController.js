import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { audit } from '../utils/audit.js';

const sign = (user) =>
  jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });

const publicUser = (u) => ({
  id: u._id, name: u.name, email: u.email, role: u.role, flat: u.flat, mustChangePassword: u.mustChangePassword,
});

export async function login(req, res) {
  const email = String(req.body.email || '').toLowerCase().trim();
  const password = String(req.body.password || '');
  if (!email || !password) return res.status(400).json({ message: 'Email and password are required' });

  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user || !user.isActive || !(await user.verifyPassword(password))) {
    return res.status(401).json({ message: 'Invalid email or password' });
  }
  user.lastLoginAt = new Date();
  await user.save();
  req.user = user;
  await audit(req, { action: 'LOGIN', entityType: 'User', entityId: user._id });
  res.json({ token: sign(user), user: publicUser(user) });
}

export const me = (req, res) => res.json({ user: publicUser(req.user) });

export async function changePassword(req, res) {
  const { currentPassword, newPassword } = req.body;
  if (!newPassword || newPassword.length < 8) {
    return res.status(400).json({ message: 'New password must be at least 8 characters' });
  }
  const user = await User.findById(req.user._id).select('+passwordHash');
  if (!(await user.verifyPassword(currentPassword || ''))) {
    return res.status(401).json({ message: 'Current password is incorrect' });
  }
  user.passwordHash = await User.hash(newPassword);
  user.mustChangePassword = false;
  await user.save();
  await audit(req, { action: 'PASSWORD_CHANGED', entityType: 'User', entityId: user._id });
  res.json({ message: 'Password updated' });
}
