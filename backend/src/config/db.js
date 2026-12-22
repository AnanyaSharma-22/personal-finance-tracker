import pg from 'pg';

const { Pool } = pg;

/**
 * Builds the pool settings.
 * - If DATABASE_URL is set (hosted databases like Render, Neon, Supabase),
 *   it is used.
 * - Otherwise the individual DB_* variables are used (local development).
 */
function buildPoolConfig() {
  // Settings shared by both modes
  const shared = {
    max: 10, // at most 10 open connections at once
    idleTimeoutMillis: 30_000, // close connections unused for 30 seconds
    connectionTimeoutMillis: 5_000, // give up connecting after 5 seconds
  };

  if (process.env.DATABASE_URL) {
    // Hosted databases almost always require SSL.
    // DB_SSL=false turns it off; DB_SSL_REJECT_UNAUTHORIZED=false allows
    // self-signed certificates (less secure, only use if your host needs it).
    const sslDisabled = process.env.DB_SSL === 'false';
    const rejectUnauthorized = process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false';

    return {
      ...shared,
      connectionString: process.env.DATABASE_URL,
      ssl: sslDisabled ? false : { rejectUnauthorized },
    };
  }

  // Local mode: make sure the required variables exist.
  // Only variable NAMES are reported, never their values.
  const required = ['DB_NAME', 'DB_USER', 'DB_PASSWORD'];
  const missing = required.filter((name) => !process.env[name]);
  if (missing.length > 0) {
    throw new Error(
      `Missing database environment variables: ${missing.join(', ')}. ` +
        'Add them to backend/.env or set DATABASE_URL.'
    );
  }

  return {
    ...shared,
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
  };
}

/**
 * A safe description of where we connect, for logs.
 * Never includes the password.
 */
function describeTarget() {
  if (process.env.DATABASE_URL) {
    try {
      const url = new URL(process.env.DATABASE_URL);
      return `${url.hostname}:${url.port || 5432}${url.pathname} (DATABASE_URL)`;
    } catch {
      return 'DATABASE_URL (could not be parsed)';
    }
  }
  return `${process.env.DB_HOST || 'localhost'}:${process.env.DB_PORT || 5432}/${process.env.DB_NAME} as ${process.env.DB_USER}`;
}

// One shared pool for the whole application.
export const pool = new Pool(buildPoolConfig());

// If an idle connection breaks (e.g. the database restarts), pg emits 'error'.
// Without this listener, Node would crash the whole app.
pool.on('error', (err) => {
  console.error('⚠️  Unexpected PostgreSQL error on an idle connection:', err.message);
});

/**
 * Run a parameterized SQL query.
 * Always pass user input through `params` ($1, $2, ...), never by
 * building the SQL string yourself. This prevents SQL injection.
 *
 * Example: query('SELECT * FROM users WHERE id = $1', [userId])
 */
export function query(text, params) {
  return pool.query(text, params);
}

/**
 * Turns common PostgreSQL / network error codes into helpful hints.
 */
function explainError(err) {
  switch (err.code) {
    case 'ECONNREFUSED':
      return 'Connection refused. Is PostgreSQL running, and are DB_HOST/DB_PORT correct?';
    case 'ENOTFOUND':
      return 'Database host not found. Check DB_HOST or DATABASE_URL.';
    case 'ETIMEDOUT':
      return 'Connection timed out. Check the host, port and firewall.';
    case '28P01':
      return 'Password authentication failed. Check DB_USER and DB_PASSWORD.';
    case '3D000':
      return `Database does not exist. Create it first (e.g. CREATE DATABASE ${process.env.DB_NAME || 'finance_tracker'};).`;
    case '28000':
      return 'The database rejected this user. Check DB_USER and its permissions.';
    default:
      return err.message;
  }
}

/**
 * Checks that the database is reachable.
 * Resolves with true on success; throws a clear error on failure.
 */
export async function testConnection() {
  try {
    const result = await pool.query('SELECT NOW() AS server_time');
    console.log(`✅ PostgreSQL connected: ${describeTarget()}`);
    console.log(`   Server time: ${result.rows[0].server_time.toISOString()}`);
    return true;
  } catch (err) {
    const hint = explainError(err);
    console.error(`❌ PostgreSQL connection failed: ${describeTarget()}`);
    console.error(`   Reason: ${hint}`);
    throw new Error(`Database connection failed: ${hint}`, { cause: err });
  }
}

/**
 * Closes all pool connections. Used during graceful shutdown.
 */
export async function closePool() {
  await pool.end();
  console.log('PostgreSQL pool closed.');
}