-- Columns that end in _enc are encrypted before they are written.
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, password TEXT NOT NULL, recovery TEXT NOT NULL,
  totp_enc BLOB, totp_pending_enc BLOB, totp_used INTEGER NOT NULL DEFAULT 0,
  misses INTEGER NOT NULL DEFAULT 0, wait_until REAL NOT NULL DEFAULT 0,
  profile_enc BLOB, settings TEXT NOT NULL DEFAULT '{}', state_enc BLOB, rev INTEGER NOT NULL DEFAULT 0, created REAL NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, token TEXT NOT NULL UNIQUE,
  stage TEXT NOT NULL, device TEXT NOT NULL, created REAL NOT NULL, seen REAL NOT NULL);
CREATE TABLE IF NOT EXISTS logins (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, at REAL NOT NULL, device TEXT NOT NULL);

-- Everything people write down is encrypted as a whole: amounts, dates, categories and names.
-- id is a keyed fingerprint of the record's own id, and mark is a keyed fingerprint of its content:
-- they let a save touch only the rows that changed, and say nothing to someone who reads the file.
CREATE TABLE IF NOT EXISTS wallets (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, id TEXT NOT NULL, pos INTEGER NOT NULL, mark TEXT NOT NULL, data_enc BLOB NOT NULL, PRIMARY KEY (user_id, id));
CREATE TABLE IF NOT EXISTS recurring (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, id TEXT NOT NULL, pos INTEGER NOT NULL, mark TEXT NOT NULL, data_enc BLOB NOT NULL, PRIMARY KEY (user_id, id));
CREATE TABLE IF NOT EXISTS goals (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, id TEXT NOT NULL, pos INTEGER NOT NULL, mark TEXT NOT NULL, data_enc BLOB NOT NULL, PRIMARY KEY (user_id, id));
CREATE TABLE IF NOT EXISTS debts (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, id TEXT NOT NULL, pos INTEGER NOT NULL, mark TEXT NOT NULL, data_enc BLOB NOT NULL, PRIMARY KEY (user_id, id));
CREATE TABLE IF NOT EXISTS transactions (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, id TEXT NOT NULL, pos INTEGER NOT NULL, mark TEXT NOT NULL, data_enc BLOB NOT NULL, PRIMARY KEY (user_id, id));
CREATE TABLE IF NOT EXISTS budgets (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, id TEXT NOT NULL, pos INTEGER NOT NULL, mark TEXT NOT NULL, data_enc BLOB NOT NULL, PRIMARY KEY (user_id, id));

CREATE TABLE IF NOT EXISTS companies (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, sample INTEGER NOT NULL, data_enc BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS departments (user_id INTEGER NOT NULL REFERENCES companies(user_id) ON DELETE CASCADE, id TEXT NOT NULL, pos INTEGER NOT NULL, mark TEXT NOT NULL, data_enc BLOB NOT NULL, PRIMARY KEY (user_id, id));
CREATE TABLE IF NOT EXISTS employees (user_id INTEGER NOT NULL REFERENCES companies(user_id) ON DELETE CASCADE, id TEXT NOT NULL, pos INTEGER NOT NULL, mark TEXT NOT NULL, data_enc BLOB NOT NULL, PRIMARY KEY (user_id, id));
CREATE TABLE IF NOT EXISTS claims (user_id INTEGER NOT NULL REFERENCES companies(user_id) ON DELETE CASCADE, id TEXT NOT NULL, pos INTEGER NOT NULL, mark TEXT NOT NULL, data_enc BLOB NOT NULL, PRIMARY KEY (user_id, id));
CREATE TABLE IF NOT EXISTS invoices (user_id INTEGER NOT NULL REFERENCES companies(user_id) ON DELETE CASCADE, id TEXT NOT NULL, pos INTEGER NOT NULL, mark TEXT NOT NULL, data_enc BLOB NOT NULL, PRIMARY KEY (user_id, id));
-- rows are only ever added here
CREATE TABLE IF NOT EXISTS audit_log (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES companies(user_id) ON DELETE CASCADE, data_enc BLOB NOT NULL);
