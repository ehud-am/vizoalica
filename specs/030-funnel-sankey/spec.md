# Spec 030: funnel Sankey charts (v0.21.0)

Status: built; user approved the design 2026-12-22 and asked that the crawl and spec configure and prioritize funnels. User decision 2026-12-22: use a daily visitor token for true (ordered, linked) funnels; visualize with Sankey charts.

## Goal
Show where visitors go through each spec funnel and where they leave: entry channel -> step 1 -> ... -> last step, with an "exit" branch at each step.

## Data model [likely; verify against code before build]
- Funnel definitions: the deployed per-website spec (`site_specs`, migration 0014) already holds funnels (<=10, <=8 steps; kinds page, action/click, event).
- New table `funnel_progress` (migration 0015, schema 15): website, funnel id, day, visitor-day token, furthest step, entry channel. One row per visitor-day-funnel.
- At ingest, an event matching step N advances a token only if it is at step N-1 (first step starts it). Strict order, same day only.
- Token: first 16 hex of the existing daily visitor identifier (HMAC of address + UA under the per-day salt). Same construction as v0.17 `visitorDay`. Unlinkable across days and websites once the salt is deleted.
- Daily job (same one that deletes salts): roll rows into `funnel_daily` (website, funnel, day, channel, step, visitors), then delete all token rows for that day. Tokens live until the next daily job (at most about 27 hours; the salt goes in the same run); only counts are kept (32 days, like other aggregates).
- Entry channel: existing bounded grouping (direct, search, social, referrer domain, campaign). No new visitor data.
- Small-count rule: suppress channel splits with < 3 visitors (merge into "Other").

## Privacy
- No cookie, no browser storage, no address stored. Token is internal, never returned by any route or tool.
- Tokens exist only for websites with at least one deployed funnel. Needs a privacy review doc (docs/privacy/funnels-review.md) before release.
- Limit: visits on different days never link; counts are same-day journeys.

## Surfaces
- Admin API: GET funnel report (website, funnel id, range) -> nodes/links with visitor counts.
- Console: Analytics > Funnels. Sankey per funnel (channel -> steps -> exit), step conversion %, range picker, empty/not-enough-data state, link to Manage > Spec.
- Chart: custom SVG (no new dependency; recharts 3 has Sankey but little control over exit nodes) [guess]. Accessible table alternative, colors via dataviz palette, light/dark.
- MCP: read-only `get_funnels` (website, funnel, range). Skill reference updated.
- Docs: operations/funnels.md, goals.md "Not in this release" updated, privacy review, release notes.

## Out of scope
Cross-day funnels, per-visitor paths, unordered steps, backfill of history (funnels count from deploy time), editing funnels in console.

## Risks
- Hot path cost: spec lookup per event needs caching in the Worker (KV/memory, short TTL).
- Spec changes mid-day: progress rows keyed by funnel id; step list change resets that funnel's open rows.
- Cloud sessions cannot test on a live site.

## Release steps
Branch, spec + tasks, migration 0015, Worker ingest + daily rollup, API, console Sankey, MCP tool, docs + privacy review, tests (90% branch gate), QA report, release PR; user approves in chat, then merge = release. User must run `vizoalica deploy <env> --update --all` (schema 15).

## Added during the build
- Spec funnels gain `priority` (1 to 3, default 2) and `track` (default true). Priority orders the console, report and `SPEC.md`; `track: false` means no counts and no goals. The crawl guide asks which funnels matter and which to track.
- Tokens are written only for tracked funnels of a deployed spec, best effort: a failure never fails an ingestion.
- Report counts are by UTC day: a range counts every day it touches.
- Sankey is custom SVG (`apps/admin-web/src/analytics/sankey.ts` lays it out; unit tested).
- QA fixes (v0.21 review): no token for denied consent or bots; roll-up one day at a time and its failure never blocks the purge; warnings for page steps that cannot match a stored page key; consecutive identical steps refused; `switchedOff` count and an entry-channel table in the console; the deploy plan says which funnel counts restart when steps change.
