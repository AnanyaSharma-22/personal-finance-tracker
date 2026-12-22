import { query } from '../config/db.js';
import { redisClient } from '../config/redis.js';
import { ROLES } from '../middleware/authMiddleWare.js';

const CATEGORY_TYPES = ['income', 'expense'];
const CATEGORIES_CACHE_KEY = 'categories:all';
const CATEGORIES_CACHE_TTL_SECONDS = 3600; // 1 hour
const MAX_NAME_LENGTH = 50; // matches VARCHAR(50) in the schema

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

// Validates a category name. Returns { name } or { error }.
function validateName(name) {
  if (typeof name !== 'string') {
    return { error: 'name is required and must be text' };
  }
  // Strip HTML tags as basic XSS protection, then trim spaces.
  const cleanName = name.replace(/<[^>]*>/g, '').trim();
  if (cleanName.length === 0 || cleanName.length > MAX_NAME_LENGTH) {
    return { error: `name must be between 1 and ${MAX_NAME_LENGTH} characters` };
  }
  return { name: cleanName };
}

/* ------------------------------------------------------------------
 * Redis helpers
 * A Redis problem must never break a request, so these log and continue.
 * isReady is checked first: while Redis is reconnecting, node-redis would
 * queue commands and the request would hang.
 * ------------------------------------------------------------------ */

async function getCachedCategories() {
  if (!redisClient.isReady) return null;
  try {
    const cached = await redisClient.get(CATEGORIES_CACHE_KEY);
    return cached ? JSON.parse(cached) : null;
  } catch (err) {
    console.error('⚠️  Redis read failed for categories:', err.message);
    return null;
  }
}

async function setCachedCategories(categories) {
  if (!redisClient.isReady) return;
  try {
    await redisClient.setEx(CATEGORIES_CACHE_KEY, CATEGORIES_CACHE_TTL_SECONDS, JSON.stringify(categories));
  } catch (err) {
    console.error('⚠️  Redis write failed for categories:', err.message);
  }
}

// Called after a successful create, update or delete.
async function invalidateCategoriesCache() {
  if (!redisClient.isReady) {
    console.error('⚠️  Redis not ready; categories cache not invalidated (expires within 1 hour).');
    return;
  }
  try {
    await redisClient.del(CATEGORIES_CACHE_KEY);
  } catch (err) {
    console.error('⚠️  Failed to invalidate categories cache:', err.message);
  }
}

// Analytics responses contain category names, so a rename must clear them too.
// Uses SCAN through scanIterator (non-blocking), never KEYS.
async function invalidateAnalyticsCache() {
  if (!redisClient.isReady) {
    console.error('⚠️  Redis not ready; analytics cache not invalidated (expires within 15 min).');
    return;
  }
  try {
    for await (const item of redisClient.scanIterator({ MATCH: 'analytics:user:*', COUNT: 100 })) {
      // redis v4 yields one key at a time; redis v5 yields an array of keys.
      const keys = Array.isArray(item) ? item : [item];
      if (keys.length > 0) {
        await redisClient.del(keys);
      }
    }
  } catch (err) {
    console.error('⚠️  Failed to invalidate analytics cache:', err.message);
  }
}

/* ------------------------------------------------------------------
 * GET /api/categories
 * All roles. Cached for 1 hour.
 * ------------------------------------------------------------------ */
export async function getCategories(req, res) {
  const message = 'Categories retrieved successfully';

  // 1. Try the cache first.
  const cachedCategories = await getCachedCategories();
  if (cachedCategories) {
    res.set('X-Cache', 'HIT');
    return res.status(200).json({ success: true, message, data: { categories: cachedCategories } });
  }

  // 2. Cache miss: read from PostgreSQL.
  const result = await query(
    'SELECT id, name, type FROM categories ORDER BY type, name'
  );

  // 3. Save for 1 hour, then respond.
  await setCachedCategories(result.rows);
  res.set('X-Cache', 'MISS');
  return res.status(200).json({ success: true, message, data: { categories: result.rows } });
}

/* ------------------------------------------------------------------
 * POST /api/categories
 * Admin only. Body: { name, type }
 * ------------------------------------------------------------------ */
