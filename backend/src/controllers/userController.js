import { query } from '../config/db.js';
import { ROLES } from '../middleware/authMiddleWare.js';

const VALID_ROLES = Object.values(ROLES); // ['admin', 'user', 'read-only']
const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const MAX_PAGE = 100000;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Safe columns only. password_hash is NEVER selected.
const USER_COLUMNS = 'id, name, email, role, created_at, updated_at';

/* ------------------------------------------------------------------
 * Small helpers
 * ------------------------------------------------------------------ */

function sendError(res, status, message, code) {
  return res.status(status).json({ success: false, error: { message, code } });
}

function isAdmin(user) {
  return user.role === ROLES.ADMIN;
}

function isValidUuid(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

// Returns the default if missing, a number if valid, or null if invalid.
function parsePositiveInteger(value, defaultValue) {
  if (value === undefined) return defaultValue;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
  return Number(value);
}

/* ------------------------------------------------------------------
 * GET /api/users
 * Admin only. Query: page, limit, search (name or email)
 * ------------------------------------------------------------------ */
export async function getUsers(req, res) {
  // Backup check; the route middleware also enforces admin-only.
  if (!isAdmin(req.user)) {
    return sendError(res, 403, 'You do not have permission to perform this action', 'FORBIDDEN');
  }

  const page = parsePositiveInteger(req.query.page, DEFAULT_PAGE);
  const limit = parsePositiveInteger(req.query.limit, DEFAULT_LIMIT);

  if (page === null || page < 1 || page > MAX_PAGE) {
    return sendError(res, 400, `page must be a whole number between 1 and ${MAX_PAGE}`, 'VALIDATION_ERROR');
  }
  if (limit === null || limit < 1 || limit > MAX_LIMIT) {
    return sendError(res, 400, `limit must be a whole number between 1 and ${MAX_LIMIT}`, 'VALIDATION_ERROR');
  }

  const params = [];
  let whereClause = '';

  const { search } = req.query;
  if (search !== undefined) {
    if (typeof search !== 'string' || search.trim().length > 100) {
      return sendError(res, 400, 'search must be text of at most 100 characters', 'VALIDATION_ERROR');
    }
    const term = search.trim();
    if (term) {
      // Escape LIKE wildcards so "%" or "_" typed by the admin are searched literally.
      const escaped = term.replace(/[\\%_]/g, '\\$&');
      params.push(`%${escaped}%`);
      whereClause = 'WHERE name ILIKE $1 OR email ILIKE $1';
    }
  }

  const offset = (page - 1) * limit;
  const countSql = `SELECT COUNT(*)::int AS total FROM users ${whereClause}`;
  const dataSql = `
    SELECT ${USER_COLUMNS}
    FROM users
    ${whereClause}
    ORDER BY created_at DESC
    LIMIT $${params.length + 1} OFFSET $${params.length + 2}
  `;

  const [countResult, dataResult] = await Promise.all([
    query(countSql, params),
    query(dataSql, [...params, limit, offset]),
  ]);

  const total = countResult.rows[0].total;
  const totalPages = Math.ceil(total / limit);

  return res.status(200).json({
    success: true,
    message: 'Users retrieved successfully',
    data: {
      users: dataResult.rows,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    },
  });
}

/* ------------------------------------------------------------------
 * GET /api/users/:id
 * Admin only.
 * ------------------------------------------------------------------ */
export async function getUserById(req, res) {
  if (!isAdmin(req.user)) {
    return sendError(res, 403, 'You do not have permission to perform this action', 'FORBIDDEN');
  }

  const { id } = req.params;
  if (!isValidUuid(id)) {
    return sendError(res, 400, 'Invalid user id', 'INVALID_ID');
  }

  const result = await query(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [id]);

  if (result.rowCount === 0) {
    return sendError(res, 404, 'User not found', 'USER_NOT_FOUND');
  }

  return res.status(200).json({
    success: true,
    message: 'User retrieved successfully',
    data: { user: result.rows[0] },
  });
}

/* ------------------------------------------------------------------
 * PUT /api/users/:id/role
 * Admin only. Body: { role }
 * ------------------------------------------------------------------ */
export async function updateUserRole(req, res) {
  if (!isAdmin(req.user)) {
    return sendError(res, 403, 'You do not have permission to perform this action', 'FORBIDDEN');
  }

  const { id } = req.params;
  if (!isValidUuid(id)) {
    return sendError(res, 400, 'Invalid user id', 'INVALID_ID');
  }

  const { role } = req.body ?? {};
  if (!VALID_ROLES.includes(role)) {
    return sendError(res, 400, `role is required and must be one of: ${VALID_ROLES.join(', ')}`, 'VALIDATION_ERROR');
  }

  // An admin cannot remove their own admin role. This also guarantees the
  // system always keeps at least one admin (the one making the request).
  if (id.toLowerCase() === req.user.id.toLowerCase() && role !== ROLES.ADMIN) {
    return sendError(res, 400, 'You cannot remove your own admin role', 'CANNOT_CHANGE_OWN_ROLE');
  }

  const result = await query(
    `UPDATE users SET role = $1 WHERE id = $2 RETURNING ${USER_COLUMNS}`,
    [role, id]
  );

  if (result.rowCount === 0) {
    return sendError(res, 404, 'User not found', 'USER_NOT_FOUND');
  }

  return res.status(200).json({
    success: true,
    message: 'User role updated successfully. The change applies when the user next logs in.',
    data: { user: result.rows[0] },
  });
}