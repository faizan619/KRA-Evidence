-- KRA Tracker schema. Safe to run again: every statement is "IF NOT EXISTS".
-- Applied by `npm run db:setup` (scripts/setup-db.mjs).

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(190) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(10) NOT NULL DEFAULT 'staff',          -- 'admin' or 'staff'
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_email (email)
);

-- Login sessions: the cookie holds a random token, this table only its SHA-256.
CREATE TABLE IF NOT EXISTS sessions (
  id CHAR(64) PRIMARY KEY,
  user_id INT NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_sessions_user (user_id)
);

-- Failed-login counters (bucket = SHA-256 of "action:key").
CREATE TABLE IF NOT EXISTS rate_limits (
  bucket CHAR(64) PRIMARY KEY,
  hits INT NOT NULL,
  window_start TIMESTAMP NOT NULL
);

-- A KRA template, e.g. "Software Developer": sections with weights, each with KPI points.
CREATE TABLE IF NOT EXISTS templates (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  description VARCHAR(255) NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS template_sections (
  id INT AUTO_INCREMENT PRIMARY KEY,
  template_id INT NOT NULL,
  name VARCHAR(150) NOT NULL,
  weight INT NOT NULL DEFAULT 0,
  position INT NOT NULL DEFAULT 0,
  KEY idx_sections_template (template_id)
);

-- One KPI point. form_key + types say which entries count as evidence for it:
-- e.g. form 'worklog' with types ["Complex Feature"]. rule decides how it is judged:
--   count    at least `target` matching entries (1 if no target)
--   planned  matching entries that have an expected end date
--   on_time  finished work logs completed by their expected end date
--   no_bugs  OK while no work log is marked "bug in production"
--   accepted no evidence needed (e.g. points the TL already accepts)
CREATE TABLE IF NOT EXISTS template_points (
  id INT AUTO_INCREMENT PRIMARY KEY,
  template_id INT NOT NULL,
  section_id INT NOT NULL,
  position INT NOT NULL DEFAULT 0,
  text TEXT NOT NULL,
  form_key VARCHAR(20) NULL,
  types JSON NULL,
  rule VARCHAR(20) NOT NULL DEFAULT 'count',
  target INT NULL,
  KEY idx_points_template (template_id),
  KEY idx_points_section (section_id)
);

-- Which template a user follows in a KRA year (Apr–Mar, e.g. '2026-27'), with
-- per-person changes: {"weights": {"<sectionId>": 32}, "targets": {"<pointId>": 1}}.
CREATE TABLE IF NOT EXISTS user_kra (
  user_id INT NOT NULL,
  kra_year CHAR(7) NOT NULL,
  template_id INT NOT NULL,
  overrides JSON NULL,
  PRIMARY KEY (user_id, kra_year)
);

-- Every logged item (work log, GitHub repo, risk, review, guidance, learning).
-- The form's fields live in `data`; a few are copied to columns for filtering.
CREATE TABLE IF NOT EXISTS entries (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  kind VARCHAR(20) NOT NULL,
  kra_year CHAR(7) NOT NULL,
  entry_date DATE NOT NULL,
  project VARCHAR(120) NOT NULL DEFAULT '',
  entry_type VARCHAR(60) NOT NULL DEFAULT '',
  status VARCHAR(40) NOT NULL DEFAULT '',
  has_proof BOOLEAN NOT NULL DEFAULT FALSE,
  data JSON NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_entries_user_year_kind (user_id, kra_year, kind),
  KEY idx_entries_user_date (user_id, entry_date)
);

-- 26 Dec 2026: KPI point library + personal KRAs.
-- owner_user_id NULL = a shared preset; set = that person's own KRA.
ALTER TABLE templates ADD COLUMN IF NOT EXISTS owner_user_id INT NULL;
-- Which library point (src/lib/kpiLibrary.js) this is; NULL = a custom point.
ALTER TABLE template_points ADD COLUMN IF NOT EXISTS lib_key VARCHAR(40) NULL;

-- 27 Dec 2026: edit history. One row per create / update / delete of an entry.
-- changes: update = {"field": ["old", "new"]}; create/delete = the whole entry
-- data (so a deleted entry can still be seen, or put back).
CREATE TABLE IF NOT EXISTS entry_history (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  entry_id BIGINT NOT NULL,
  user_id INT NOT NULL,                 -- whose entry it is
  actor_id INT NOT NULL,                -- who made the change
  kind VARCHAR(20) NOT NULL,
  action VARCHAR(10) NOT NULL,          -- 'create' | 'update' | 'delete'
  changes JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_history_entry (entry_id, id),
  KEY idx_history_user (user_id, id)
);
