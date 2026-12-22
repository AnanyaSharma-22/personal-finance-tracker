import jwt from 'jsonwebtoken';
import { query } from '../config/db.js';

// The only roles our application knows about.
export const ROLES = Object.freeze({
  ADMIN: 'admin',
  USER: 'user',
  READ_ONLY: 'read-only',
});

const VALID_ROLES = Object.values(ROLES);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Same error shape as the central error handler in app.js.
function sendError(res, status, message, code) {
  return res.status(status).json({ success: false, error: { message, code } });
}

/**
 * Authentication: "Who are you?"
 * Expects the header:  Authorization: Bearer <token>
 * 1. Verifies the token's signature and expiry.
 * 2. Loads the user's CURRENT role from PostgreSQL (the role inside the
 *    token may be out of date if an admin changed it).
 * On success, sets req.user = { id, role } using the database values.
 */
export async function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    return sendError(res, 401, 'Authentication token is missing', 'TOKEN_MISSING');
  }

  // Expected format: "Bearer <token>"
  const [scheme, token] = authHeader.split(' ');
  if (!/^Bearer$/i.test(scheme) || !token) {
    return sendError(res, 401, 'Authorization header must be: Bearer <token>', 'INVALID_AUTH_HEADER');
  }

  if (!process.env.JWT_SECRET) {
    // Server misconfiguration → central error handler returns 500.
    throw new Error('JWT_SECRET is not configured');
  }

  let payload;
  try {
    // Checks the signature AND the expiry. Only HS256 is accepted.
    payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return sendError(res, 401, 'Your session has expired. Please log in again', 'TOKEN_EXPIRED');
    }
    return sendError(res, 401, 'Invalid authentication token', 'INVALID_TOKEN');
  }

  // The token must contain a valid user id (UUID).
  if (typeof payload.id !== 'string' || !UUID_PATTERN.test(payload.id)) {
    return sendError(res, 401, 'Invalid authentication token', 'INVALID_TOKEN');
  }

  // Look up the user's CURRENT role. Only id and role are selected (no password_hash).
  // If the database fails, the error is thrown to the central handler (500),
  // so a database outage is never mistaken for "not logged in".
  const result = await query('SELECT id, role FROM users WHERE id = $1', [payload.id]);
  const user = result.rows[0];

  if (!user) {
    return sendError(res, 401, 'This account no longer exists. Please log in again', 'USER_NOT_FOUND');
  }

  if (!VALID_ROLES.includes(user.role)) {
    return sendError(res, 401, 'Invalid authentication token', 'INVALID_TOKEN');
  }

  // Trusted values from the database, not from the token.
  req.user = { id: user.id, role: user.role };
  return next();
}

/**
 * Authorization: "Are you allowed to do this?"
 * Usage: authorizeRoles('admin', 'user')
 * Must run AFTER authenticateToken.
 */
export function authorizeRoles(...allowedRoles) {
  // Catch typos like 'readonly' when the server starts, not in production.
  const unknown = allowedRoles.filter((role) => !VALID_ROLES.includes(role));
  if (unknown.length > 0) {
    throw new Error(`authorizeRoles: unknown role(s): ${unknown.join(', ')}`);
  }

  return (req, res, next) => {
    if (!req.user) {
      return sendError(res, 401, 'Authentication required', 'NOT_AUTHENTICATED');
    }

    if (!allowedRoles.includes(req.user.role)) {
      return sendError(res, 403, 'You do not have permission to perform this action', 'FORBIDDEN');
    }

    return next();
  };
}