import { query } from '../config/db.js';
import { redisClient } from '../config/redis.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIN_YEAR = 1900;
const MAX_YEAR = 2100;
const CACHE_TTL_SECONDS = 900; // 15 minutes

/* ------------------------------------------------------------------
 * Small helpers
 * ------------------------------------------------------------------ */

function sendError(res, status, message, code) {
  return res.status(status).json({ success: false, error: { message, code } });
}

function isValidUuid(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

// Returns the year as a number, or null if invalid.
function parseYear(value) {
  if (typeof value !== 'string' || !/^\d{4}$/.test(value)) return null;
  const year = Number(value);
  return year >= MIN_YEAR && year <= MAX_YEAR ? year : null;
}

// Returns the month (1-12) as a number, or null if invalid.
function parseMonth(value) {
  if (typeof value !== 'string' || !/^\d{1,2}$/.test(value)) return null;
  const month = Number(value);
  return month >= 1 && month <= 12 ? month : null;
}

function pad(number) {
  return String(number).padStart(2, '0');
}

/* ------------------------------------------------------------------
 * Redis cache helpers
 * A Redis problem must never break analytics, so both helpers
 * swallow errors (after logging) and the caller falls back to PostgreSQL.
 * ------------------------------------------------------------------ */

// Key format: analytics:user:<id|all>:<endpoint>:year:<year|all>:month:<month|all>
// User first, so later we can clear one user's analytics with "analytics:user:<id>:*".
function buildCacheKey(endpoint, filters) {
  return `analytics:user:${filters.user_id}:${endpoint}:year:${filters.year ?? 'all'}:month:${filters.month ?? 'all'}`;
}

async function getCached(key) {
  // isReady is false while Redis is down or reconnecting. Skipping avoids
  // waiting on commands that node-redis would queue until it reconnects.
  if (!redisClient.isReady) return null;
  try {
    const cached = await redisClient.get(key);
    return cached ? JSON.parse(cached) : null;
  } catch (err) {
    console.error(`⚠️  Redis read failed for ${key}:`, err.message);
    return null;
  }
}

async function setCached(key, data) {
  if (!redisClient.isReady) return;
  try {
    await redisClient.setEx(key, CACHE_TTL_SECONDS, JSON.stringify(data));
  } catch (err) {
    console.error(`⚠️  Redis write failed for ${key}:`, err.message);
  }
}

/**
 * Builds the WHERE conditions shared by all analytics queries:
 *  1. WHOSE data: admins see everyone (or ?user_id=...), everyone else
 *     ALWAYS sees only their own data (any user_id they send is ignored).
 *  2. WHICH period: optional ?year= and ?month= (month needs a year).
 *
 * Returns { error } or { conditions, params, filters }.
 */
async function buildFilters(req, { defaultToCurrentYear = false, allowMonth = true } = {}) {
  const conditions = [];
  const params = [];
  const addParam = (value) => {
    params.push(value);
    return `$${params.length}`;
  };

  // ---- 1. Whose data ----
  let userId = null;

  if (req.user.role === 'admin') {
    const requestedUserId = req.query.user_id;
    if (requestedUserId !== undefined) {
      if (!isValidUuid(requestedUserId)) {
        return { error: { status: 400, message: 'user_id must be a valid UUID', code: 'VALIDATION_ERROR' } };
      }
      const userResult = await query('SELECT id FROM users WHERE id = $1', [requestedUserId]);
      if (userResult.rowCount === 0) {
        return { error: { status: 404, message: 'User not found', code: 'USER_NOT_FOUND' } };
      }
      userId = requestedUserId;
    }
  } else {
    // user and read-only: always their own id from the verified JWT.
    userId = req.user.id;
  }

  if (userId) {
    conditions.push(`t.user_id = ${addParam(userId)}`);
  }

  // ---- 2. Which period ----
  let year = null;
  if (req.query.year !== undefined) {
    year = parseYear(req.query.year);
    if (year === null) {
      return { error: { status: 400, message: `year must be a 4-digit year between ${MIN_YEAR} and ${MAX_YEAR}`, code: 'VALIDATION_ERROR' } };
    }
  } else if (defaultToCurrentYear) {
    year = new Date().getFullYear();
  }

  let month = null;
  if (allowMonth && req.query.month !== undefined) {
    if (year === null) {
      return { error: { status: 400, message: 'month can only be used together with year', code: 'VALIDATION_ERROR' } };
    }
    month = parseMonth(req.query.month);
    if (month === null) {
      return { error: { status: 400, message: 'month must be a number between 1 and 12', code: 'VALIDATION_ERROR' } };
    }
  }

  // Date range as "from (inclusive) → to (exclusive)" so the date index is used.
  if (year !== null) {
    let startDate;
    let endDate;
    if (month !== null) {
      startDate = `${year}-${pad(month)}-01`;
      endDate = month === 12 ? `${year + 1}-01-01` : `${year}-${pad(month + 1)}-01`;
    } else {
      startDate = `${year}-01-01`;
      endDate = `${year + 1}-01-01`;
    }
    conditions.push(`t.transaction_date >= ${addParam(startDate)}`);
    conditions.push(`t.transaction_date < ${addParam(endDate)}`);
  }

  return {
    conditions,
    params,
    filters: { user_id: userId ?? 'all', year, month },
  };
}

/* ------------------------------------------------------------------
 * GET /api/analytics/summary
 * Optional query: year, month, user_id (admin only)
 * ------------------------------------------------------------------ */
export async function getDashboardSummary(req, res) {
  const result = await buildFilters(req);
  if (result.error) {
    return sendError(res, result.error.status, result.error.message, result.error.code);
  }

  const { conditions, params, filters } = result;
  const message = 'Dashboard summary retrieved successfully';

  // 1. Try the cache first.
  const cacheKey = buildCacheKey('summary', filters);
  const cachedData = await getCached(cacheKey);
  if (cachedData) {
    res.set('X-Cache', 'HIT');
    return res.status(200).json({ success: true, message, data: cachedData });
  }

  // 2. Cache miss: run the SQL. All maths happens in PostgreSQL with exact NUMERIC values.
  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const summaryResult = await query(
    `SELECT
       ROUND(COALESCE(SUM(t.amount) FILTER (WHERE t.type = 'income'), 0), 2)  AS total_income,
       ROUND(COALESCE(SUM(t.amount) FILTER (WHERE t.type = 'expense'), 0), 2) AS total_expenses,
       ROUND(COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE -t.amount END), 0), 2) AS net_balance,
       COUNT(*)::int AS transaction_count
     FROM transactions t
     ${whereClause}`,
    params
  );

  const data = {
    filters,
    summary: summaryResult.rows[0],
  };

  // 3. Save for 15 minutes, then respond.
  await setCached(cacheKey, data);
  res.set('X-Cache', 'MISS');
  return res.status(200).json({ success: true, message, data });
}

/* ------------------------------------------------------------------
 * GET /api/analytics/monthly-trends
 * Optional query: year (defaults to current year), user_id (admin only)
 * ------------------------------------------------------------------ */
export async function getMonthlyTrends(req, res) {
  const result = await buildFilters(req, { defaultToCurrentYear: true, allowMonth: false });
  if (result.error) {
    return sendError(res, result.error.status, result.error.message, result.error.code);
  }

  const { conditions, params, filters } = result;
  const message = 'Monthly trends retrieved successfully';

  // 1. Try the cache first.
  const cacheKey = buildCacheKey('monthly-trends', filters);
  const cachedData = await getCached(cacheKey);
  if (cachedData) {
    res.set('X-Cache', 'HIT');
    return res.status(200).json({ success: true, message, data: cachedData });
  }

  // 2. Cache miss: run the SQL.
  // generate_series(1, 12) creates all 12 months, so months with no
  // transactions still appear with 0.00 (charts need every month).
  // The filters go in the JOIN's ON clause (not WHERE) so empty months are kept.
  const trendsResult = await query(
    `SELECT
       m.month,
       TO_CHAR(TO_DATE(m.month::text, 'MM'), 'Mon') AS month_name,
       ROUND(COALESCE(SUM(t.amount) FILTER (WHERE t.type = 'income'), 0), 2)  AS income,
       ROUND(COALESCE(SUM(t.amount) FILTER (WHERE t.type = 'expense'), 0), 2) AS expense,
       ROUND(COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE -t.amount END), 0), 2) AS net
     FROM generate_series(1, 12) AS m(month)
     LEFT JOIN transactions t
       ON EXTRACT(MONTH FROM t.transaction_date) = m.month
      AND ${conditions.join(' AND ')}
     GROUP BY m.month
     ORDER BY m.month`,
    params
  );

  const data = {
    filters,
    months: trendsResult.rows,
  };

  // 3. Save for 15 minutes, then respond.
  await setCached(cacheKey, data);
  res.set('X-Cache', 'MISS');
  return res.status(200).json({ success: true, message, data });
}

/* ------------------------------------------------------------------
 * GET /api/analytics/category-breakdown
 * Expenses grouped by category.
 * Optional query: year, month, user_id (admin only)
 * ------------------------------------------------------------------ */
export async function getCategoryBreakdown(req, res) {
  const result = await buildFilters(req);
  if (result.error) {
    return sendError(res, result.error.status, result.error.message, result.error.code);
  }

  const { conditions, params, filters } = result;
  const message = 'Category breakdown retrieved successfully';

  // 1. Try the cache first.
  const cacheKey = buildCacheKey('category-breakdown', filters);
  const cachedData = await getCached(cacheKey);
  if (cachedData) {
    res.set('X-Cache', 'HIT');
    return res.status(200).json({ success: true, message, data: cachedData });
  }

  // 2. Cache miss: run the SQL.
  conditions.push("t.type = 'expense'");

  const breakdownResult = await query(
    `SELECT
       c.id   AS category_id,
       c.name AS category_name,
       ROUND(SUM(t.amount), 2) AS total,
       COUNT(*)::int AS transaction_count,
       ROUND(SUM(t.amount) * 100 / SUM(SUM(t.amount)) OVER (), 2) AS percentage
     FROM transactions t
     JOIN categories c ON c.id = t.category_id
     WHERE ${conditions.join(' AND ')}
     GROUP BY c.id, c.name
     ORDER BY total DESC`,
    params
  );

  const data = {
    filters,
    categories: breakdownResult.rows,
  };

  // 3. Save for 15 minutes, then respond.
  await setCached(cacheKey, data);
  res.set('X-Cache', 'MISS');
  return res.status(200).json({ success: true, message, data });
}