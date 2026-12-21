-- Site specs: what a crawl found out about one website (what it does, pages, calls to action) and the
-- funnels to model, deployed by an assistant. Additive only: one new table. A spec is website
-- configuration, never visitor data. Only the latest version is kept.
CREATE TABLE site_specs (
  project_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  content_hash TEXT NOT NULL,
  spec_json TEXT NOT NULL,
  rendered_md TEXT NOT NULL,
  applied_at TEXT NOT NULL,
  applied_by TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (source_id)
);
