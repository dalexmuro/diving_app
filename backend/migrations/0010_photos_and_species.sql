-- Migration 0010: Underwater dive photos (R2) and marine species sightings catalog
-- Authorized migration file (.security/authorized-sql.txt)
-- Strictly additive migration preserving all existing data.

CREATE TABLE IF NOT EXISTS dive_photos (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'owner',
  dive_id TEXT NOT NULL REFERENCES dives(id) ON DELETE CASCADE,
  r2_key TEXT NOT NULL,
  thumb_r2_key TEXT,
  mime_type TEXT NOT NULL DEFAULT 'image/webp',
  size_bytes INTEGER NOT NULL DEFAULT 0,
  caption TEXT,
  ai_status TEXT NOT NULL DEFAULT 'pending' CHECK (ai_status IN ('pending', 'done', 'failed')),
  ai_error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_dive_photos_user_dive ON dive_photos(user_id, dive_id, created_at);

CREATE TABLE IF NOT EXISTS species_catalog (
  id TEXT PRIMARY KEY,
  scientific_name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  common_name_fr TEXT,
  common_name_es TEXT,
  category TEXT NOT NULL DEFAULT 'other'
    CHECK (category IN ('fish', 'mollusk', 'crustacean', 'cnidarian', 'echinoderm', 'reptile', 'mammal', 'flora', 'other')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS dive_species_sightings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'owner',
  dive_id TEXT NOT NULL REFERENCES dives(id) ON DELETE CASCADE,
  photo_id TEXT REFERENCES dive_photos(id) ON DELETE CASCADE,
  species_id TEXT NOT NULL REFERENCES species_catalog(id) ON DELETE CASCADE,
  confidence TEXT CHECK (confidence IN ('high', 'medium', 'low')),
  confirmed_by_user INTEGER NOT NULL DEFAULT 0 CHECK (confirmed_by_user IN (0, 1)),
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_sightings_user_dive ON dive_species_sightings(user_id, dive_id);
CREATE INDEX IF NOT EXISTS idx_sightings_user_species ON dive_species_sightings(user_id, species_id);
CREATE INDEX IF NOT EXISTS idx_sightings_photo ON dive_species_sightings(photo_id);
