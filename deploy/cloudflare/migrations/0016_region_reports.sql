-- Visitors by state or province. Additive only: one column with a default, and two new tables.
--
-- Off for every website until its owner turns it on. region_progress holds, for days not yet
-- processed, a keyed daily token with a country, subdivision and page view count. The scheduled job
-- keeps only counts for subdivisions with enough distinct visitors on that day (the rest become
-- 'Other') and deletes the tokens. No route returns a token.
ALTER TABLE sources ADD COLUMN regions_enabled INTEGER NOT NULL DEFAULT 0;

CREATE TABLE region_progress (
  project_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  day_utc TEXT NOT NULL,
  token TEXT NOT NULL,
  country TEXT NOT NULL,
  region TEXT NOT NULL,
  views INTEGER NOT NULL,
  PRIMARY KEY (source_id, day_utc, token, country, region)
);

CREATE INDEX region_progress_day ON region_progress (day_utc);

CREATE TABLE region_daily (
  project_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  day_utc TEXT NOT NULL,
  country TEXT NOT NULL,
  region TEXT NOT NULL,
  views INTEGER NOT NULL,
  PRIMARY KEY (source_id, day_utc, country, region)
);

CREATE INDEX region_daily_day ON region_daily (day_utc);
