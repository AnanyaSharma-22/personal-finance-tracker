-- =====================================================================
-- Personal Finance Tracker: database schema
-- PostgreSQL 13+ (gen_random_uuid() is built in, no extension needed)
-- Safe to run more than once: IF NOT EXISTS / ON CONFLICT everywhere.
-- =====================================================================

BEGIN;

-- ---------------------------------------------------------------------
-- Helper: keeps updated_at current on every UPDATE
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------
-- 1. USERS
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id             UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  name           VARCHAR(100) NOT NULL,
  email          VARCHAR(255) NOT NULL,
  password_hash  TEXT         NOT NULL,          -- bcrypt hash only, never plain text
  role           VARCHAR(20)  NOT NULL DEFAULT 'user',
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

  CONSTRAINT users_role_check       CHECK (role IN ('admin', 'user', 'read-only')),
  CONSTRAINT users_name_not_blank   CHECK (LENGTH(TRIM(name)) > 0),
  CONSTRAINT users_email_not_blank  CHECK (LENGTH(TRIM(email)) > 0)
);

-- Unique email, case-sensitive (Test@Mail.com = test@mail.com)
CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique_idx
ON users (email);

DROP TRIGGER IF EXISTS users_set_updated_at ON users;
CREATE TRIGGER users_set_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------
-- 2. CATEGORIES (shared by all users, managed by admins)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS categories (
  id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  name        VARCHAR(50)  NOT NULL,
  type        VARCHAR(10)  NOT NULL,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

  CONSTRAINT categories_type_check      CHECK (type IN ('income', 'expense')),
  CONSTRAINT categories_name_not_blank  CHECK (LENGTH(TRIM(name)) > 0),
  -- No duplicate names within the same type ("Other" may exist once per type)
  CONSTRAINT categories_name_type_unique UNIQUE (name, type),
  -- Lets transactions reference (id, type) together, see below
  CONSTRAINT categories_id_type_unique   UNIQUE (id, type)
);

-- ---------------------------------------------------------------------
-- 3. TRANSACTIONS
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS transactions (
  id                UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID           NOT NULL,
  category_id       UUID           NOT NULL,
  type              VARCHAR(10)    NOT NULL,
  amount            NUMERIC(12, 2) NOT NULL,
  description       VARCHAR(255),                 -- optional
  transaction_date  DATE           NOT NULL,
  created_at        TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ    NOT NULL DEFAULT NOW(),

  CONSTRAINT transactions_type_check   CHECK (type IN ('income', 'expense')),
  CONSTRAINT transactions_amount_check CHECK (amount > 0),

  -- Deleting a user also deletes that user's own transactions.
  CONSTRAINT transactions_user_fk
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON DELETE CASCADE,

  -- The category must exist AND have the same type as the transaction
  -- (an "expense" can never use the "Salary" income category).
  -- RESTRICT: a category that is in use cannot be deleted.
  CONSTRAINT transactions_category_fk
    FOREIGN KEY (category_id, type) REFERENCES categories (id, type)
    ON DELETE RESTRICT
);

DROP TRIGGER IF EXISTS transactions_set_updated_at ON transactions;
CREATE TRIGGER transactions_set_updated_at
  BEFORE UPDATE ON transactions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------
-- 4. INDEXES (speed up the queries the app runs most)
-- ---------------------------------------------------------------------

-- A user's transaction list, newest first; date-range filters; monthly/yearly trends.
-- Also serves any "WHERE user_id = ..." query (leftmost column).
CREATE INDEX IF NOT EXISTS transactions_user_date_idx
  ON transactions (user_id, transaction_date DESC);

-- A user's category filter and category-wise breakdown.
CREATE INDEX IF NOT EXISTS transactions_user_category_idx
  ON transactions (user_id, category_id);

-- Admin analytics across all users by category; also makes the
-- "is this category in use?" check fast when deleting a category.
CREATE INDEX IF NOT EXISTS transactions_category_idx
  ON transactions (category_id);

-- Admin analytics across all users by date range.
CREATE INDEX IF NOT EXISTS transactions_date_idx
  ON transactions (transaction_date);

-- ---------------------------------------------------------------------
-- 5. DEFAULT CATEGORIES (skipped if they already exist)
-- ---------------------------------------------------------------------
INSERT INTO categories (name, type) VALUES
  -- Expense categories
  ('Food & Dining',      'expense'),
  ('Transport',          'expense'),
  ('Entertainment',      'expense'),
  ('Shopping',           'expense'),
  ('Bills & Utilities',  'expense'),
  ('Rent & Housing',     'expense'),
  ('Health',             'expense'),
  ('Education',          'expense'),
  ('Travel',             'expense'),
  ('Other',              'expense'),
  -- Income categories
  ('Salary',             'income'),
  ('Freelance',          'income'),
  ('Business',           'income'),
  ('Investments',        'income'),
  ('Gifts',              'income'),
  ('Other',              'income')
ON CONFLICT (name, type) DO NOTHING;

COMMIT;