# Implementation Plan: Visitors by state or province

> Superseded in part: see the last addendum in `spec.md`. There is no visitor minimum, token, `region_progress` or rollup.

Spec: [spec.md](spec.md). Target release: 0.22.0 [likely]. Pattern follows the funnel rollup (spec 030).

## Data: migration `0016_region_reports.sql` (additive, schema 16)

- `sources.regions_enabled INTEGER NOT NULL DEFAULT 0`
- `region_progress(project_id, source_id, day_utc, token, country, region, views)`, key: source, day, token, country, region; index on day.
- `region_daily(project_id, source_id, day_utc, country, region, views)`, key: source, day, country, region; index on day.

No change to the `dimension_kind` CHECK, so no table rebuild (the issue expected one).

## Changes

| Area | File | Change |
| --- | --- | --- |
| Classify | `ingest-worker/src/analytics/classifier.ts` | Read `cf.regionCode`; accept 1-3 letters or digits, else `Unknown`; none for `T1` or unknown country |
| Types | `ingest-api/src/domain/types.ts` | `region` in request context; `regionsEnabled` on source; `RegionsReport` |
| Rollup | new `ingest-worker/src/storage/region-rollups.ts` | Record open day; suppress and roll up closed days; report query |
| Ingest | `storage/d1-repositories.ts` | Best-effort write when enabled, not bot, consent not denied; failure never fails ingestion |
| Token | same | HMAC of daily visitor identifier, scope `region-v1` + website; no identifier, no count |
| Retention | `d1-repositories.ts`, scheduled job | Roll up, then purge; drop progress older than 2 days even if rollup fails; expire `region_daily` |
| Delete | `purge-deleted.ts` | Include both tables |
| Schema | `schema-version.ts` | 16 |
| Admin API | `http/admin-adapter.ts` | `regionsEnabled` on create/update (operator only); `GET` regions report (project, website, country, range); delete open-day rows when disabled |
| Console API | `local-ops-api/src/routes/websites.ts`, `analytics.ts`, `remote-client` | Pass through setting and report |
| Console | `GeographyPage.tsx`, `geo/CountryTable.tsx`, new `geo/RegionTable.tsx`, hook | Country selection, table, empty / off / upgrade states |
| Console | `manage/WebsiteEditPage.tsx`, `components/WebsiteForm.tsx` | Toggle with privacy note |
| Names | `scripts/generate-world-geo.mjs`, `admin-web/src/geo/` | Bundled ISO 3166-2 names, lazy loaded; pick a source and check its license |
| MCP | `cli/src/mcp/server.ts`, `skills/vizoalica/` | Read-only `get_regions`; update skill and data model |
| Contracts | local-ops and admin contracts | Document setting and report; no change to the event contract or browser SDK |

## Rollup rule (per website, closed day, country)

1. Release subdivisions with 10 or more distinct tokens.
2. Sum the rest, including `Unknown`, into `Other`.
3. If `Other` is non-empty with under 10 distinct tokens, merge the smallest released subdivision into it. Repeat until 10 or more, or one `Other` row remains.
4. Write counts and delete that day's tokens in one batch.

## Privacy, security, cost, accessibility

- New `docs/privacy/regions-review.md`; change the "Rejected for now" row in `audience-attributes-review.md` (city stays rejected).
- Update `docs/operations/privacy.md` (Location), `operator-local.md`, `ai.md`, `README.md`, `llms.txt`.
- Threats: subtraction across rows or ranges (rules above); traffic padding by an attacker to reach the minimum (accepted, low [guess]); cross-project access (isolation tests).
- Residual: country total minus the region table also includes bots and unreleased days; the privacy review must assess it.
- Cost: with regions on, about 1 extra D1 write per counted page view [likely]; document it.
- Accessibility: real table, selectable country rows by keyboard, map stays supplementary.

## Tests

- Unit: code validation; rollup rule, including boundaries 9/10 and complementary merge.
- Integration: setting off stores nothing; disable; bot; consent; retention; rollup failure; old schema.
- Contract and negative: roles, project isolation, malformed country or range.
- Console: table states, accessibility, end to end. Coverage stays above 90%.

## Order of work

1. Privacy review (approve first).
2. Migration, classifier, rollup, ingest.
3. Admin and console APIs.
4. Console.
5. MCP, skill, docs, release notes.
6. Clean-context QA review; release only on explicit approval. Operators upgrade with `vizoalica deploy <env> --update --all`.

## Verify during build

- `cf.regionCode` is populated on the Free plan [likely]; check on a deployed Worker.
- Pixel requests carry it [likely].
- Scheduled job frequency supports SC-003.