export async function createCategory(req, res) {
  // Backup check; the route middleware also enforces admin-only.
  if (!isAdmin(req.user)) {
    return sendError(res, 403, 'You do not have permission to perform this action', 'FORBIDDEN');
  }

  const { name, type } = req.body ?? {};

  const nameCheck = validateName(name);
  if (nameCheck.error) {
    return sendError(res, 400, nameCheck.error, 'VALIDATION_ERROR');
  }
  if (!CATEGORY_TYPES.includes(type)) {
    return sendError(res, 400, "type is required and must be 'income' or 'expense'", 'VALIDATION_ERROR');
  }

  try {
    const result = await query(
      'INSERT INTO categories (name, type) VALUES ($1, $2) RETURNING id, name, type',
      [nameCheck.name, type]
    );

    // Created successfully: the cached list is now out of date.
    await invalidateCategoriesCache();

    return res.status(201).json({
      success: true,
      message: 'Category created successfully',
      data: { category: result.rows[0] },
    });
  } catch (err) {
    // 23505 = unique violation on (name, type)
    if (err.code === '23505') {
      return sendError(res, 409, `An ${type} category named "${nameCheck.name}" already exists`, 'CATEGORY_EXISTS');
    }
    throw err; // anything else goes to the central error handler
  }
}

/* ------------------------------------------------------------------
 * PUT /api/categories/:id
 * Admin only. Body: { name }
 * Only the name can change. The type is fixed, because existing
 * transactions are linked to the category's (id, type) pair.
 * ------------------------------------------------------------------ */
export async function updateCategory(req, res) {
  if (!isAdmin(req.user)) {
    return sendError(res, 403, 'You do not have permission to perform this action', 'FORBIDDEN');
  }

  const { id } = req.params;
  if (!isValidUuid(id)) {
    return sendError(res, 400, 'Invalid category id', 'INVALID_ID');
  }

  const nameCheck = validateName(req.body?.name);
  if (nameCheck.error) {
    return sendError(res, 400, nameCheck.error, 'VALIDATION_ERROR');
  }

  try {
    const result = await query(
      'UPDATE categories SET name = $1 WHERE id = $2 RETURNING id, name, type',
      [nameCheck.name, id]
    );

    if (result.rowCount === 0) {
      return sendError(res, 404, 'Category not found', 'CATEGORY_NOT_FOUND');
    }

    // Renamed successfully: clear the category list AND analytics
    // (the cached category breakdown shows category names).
    await invalidateCategoriesCache();
    await invalidateAnalyticsCache();

    return res.status(200).json({
      success: true,
      message: 'Category updated successfully',
      data: { category: result.rows[0] },
    });
  } catch (err) {
    if (err.code === '23505') {
      return sendError(res, 409, `A category named "${nameCheck.name}" already exists for this type`, 'CATEGORY_EXISTS');
    }
    throw err;
  }
}

/* ------------------------------------------------------------------
 * DELETE /api/categories/:id
 * Admin only. Categories used by any transaction cannot be deleted.
 * ------------------------------------------------------------------ */
export async function deleteCategory(req, res) {
  if (!isAdmin(req.user)) {
    return sendError(res, 403, 'You do not have permission to perform this action', 'FORBIDDEN');
  }

  const { id } = req.params;
  if (!isValidUuid(id)) {
    return sendError(res, 400, 'Invalid category id', 'INVALID_ID');
  }

  // Friendly check first: is any transaction using this category?
  const usage = await query(
    'SELECT COUNT(*)::int AS count FROM transactions WHERE category_id = $1',
    [id]
  );
  const usedBy = usage.rows[0].count;
  if (usedBy > 0) {
    return sendError(
      res,
      409,
      `This category is used by ${usedBy} transaction(s). Move those transactions to another category first.`,
      'CATEGORY_IN_USE'
    );
  }

  try {
    const result = await query(
      'DELETE FROM categories WHERE id = $1 RETURNING id, name, type',
      [id]
    );

    if (result.rowCount === 0) {
      return sendError(res, 404, 'Category not found', 'CATEGORY_NOT_FOUND');
    }

    // Deleted successfully: the cached list is now out of date.
    await invalidateCategoriesCache();

    return res.status(200).json({
      success: true,
      message: 'Category deleted successfully',
      data: { category: result.rows[0] },
    });
  } catch (err) {
    // Safety net: a transaction was added between our check and the DELETE.
    // The database's ON DELETE RESTRICT blocks it. Depending on the
    // PostgreSQL version this is reported as 23503 or 23001.
    if (err.code === '23503' || err.code === '23001') {
      return sendError(res, 409, 'This category is used by transactions and cannot be deleted', 'CATEGORY_IN_USE');
    }
    throw err;
  }
}