-- Apply once to an M3 database after backup, with the application stopped.
-- MySQL DDL commits per table. Restore the backup before retrying a partial run.
ALTER TABLE servers ADD row_version INT UNSIGNED NOT NULL DEFAULT 1 CHECK (row_version >= 1);
ALTER TABLE applications ADD row_version INT UNSIGNED NOT NULL DEFAULT 1 CHECK (row_version >= 1);
ALTER TABLE deployments ADD row_version INT UNSIGNED NOT NULL DEFAULT 1 CHECK (row_version >= 1);
ALTER TABLE maintenance_tasks ADD row_version INT UNSIGNED NOT NULL DEFAULT 1 CHECK (row_version >= 1);
ALTER TABLE users
  ADD row_version INT UNSIGNED NOT NULL DEFAULT 1 CHECK (row_version >= 1),
  ADD token_version INT UNSIGNED NOT NULL DEFAULT 1 CHECK (token_version >= 1),
  ADD must_change_password BOOLEAN NOT NULL DEFAULT FALSE CHECK (must_change_password IN (0, 1));
