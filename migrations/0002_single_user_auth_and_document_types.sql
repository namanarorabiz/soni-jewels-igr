ALTER TABLE invoices ADD COLUMN document_type TEXT NOT NULL DEFAULT 'GST Invoice'
  CHECK(document_type IN ('GST Invoice','Bill of Supply','Estimate'));

CREATE TABLE app_user(
  id INTEGER PRIMARY KEY CHECK(id=1),
  username TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  recovery_salt TEXT NOT NULL,
  recovery_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE auth_sessions(
  token_hash TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX auth_sessions_expiry ON auth_sessions(expires_at);
