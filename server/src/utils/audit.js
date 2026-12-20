import AuditLog from '../models/AuditLog.js';

export function audit(req, { action, entityType, entityId, before, after, reason }, session) {
  return AuditLog.create(
    [{ actor: req.user?._id, action, entityType, entityId, before, after, reason, ip: req.ip }],
    session ? { session } : undefined
  );
}
