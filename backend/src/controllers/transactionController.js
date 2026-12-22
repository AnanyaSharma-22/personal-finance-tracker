import { query } from '../config/db.js';
import { redisClient } from '../config/redis.js';
import { ROLES } from '../middleware/authMiddleWare.js';

const TRANSACTION_TYPES = ['income', 'expense'];
const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const MAX_PAGE = 100000;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
// Up to 10 digits before the decimal point and 2 after (matches NUMERIC(12,2)).
const AMOUNT_PATTERN = /^\d{1,10}(\.\d{1,2})?$/;

// Columns returned for every transaction.
// t = transactions, c = categories, u = users
const TRANSACTION_COLUMNS = `
  t.id,
  t.user_id,
  u.name AS user_name,
  t.category_id,
  c.name AS category_name,
  t.type,
  t.amount,
  t.description,
  TO_CHAR(t.transaction_date, 'YYYY-MM-DD') AS transaction_date,
  t.created_at,
  t.updated_at
`;

const TRANSACTION_JOINS = `
  JOIN categories c ON c.id = t.category_id
  JOIN users u ON u.id = t.user_id
`;

/* ------------------------------------------------------------------
 * Small helpers
 * ------------------------------------------------------------------ */

function sendError(res, status, message, code) {
  return res.status(status).json({ success: false, error: { message, code } });
}

function isAdmin(user) {
  return user.role === ROLES.ADMIN;
}

// Only admin and user may create, update or delete.
function canModify(user) {
  return user.role === ROLES.ADMIN || user.role === ROLES.USER;
}

