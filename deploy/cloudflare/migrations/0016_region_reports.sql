-- Visitors by state or province. Additive only: one column with a default, and one new table.
--
-- Off for every website until its owner turns it on. region_daily holds page view totals per day,
-- country and subdivision, with no visitor token or identifier.
ALTER TABLE sources ADD COLUMN regions_enabled INTEGER NOT NULL DEFAULT 0;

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
