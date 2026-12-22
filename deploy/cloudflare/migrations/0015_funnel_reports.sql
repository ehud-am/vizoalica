-- Funnel reports: ordered, same-day funnels from the deployed site spec. Additive only: two new tables.
--
-- funnel_progress holds, for the current UTC day only, how far each daily visitor token has got in
-- each funnel. The token is a keyed digest of the visitor's daily identifier (a salt deleted after the
-- day), so it links one visitor's steps within a day and nothing more. The scheduled job turns the
-- rows of finished days into counts (funnel_daily) and deletes them. No route returns a token.
CREATE TABLE funnel_progress (
  project_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  funnel_id TEXT NOT NULL,
  shape TEXT NOT NULL,
  day_utc TEXT NOT NULL,
  token TEXT NOT NULL,
  step INTEGER NOT NULL,
  channel TEXT NOT NULL,
  PRIMARY KEY (source_id, funnel_id, shape, day_utc, token)
);

CREATE INDEX funnel_progress_day ON funnel_progress (day_utc);

-- Counts only: visitors per day, entry channel, and furthest step reached.
CREATE TABLE funnel_daily (
  project_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  funnel_id TEXT NOT NULL,
  shape TEXT NOT NULL,
  day_utc TEXT NOT NULL,
  channel TEXT NOT NULL,
  step INTEGER NOT NULL,
  visitors INTEGER NOT NULL,
  PRIMARY KEY (source_id, funnel_id, shape, day_utc, channel, step)
);

CREATE INDEX funnel_daily_day ON funnel_daily (day_utc);
