-- Florence Live community, photos & urban safety schema
-- Standard SQLite syntax: runs on local Node (node:sqlite) and Cloudflare D1 without changes.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email_hash TEXT UNIQUE NOT NULL,
  nickname TEXT NOT NULL,
  trust_score INTEGER NOT NULL DEFAULT 10,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('pulse','checkpoint','roadwork','photo','theft','bike_theft','harassment','unsafe_area','tip')),
  anchor_key TEXT,
  anchor_label TEXT,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  text TEXT NOT NULL,
  photo_id TEXT,
  photo_ext TEXT,
  photo_hash TEXT,
  on_site INTEGER NOT NULL DEFAULT 0,
  camera_fresh INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','cleared','hidden')),
  confirms INTEGER NOT NULL DEFAULT 1,
  clears INTEGER NOT NULL DEFAULT 0,
  helpful INTEGER NOT NULL DEFAULT 0,
  flags INTEGER NOT NULL DEFAULT 0,
  views INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  expires_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_posts_status_created ON posts(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_category_created ON posts(category, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_anchor ON posts(anchor_key, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_photo_hash ON posts(photo_hash, created_at DESC);

CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  flags INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_comments_post ON comments(post_id, created_at ASC);

CREATE TABLE IF NOT EXISTS interactions (
  post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  actor_key TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('confirm','clear','helpful','flag')),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (post_id, actor_key, kind)
);
