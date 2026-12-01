-- Migration 0009: Multi-user accounts & strict per-user data isolation
-- Authorized migration file (.security/authorized-sql.txt)
-- All existing rows are preserved under user_id = 'owner'.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  display_name TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_login_at TEXT
);

-- Add user_id to core tables (existing rows default to 'owner')
ALTER TABLE dive_sites ADD COLUMN user_id TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX IF NOT EXISTS idx_dive_sites_user ON dive_sites(user_id);

ALTER TABLE dives ADD COLUMN user_id TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX IF NOT EXISTS idx_dives_user_started ON dives(user_id, started_at DESC);

ALTER TABLE gear_items ADD COLUMN user_id TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX IF NOT EXISTS idx_gear_items_user ON gear_items(user_id);

ALTER TABLE certifications ADD COLUMN user_id TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX IF NOT EXISTS idx_certifications_user ON certifications(user_id);

ALTER TABLE webauthn_credentials ADD COLUMN user_id TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX IF NOT EXISTS idx_webauthn_user ON webauthn_credentials(user_id);

-- Rebuild catalog tables so UNIQUE(name) becomes UNIQUE(user_id, name)
CREATE TABLE dive_centers_new (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'owner',
  name TEXT NOT NULL,
  location_text TEXT,
  latitude REAL,
  longitude REAL,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, name)
);
INSERT INTO dive_centers_new (id, user_id, name, location_text, latitude, longitude, notes, created_at)
SELECT id, 'owner', name, location_text, latitude, longitude, notes, created_at FROM dive_centers;
DROP TABLE dive_centers;
ALTER TABLE dive_centers_new RENAME TO dive_centers;
CREATE INDEX IF NOT EXISTS idx_dive_centers_user ON dive_centers(user_id);

CREATE TABLE buddies_new (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'owner',
  name TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, name)
);
INSERT INTO buddies_new (id, user_id, name, notes, created_at)
SELECT id, 'owner', name, notes, created_at FROM buddies;
DROP TABLE buddies;
ALTER TABLE buddies_new RENAME TO buddies;
CREATE INDEX IF NOT EXISTS idx_buddies_user ON buddies(user_id);

CREATE TABLE dive_computers_new (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'owner',
  name TEXT NOT NULL,
  brand TEXT,
  model TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, name)
);
INSERT INTO dive_computers_new (id, user_id, name, brand, model, notes, created_at)
SELECT id, 'owner', name, brand, model, notes, created_at FROM dive_computers;
DROP TABLE dive_computers;
ALTER TABLE dive_computers_new RENAME TO dive_computers;
CREATE INDEX IF NOT EXISTS idx_dive_computers_user ON dive_computers(user_id);

-- Rebuild singleton tables to be keyed by user_id
CREATE TABLE user_settings_new (
  user_id TEXT PRIMARY KEY,
  language TEXT NOT NULL DEFAULT 'es' CHECK (language IN ('es', 'fr')),
  unit_system TEXT NOT NULL DEFAULT 'metric' CHECK (unit_system IN ('metric', 'imperial')),
  ascent_rate_limit_m_min REAL NOT NULL DEFAULT 15.0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT OR IGNORE INTO user_settings_new (user_id, language, unit_system, ascent_rate_limit_m_min, updated_at)
SELECT 'owner', language, unit_system, ascent_rate_limit_m_min, updated_at FROM user_settings;
DROP TABLE user_settings;
ALTER TABLE user_settings_new RENAME TO user_settings;

CREATE TABLE suunto_tokens_new (
  user_id TEXT PRIMARY KEY,
  access_token TEXT NOT NULL,
  refresh_token TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT OR IGNORE INTO suunto_tokens_new (user_id, access_token, refresh_token, expires_at, updated_at)
SELECT 'owner', access_token, refresh_token, expires_at, updated_at FROM suunto_tokens;
DROP TABLE suunto_tokens;
ALTER TABLE suunto_tokens_new RENAME TO suunto_tokens;

CREATE TABLE diver_profile_new (
  user_id TEXT PRIMARY KEY,
  full_name TEXT,
  birth_date TEXT,
  federation TEXT,
  license_number TEXT,
  club_name TEXT,
  club_number TEXT,
  license_category TEXT,
  insurance TEXT,
  valid_from TEXT,
  valid_until TEXT,
  license_pdf_r2_key TEXT,
  license_pdf_filename TEXT,
  license_qr_r2_key TEXT,
  ffessm_info_url TEXT,
  insurance_valid_until TEXT,
  medical_cert_status TEXT,
  last_synced_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT OR IGNORE INTO diver_profile_new (
  user_id, full_name, birth_date, federation, license_number, club_name, club_number,
  license_category, insurance, valid_from, valid_until, license_pdf_r2_key,
  license_pdf_filename, license_qr_r2_key, ffessm_info_url, insurance_valid_until,
  medical_cert_status, last_synced_at, updated_at
)
SELECT
  'owner', full_name, birth_date, federation, license_number, club_name, club_number,
  license_category, insurance, valid_from, valid_until, license_pdf_r2_key,
  license_pdf_filename, license_qr_r2_key, ffessm_info_url, insurance_valid_until,
  medical_cert_status, last_synced_at, updated_at
FROM diver_profile;
DROP TABLE diver_profile;
ALTER TABLE diver_profile_new RENAME TO diver_profile;