function isValidUuid(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

// Accepts only real calendar dates in YYYY-MM-DD format (rejects 2026-02-30).
function isValidDate(value) {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

// Returns the default if missing, a number if valid, or null if invalid.
function parsePositiveInteger(value, defaultValue) {
  if (value === undefined) return defaultValue;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
  return Number(value);
}

// Validates the body for create and update.
// Returns { values } when valid or { error } with a message.
function validateTransactionInput(body) {
  const { category_id, type, amount, description, transaction_date } = body ?? {};

  if (!isValidUuid(category_id)) {
    return { error: 'category_id is required and must be a valid UUID' };
  }
  if (!TRANSACTION_TYPES.includes(type)) {
    return { error: "type is required and must be 'income' or 'expense'" };
  }

  const amountText =
    typeof amount === 'number' || typeof amount === 'string' ? String(amount).trim() : '';
  if (!AMOUNT_PATTERN.test(amountText) || Number(amountText) <= 0) {
    return {
      error: 'amount is required and must be a positive number with at most 2 decimal places (max 9999999999.99)',
    };
  }

  if (!isValidDate(transaction_date)) {
    return { error: 'transaction_date is required and must be a valid date (YYYY-MM-DD)' };
  }

  let cleanDescription = null;
  if (description !== undefined && description !== null) {
    if (typeof description !== 'string') {
      return { error: 'description must be text' };
    }
    // Strip HTML tags as basic XSS protection, then trim spaces.
    cleanDescription = description.replace(/<[^>]*>/g, '').trim();
    if (cleanDescription.length > 255) {
      return { error: 'description must be at most 255 characters' };
    }
    if (cleanDescription === '') cleanDescription = null;
  }

  return {
    values: {
      categoryId: category_id,
      type,
      amount: amountText, // sent to PostgreSQL as text, so no rounding errors
      description: cleanDescription,
      transactionDate: transaction_date,
    },
  };
}

// Checks that the category exists and matches the transaction type.
// Returns null if OK, or an error object.
async function findCategoryError(categoryId, type) {
  const result = await query('SELECT type FROM categories WHERE id = $1', [categoryId]);

  if (result.rowCount === 0) {
    return { status: 400, message: 'Category not found', code: 'CATEGORY_NOT_FOUND' };
  }
  if (result.rows[0].type !== type) {
    return {
      status: 400,
      message: `This category is for ${result.rows[0].type} transactions, not ${type}`,
      code: 'CATEGORY_TYPE_MISMATCH',
    };
  }
  return null;
}

// Turns known PostgreSQL errors into safe 400 responses.
// Unknown errors are re-thrown to the central error handler (500).
function handleDatabaseError(err, res) {
  switch (err.code) {
    case '23503': // foreign key violation
      return sendError(res, 400, 'The selected category or user is invalid, or the category type does not match', 'INVALID_REFERENCE');
    case '23514': // check constraint violation
      return sendError(res, 400, 'The transaction data is invalid (check amount and type)', 'CONSTRAINT_VIOLATION');
    case '22P02': // invalid text representation
    case '22003': // numeric value out of range
    case '22008': // date out of range
      return sendError(res, 400, 'The request contains an invalid value', 'INVALID_INPUT');
    default:
      throw err;
  }
}

/**
 * Clears all cached analytics (keys matching "analytics:user:*").
 * Uses SCAN through scanIterator (non-blocking), never KEYS.
 * Never throws: a Redis problem must not fail the transaction request.
 */
async function invalidateAnalyticsCache() {
  // Redis down or reconnecting: skip instead of waiting.
  // Cached analytics will expire on their own within 15 minutes.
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
 * GET /api/transactions
 * Query: page, limit, type, category_id, start_date, end_date, search
 *        (admin only: user_id)
 * ------------------------------------------------------------------ */
export async function getTransactions(req, res) {
  const { type, category_id, start_date, end_date, search, user_id } = req.query;

  // ---- Pagination ----
  const page = parsePositiveInteger(req.query.page, DEFAULT_PAGE);
  const limit = parsePositiveInteger(req.query.limit, DEFAULT_LIMIT);

  if (page === null || page < 1 || page > MAX_PAGE) {
    return sendError(res, 400, `page must be a whole number between 1 and ${MAX_PAGE}`, 'VALIDATION_ERROR');
  }
  if (limit === null || limit < 1 || limit > MAX_LIMIT) {
    return sendError(res, 400, `limit must be a whole number between 1 and ${MAX_LIMIT}`, 'VALIDATION_ERROR');
  }

  // ---- Build WHERE conditions safely ----
  // The SQL text only ever contains our own fixed strings and $1, $2...
  // placeholders. All user values go into the params array.
  const conditions = [];
  const params = [];
  const addParam = (value) => {
    params.push(value);
    return `$${params.length}`;
  };

  // Ownership: non-admins ALWAYS see only their own data.
  if (isAdmin(req.user)) {
    if (user_id !== undefined) {
      if (!isValidUuid(user_id)) {
        return sendError(res, 400, 'user_id must be a valid UUID', 'VALIDATION_ERROR');
      }
      conditions.push(`t.user_id = ${addParam(user_id)}`);
    }
  } else {
    // Any user_id sent by a normal user is ignored.
    conditions.push(`t.user_id = ${addParam(req.user.id)}`);
  }

  if (type !== undefined) {
    if (!TRANSACTION_TYPES.includes(type)) {
      return sendError(res, 400, "type must be 'income' or 'expense'", 'VALIDATION_ERROR');
    }
    conditions.push(`t.type = ${addParam(type)}`);
  }

  if (category_id !== undefined) {
    if (!isValidUuid(category_id)) {
      return sendError(res, 400, 'category_id must be a valid UUID', 'VALIDATION_ERROR');
    }
    conditions.push(`t.category_id = ${addParam(category_id)}`);
  }

  if (start_date !== undefined && !isValidDate(start_date)) {
    return sendError(res, 400, 'start_date must be a valid date (YYYY-MM-DD)', 'VALIDATION_ERROR');
  }
  if (end_date !== undefined && !isValidDate(end_date)) {
    return sendError(res, 400, 'end_date must be a valid date (YYYY-MM-DD)', 'VALIDATION_ERROR');
  }
  if (start_date && end_date && start_date > end_date) {
    return sendError(res, 400, 'start_date cannot be after end_date', 'VALIDATION_ERROR');
  }
  if (start_date) conditions.push(`t.transaction_date >= ${addParam(start_date)}`);
  if (end_date) conditions.push(`t.transaction_date <= ${addParam(end_date)}`);

  if (search !== undefined) {
    if (typeof search !== 'string' || search.trim().length > 100) {
      return sendError(res, 400, 'search must be text of at most 100 characters', 'VALIDATION_ERROR');
    }
    const term = search.trim();
    if (term) {
      // Escape LIKE wildcards so "%" or "_" typed by the user are searched literally.
      const escaped = term.replace(/[\\%_]/g, '\\$&');
      conditions.push(`t.description ILIKE ${addParam(`%${escaped}%`)}`);
    }
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const filterParams = [...params]; // params for the COUNT query (no limit/offset)
  const offset = (page - 1) * limit;

  const countSql = `SELECT COUNT(*)::int AS total FROM transactions t ${whereClause}`;
  const dataSql = `
    SELECT ${TRANSACTION_COLUMNS}
    FROM transactions t
    ${TRANSACTION_JOINS}
    ${whereClause}
    ORDER BY t.transaction_date DESC, t.created_at DESC
    LIMIT ${addParam(limit)} OFFSET ${addParam(offset)}
  `;

  // Run both queries at the same time.
  const [countResult, dataResult] = await Promise.all([
    query(countSql, filterParams),
    query(dataSql, params),
  ]);

  const total = countResult.rows[0].total;
  const totalPages = Math.ceil(total / limit);

  return res.status(200).json({
    success: true,
    message: 'Transactions retrieved successfully',
    data: {
      transactions: dataResult.rows,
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
 * GET /api/transactions/:id
 * ------------------------------------------------------------------ */
export async function getTransactionById(req, res) {
  const { id } = req.params;
  if (!isValidUuid(id)) {
    return sendError(res, 400, 'Invalid transaction id', 'INVALID_ID');
  }

  const params = [id];
  let sql = `SELECT ${TRANSACTION_COLUMNS} FROM transactions t ${TRANSACTION_JOINS} WHERE t.id = $1`;

  if (!isAdmin(req.user)) {
    sql += ' AND t.user_id = $2';
    params.push(req.user.id);
  }

  const result = await query(sql, params);

  // Same 404 for "doesn't exist" and "belongs to someone else".
  if (result.rowCount === 0) {
    return sendError(res, 404, 'Transaction not found', 'TRANSACTION_NOT_FOUND');
  }

  return res.status(200).json({
    success: true,
    message: 'Transaction retrieved successfully',
    data: { transaction: result.rows[0] },
  });
}

/* ------------------------------------------------------------------
 * POST /api/transactions
 * Body: category_id, type, amount, description?, transaction_date
 *       (admin only: user_id?)
 * ------------------------------------------------------------------ */
export async function createTransaction(req, res) {
  if (!canModify(req.user)) {
    return sendError(res, 403, 'You do not have permission to perform this action', 'FORBIDDEN');
  }

  const { values, error } = validateTransactionInput(req.body);
  if (error) {
    return sendError(res, 400, error, 'VALIDATION_ERROR');
  }

  // Owner: always yourself, unless you are an admin who chose another user.
  let ownerId = req.user.id;
  const requestedUserId = req.body?.user_id;

  if (isAdmin(req.user) && requestedUserId !== undefined && requestedUserId !== null && requestedUserId !== '') {
    if (!isValidUuid(requestedUserId)) {
      return sendError(res, 400, 'user_id must be a valid UUID', 'VALIDATION_ERROR');
    }
    const userResult = await query('SELECT id FROM users WHERE id = $1', [requestedUserId]);
    if (userResult.rowCount === 0) {
      return sendError(res, 400, 'The selected user does not exist', 'USER_NOT_FOUND');
    }
    ownerId = requestedUserId;
  }

  const categoryError = await findCategoryError(values.categoryId, values.type);
  if (categoryError) {
    return sendError(res, categoryError.status, categoryError.message, categoryError.code);
  }

  try {
    // Insert, then return the new row together with category and user names.
    const result = await query(
      `WITH saved AS (
         INSERT INTO transactions (user_id, category_id, type, amount, description, transaction_date)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *
       )
       SELECT ${TRANSACTION_COLUMNS} FROM saved t ${TRANSACTION_JOINS}`,
      [ownerId, values.categoryId, values.type, values.amount, values.description, values.transactionDate]
    );

    // Insert succeeded: clear cached analytics so totals are fresh.
    await invalidateAnalyticsCache();

    return res.status(201).json({
      success: true,
      message: 'Transaction created successfully',
      data: { transaction: result.rows[0] },
    });
  } catch (err) {
    return handleDatabaseError(err, res);
  }
}

/* ------------------------------------------------------------------
 * PUT /api/transactions/:id
 * Body: category_id, type, amount, description?, transaction_date
 * (Full update: send all fields, like when creating.)
 * ------------------------------------------------------------------ */
export async function updateTransaction(req, res) {
  if (!canModify(req.user)) {
    return sendError(res, 403, 'You do not have permission to perform this action', 'FORBIDDEN');
  }

  const { id } = req.params;
  if (!isValidUuid(id)) {
    return sendError(res, 400, 'Invalid transaction id', 'INVALID_ID');
  }

  const { values, error } = validateTransactionInput(req.body);
  if (error) {
    return sendError(res, 400, error, 'VALIDATION_ERROR');
  }

  const categoryError = await findCategoryError(values.categoryId, values.type);
  if (categoryError) {
    return sendError(res, categoryError.status, categoryError.message, categoryError.code);
  }

  const params = [values.categoryId, values.type, values.amount, values.description, values.transactionDate, id];
  let ownershipCheck = '';
  if (!isAdmin(req.user)) {
    ownershipCheck = 'AND user_id = $7';
    params.push(req.user.id);
  }

  try {
    const result = await query(
      `WITH saved AS (
         UPDATE transactions
         SET category_id = $1, type = $2, amount = $3, description = $4, transaction_date = $5
         WHERE id = $6 ${ownershipCheck}
         RETURNING *
       )
       SELECT ${TRANSACTION_COLUMNS} FROM saved t ${TRANSACTION_JOINS}`,
      params
    );

    if (result.rowCount === 0) {
      return sendError(res, 404, 'Transaction not found', 'TRANSACTION_NOT_FOUND');
    }

    // Update succeeded: clear cached analytics so totals are fresh.
    await invalidateAnalyticsCache();

    return res.status(200).json({
      success: true,
      message: 'Transaction updated successfully',
      data: { transaction: result.rows[0] },
    });
  } catch (err) {
    return handleDatabaseError(err, res);
  }
}

/* ------------------------------------------------------------------
 * DELETE /api/transactions/:id
 * ------------------------------------------------------------------ */
export async function deleteTransaction(req, res) {
  if (!canModify(req.user)) {
    return sendError(res, 403, 'You do not have permission to perform this action', 'FORBIDDEN');
  }

  const { id } = req.params;
  if (!isValidUuid(id)) {
    return sendError(res, 400, 'Invalid transaction id', 'INVALID_ID');
  }

  const params = [id];
  let sql = 'DELETE FROM transactions WHERE id = $1';
  if (!isAdmin(req.user)) {
    sql += ' AND user_id = $2';
    params.push(req.user.id);
  }
  sql += ' RETURNING id';

  const result = await query(sql, params);

  if (result.rowCount === 0) {
    return sendError(res, 404, 'Transaction not found', 'TRANSACTION_NOT_FOUND');
  }

  // Delete succeeded: clear cached analytics so totals are fresh.
  await invalidateAnalyticsCache();

  return res.status(200).json({
    success: true,
    message: 'Transaction deleted successfully',
    data: { id: result.rows[0].id },
  });
}