import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { query } from '../config/db.js';

const SALT_ROUNDS = 12;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Used when the email is not found, so a failed login takes the same time
// whether or not the account exists (prevents discovering emails by timing).
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', SALT_ROUNDS);

// Sends errors in the same shape as the central error handler in app.js.
function sendError(res, status, message, code) {
  return res.status(status).json({ success: false, error: { message, code } });
}

/**
 * POST /api/auth/register
 * Body: { name, email, password }
 */
export async function register(req, res) {
  // In Express 5, req.body is undefined if no JSON body was sent.
  // Only these three fields are read, so any "role" sent by the client is ignored.
  const { name, email, password } = req.body ?? {};

  // ---- Validation ----
  if (typeof name !== 'string' || typeof email !== 'string' || typeof password !== 'string') {
    return sendError(res, 400, 'Name, email and password are required', 'VALIDATION_ERROR');
  }

  const cleanName = name.trim();
  const cleanEmail = email.trim(); // trims spaces only; letter case is kept

  if (cleanName.length === 0 || cleanName.length > 100) {
    return sendError(res, 400, 'Name must be between 1 and 100 characters', 'VALIDATION_ERROR');
  }
  if (cleanEmail.length > 255 || !EMAIL_PATTERN.test(cleanEmail)) {
    return sendError(res, 400, 'Please provide a valid email address', 'VALIDATION_ERROR');
  }
  // bcrypt only uses the first 72 bytes of a password, so cap it there.
  if (password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
    return sendError(res, 400, 'Password must be between 8 and 72 characters', 'VALIDATION_ERROR');
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return sendError(res, 400, 'Password must contain at least one letter and one number', 'VALIDATION_ERROR');
  }

  // ---- Duplicate check (exact, case-sensitive match) ----
  const existing = await query('SELECT id FROM users WHERE email = $1', [cleanEmail]);
  if (existing.rowCount > 0) {
    return sendError(res, 409, 'An account with this email already exists', 'EMAIL_TAKEN');
  }

  // ---- Create user ----
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

  try {
    // "role" is not in the INSERT, so the database default ('user') is always used.
    const result = await query(
      `INSERT INTO users (name, email, password_hash)
       VALUES ($1, $2, $3)
       RETURNING id, name, email, role, created_at`,
      [cleanName, cleanEmail, passwordHash]
    );

    return res.status(201).json({
      success: true,
      message: 'Registration successful',
      data: { user: result.rows[0] },
    });
  } catch (err) {
    // 23505 = unique violation: two people registered the same email at the same moment.
    if (err.code === '23505') {
      return sendError(res, 409, 'An account with this email already exists', 'EMAIL_TAKEN');
    }
    throw err; // anything else goes to the central error handler
  }
}

/**
 * POST /api/auth/login
 * Body: { email, password }
 */
export async function login(req, res) {
  const { email, password } = req.body ?? {};

  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
    return sendError(res, 400, 'Email and password are required', 'VALIDATION_ERROR');
  }

  // Exact, case-sensitive email match.
  const result = await query(
    'SELECT id, name, email, password_hash, role FROM users WHERE email = $1',
    [email.trim()]
  );
  const user = result.rows[0];

  // Always run bcrypt.compare (with a dummy hash if no user) so timing is the same.
  const passwordMatches = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);

  // Same message for "no such email" and "wrong password".
  if (!user || !passwordMatches) {
    return sendError(res, 401, 'Invalid email or password', 'INVALID_CREDENTIALS');
  }

  if (!process.env.JWT_SECRET) {
    // Goes to the error handler as a 500; the message is hidden in production.
    throw new Error('JWT_SECRET is not configured');
  }

  // The role comes from the database, never from the request.
  const token = jwt.sign(
    { id: user.id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '1h', algorithm: 'HS256' }
  );

  return res.status(200).json({
    success: true,
    message: 'Login successful',
    data: {
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
    },
  });
}