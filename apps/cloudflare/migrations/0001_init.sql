-- CiteDock D1 Initial Schema (SQLite / Cloudflare D1)
-- Stores multi-property search analytics (past GSC's 16-month retention limit),
-- Cloudflare 14-bot AI crawler traffic, deterministic SEO+GEO audits, and sync logs.

CREATE TABLE IF NOT EXISTS properties (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  domain TEXT NOT NULL UNIQUE,
  site_url TEXT NOT NULL,
  default_lang TEXT NOT NULL DEFAULT 'en',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS daily_search_metrics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('gsc', 'bing')),
  date TEXT NOT NULL,
  page_url TEXT NOT NULL,
  query TEXT NOT NULL DEFAULT '',
  clicks INTEGER NOT NULL DEFAULT 0,
  impressions INTEGER NOT NULL DEFAULT 0,
  ctr REAL NOT NULL DEFAULT 0,
  position REAL NOT NULL DEFAULT 0,
  UNIQUE(property_id, source, date, page_url, query)
);

CREATE INDEX IF NOT EXISTS idx_daily_search_metrics_prop_date
  ON daily_search_metrics(property_id, date DESC);

CREATE INDEX IF NOT EXISTS idx_daily_search_metrics_prop_page
  ON daily_search_metrics(property_id, page_url, date DESC);

CREATE INDEX IF NOT EXISTS idx_daily_search_metrics_prop_query
  ON daily_search_metrics(property_id, query, date DESC);

CREATE TABLE IF NOT EXISTS ai_crawler_hits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  page_url TEXT NOT NULL,
  bot_name TEXT NOT NULL,
  bot_category TEXT NOT NULL CHECK (bot_category IN ('search', 'agent', 'training')),
  requests INTEGER NOT NULL DEFAULT 0,
  status_2xx INTEGER NOT NULL DEFAULT 0,
  status_4xx_5xx INTEGER NOT NULL DEFAULT 0,
  UNIQUE(property_id, date, page_url, bot_name)
);

CREATE INDEX IF NOT EXISTS idx_ai_crawler_hits_prop_date
  ON ai_crawler_hits(property_id, date DESC);

CREATE INDEX IF NOT EXISTS idx_ai_crawler_hits_prop_page
  ON ai_crawler_hits(property_id, page_url, date DESC);

CREATE INDEX IF NOT EXISTS idx_ai_crawler_hits_prop_cat
  ON ai_crawler_hits(property_id, bot_category, date DESC);

CREATE TABLE IF NOT EXISTS page_audits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  page_url TEXT NOT NULL,
  audited_at TEXT NOT NULL,
  geo_score REAL NOT NULL,
  geo_grade TEXT NOT NULL,
  seo_score REAL NOT NULL,
  seo_grade TEXT NOT NULL,
  readiness_score REAL NOT NULL,
  llms_txt_status TEXT NOT NULL,
  ai_search_allowed INTEGER NOT NULL DEFAULT 0,
  result_json TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_page_audits_prop_page_time
  ON page_audits(property_id, page_url, audited_at DESC);

CREATE TABLE IF NOT EXISTS sync_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('running', 'ok', 'error', 'skipped')),
  rows_written INTEGER NOT NULL DEFAULT 0,
  error TEXT
);

CREATE INDEX IF NOT EXISTS idx_sync_runs_prop_time
  ON sync_runs(property_id, started_at DESC);
