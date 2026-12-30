# QA report: v0.22.0, visitors by state or province

**How this was produced.** A separate AI agent, started with clean context, wrote this report. It
received the repository, the specification and the release scope, not the implementing agent's
conversation or self-review, and it re-ran every check below itself. It did not change product code
or documents, commit, push or deploy. This file is the only file it leaves in the repository.

- **Date:** 2026-12-30
- **Commit tested:** `ba80fda5394cf6d8817bd3a968479382d47fe010` (branch `031-geo-subdivisions`)
- **Base:** `origin/main` at `a85814de91b4055a44d6441cf5152c9d88b225a4`
- **Toolchain:** Node 22.24.0, pnpm 9.15.4

## Recommendation: NO-GO as built

All automated gates pass. The problems are in behaviour that no test exercises: place names and
markers for large places, the dates the new table covers, and a public privacy statement that is now
false. Fix H1, H2 and M1 first. M2 is a small fix that is visible to every dark-theme user. The
release owner decides.

## Commands and results

All run with `env -u NODE_OPTIONS`.

| Command                                     | Result                                                           |
| ------------------------------------------- | ---------------------------------------------------------------- |
| `pnpm install --frozen-lockfile`            | Pass                                                             |
| `pnpm run format:check`                     | Pass (run before this report was added)                          |
| `pnpm run lint`                             | Pass                                                             |
| `pnpm run validate`                         | Pass: 224 files, 2244 tests passed, 2 skipped                    |
| `pnpm run build`                            | Pass                                                             |
| `pnpm browser-sdk:build`                    | Pass, no tracked file changed                                    |
| `pnpm coverage`                             | Pass: lines 96.91%, branches **90.13%**, statements 95.67%       |
| `pnpm audit --audit-level high`             | Pass: no known vulnerabilities                                   |
| `pnpm audit`                                | Pass: no known vulnerabilities at any level                      |
| `pnpm package:build`, `pnpm package:check`  | Pass                                                             |
| `pnpm docs:build`                           | Pass                                                             |
| Admin web browser tests (`playwright test`) | Pass: 94 of 94                                                   |
| Docs site tests (`playwright test`)         | Pass: 11, 2 skipped (analytics consent, skipped by the tests)    |

The browser tests used `/opt/pw-browsers/chromium-1243/chrome-linux64/chrome` through temporary
configs, since removed. The branch coverage margin over the 90% gate is 0.13 points.

No existing browser test covers the states and provinces feature. The evidence for it below comes
from temporary probes with a mocked report.

## Findings, by severity

### H1. Large places have no name and no map marker; Moscow's two regions are swapped

`apps/admin-web/src/analytics/geo/useRegionPlaces.ts:19-30`,
`apps/admin-web/src/analytics/geo/RegionMap.tsx:30-31`

The bundled region data does not use the same codes as ISO 3166-2 for a number of places. An
unmatched code is shown raw in the table, and its marker is silently dropped.

| Code sent                  | Shown in the console                    |
| -------------------------- | --------------------------------------- |
| `GB-ENG` (England)         | `ENG`, no marker                        |
| `AU-NSW` (New South Wales) | `NSW`, no marker (data has `AUS-2654`)  |
| `IT-25`, `IT-62`           | `25`, `62`, no marker                   |
| `BE-VLG`, `BE-WAL`         | raw code (data has provinces only)      |
| `MX-CMX`                   | raw code (data has `DIF`)               |
| `ZA-GP`                    | raw code (data has `GT`)                |
| `RU-MOW` (Moscow city)     | "Moskovskaya" (the name of the oblast)  |
| `RU-MOS` (Moscow oblast)   | "Moskva" (the name of the city)         |

Reproduction: serve a report with `AU: NSW 200, VIC 100` and `GB: ENG 220, SCT 30`, open Geography,
zoom in. The only markers for those countries are `#2 VIC` and `#2 SCT`; rank 1 is missing in both.

In a hand-picked sample of 110 codes in 56 countries, 21 had no name (the sample is not weighted by
traffic, and a few codes may be outdated forms). Which codes Cloudflare actually sends could not be
checked here; `GB-ENG` and `AU-NSW` are the current ISO codes. FR-008 asks for the subdivision name.
The release notes do not mention the gap.

### H2. The table and map cover whole UTC days, and the page does not say so

`apps/ingest-worker/src/storage/region-counts.ts:73-74`,
`apps/admin-web/src/analytics/geo/RegionTable.tsx:83-93`

The console offers 6 hours, 12 hours, 24 hours (the default), 7 days and 30 days. The region report
widens any range to every UTC day it touches. The country map and table next to it use the exact
range. With the default "Last 24 hours", the region table can include almost 48 hours of traffic
(all of yesterday and today so far), so a country's states can add up to far more than the country
itself.

Reproduction (real Worker, real schema): put 1000 views for `US-TX` on yesterday's date, send one
view now, ask for the last 6 hours. The report answers `US: 1001`.

The page shows no days covered and no explanation of why totals differ (bots, denied consent, whole
days, periods when the switch was off). FR-009 requires both statements. The MCP tool does say
"whole UTC days"; the console does not.

### M1. A published page still says only country and continent are collected

`docs/tour.md:23`: "Only country and continent are collected". This is false once a website owner
switches the feature on. FR-014 requires public privacy statements to be updated before release, and
the constitution requires documents and behaviour to agree. The page is part of the docs site.

### M2. In the dark theme the sea on the new map is white

`apps/admin-web/src/analytics/geo/RegionMap.tsx:74`

Reproduction: open Geography for a website with region rows and press "Dark". The map draws a
`rgb(255,255,255)` background rectangle with near-black countries on it, inside a dark card. The map
component is not given a background colour, so the library default applies. axe does not flag it.

### M3. A failed region write fails the whole ingest request and loses that count for good

`apps/ingest-worker/src/storage/d1-repositories.ts:615`, `:832-836`, `:438-447`

`plan.md` says the region write is best effort and never fails ingestion. Only a missing table or
column is tolerated. Reproduction: make the `region_daily` insert throw a transient error once.

- The request fails with the error instead of 202, after the page view was already counted.
- The retry is accepted, but `region_daily` stays empty because the event is already marked as seen.
- `dashboard_rollups` counts the event twice (that part predates this release).

Campaign and rage-click counts have the same shape already, so this is a widening of an existing
weakness, not a new kind. The `regions_enabled` read is also new on every page-view request,
including websites where the feature is off, and an error there fails the request too.

### M4. Specification and contracts do not match what was built

`specs/031-geo-subdivisions/spec.md:7`, `:77`; `plan.md`

- `spec.md` is still "Draft". FR-004, FR-005, FR-009, the acceptance scenarios and the edge cases
  still describe the dropped minimum; the addendum supersedes them in one sentence.
- FR-009 also asks for "days covered", which the addendum does not withdraw (see H2).
- `plan.md` promised contract documents for the setting and the report. There is no `contracts/`
  directory and no `tasks.md`. The constitution says specifications and contracts come first.

### M5. Accessibility regressions on the new map are recorded only as a "known limit"

`apps/admin-web/src/analytics/geo/RegionMap.tsx:74-101`

Once region rows exist, this map replaces the previous one and:

- countries are no longer keyboard focusable and have no accessible name on the map;
- there is no legend, so the shading has no scale;
- the hover and focus read-out is gone.

The country and region tables carry the values, which limits the impact. The constitution says
deferred accessibility work is invalid unless approved, time-bounded and tracked. None of the three
is recorded for this gap beyond the release notes, which mention only keyboard focus.

### L1. History stays visible after the switch is turned off, with no notice

`apps/admin-web/src/analytics/geo/RegionTable.tsx:35-41`. The "Turned off" text appears only when
there are no rows. With history, `enabled: false` is ignored and the page looks as if collection were
running. No document says that turning the switch off keeps earlier counts.

### L2. About 1 MB of region files that are never loaded is still in the package

`apps/admin-web/vite.config.ts:14`. The pattern `[A-Z]{2}-[12]-` misses names such as `KE-G-2-0`, so
47 fine-detail chunks (1,048,066 bytes) are bundled although the map stops below the zoom that uses
them. The comment above says nothing extra is bundled.

### L3. Cost model not updated

`docs/operations/cost-model.md` has no entry for `region_daily`. `plan.md` promised one. The feature
adds a D1 read per page-view request for every website and, when on, row writes per batch.

### L4. Stale comments that describe the dropped design

- `apps/ingest-api/src/domain/types.ts:41`: "with a per-day minimum".
- `apps/ingest-api/src/domain/types.ts:513`: `Other` is "everything below the minimum".
- `apps/ingest-worker/src/storage/d1-repositories.ts:1016`: "Turning it off also drops the tokens".
  No code does this and there are no tokens. It is misleading in privacy-relevant code.

## Security and privacy

| Check                                  | Result                                                                                                 |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Report without or with a wrong key     | 401                                                                                                    |
| Analyst key scoped to one website      | Own report 200, other website 404, change the switch 403                                               |
| Owner key scoped to one website        | Own report and change 200, other website 404                                                           |
| Wrong project, deleted website         | 404                                                                                                    |
| Range over 30 days, malformed range    | 400                                                                                                    |
| `regionsEnabled` not a boolean         | 400 at the Worker and the local API (existing tests)                                                   |
| Region code that is not 1-3 characters | Stored as `Unknown` (existing test)                                                                    |
| Off, bot, denied consent, Tor, unknown | Nothing stored (existing test)                                                                         |
| Stored columns                         | Project, website, day, country, region, views. No visitor value                                        |
| Raw event storage                      | The region is not added to the stored events                                                           |
| Deleted website                        | Scheduled run removes its `region_daily` rows                                                          |
| Retention                              | Expired by the same 32-day cut-off as funnel counts                                                    |
| Network requests from the new page     | None outside the local console                                                                         |
| Dependencies                           | Audit clean. New runtime libraries are MIT; region data is described upstream as public domain        |

The absence of a minimum count is a stated owner decision. It is disclosed in the switch text, the
privacy page, the review and the release notes. A listed place can stand for one person, and narrow
ranges do not narrow below a whole day.

No security blocker found.

## Accessibility evidence

Automated, on Geography with region rows (WCAG 2.0, 2.1 and 2.2 A and AA rule tags):

- axe: no violations, light, dark and zoomed. The existing suite also passed axe on all screens.
- 320 px wide: no page-level horizontal overflow.
- Zoom buttons have names and work from the keyboard; arrow keys pan the focused map.
- Markers have accessible names such as "California: 400 page views, rank 1".
- Tables have captions, column headers and row headers; the bars are hidden from assistive tools.

Not done: no screen reader was used, and no manual contrast or 200% zoom check of the new map. Marker
captions are visibly very small. The constitution asks for representative assistive-technology checks
on material interface changes.

## Upgrade and mixed versions

- **Schema 15 with data to 16:** applied migrations 0001-0015 to a local D1 (`wrangler --local`),
  added a website and traffic, then applied 0016. The website kept its data with
  `regions_enabled = 0`, `region_daily` was empty, the country total was unchanged, and a second apply
  reported nothing to do.
- **New Worker, schema 15:** events accepted, websites list and rename work, the report and switching
  the setting on answer 503 (the last two from the existing tests).
- **Old Worker (`origin/main`), new console:** the report answers 404, which the console turns into
  an update message; the website list has no `regionsEnabled`, so the switch is hidden.
- **Old Worker, schema 16 (rollback):** ingestion still works.
- **Old console, new Worker:** by code reading only; the old console sends no new field and ignores
  the extra one. Not run.

## Package

Download 3.59 MB, unpacked 12.98 MB, 459 files. Version 0.21.3 on npm is 3.10 MB unpacked in 37
files, so unpacked size is about 4.2 times larger. The release notes state the download size
correctly. Migration 0016 is included. See L2.

## Deployment validation

Validated locally: package install and console start (`package:check`), and the D1 upgrade above.

**Not validated**, because there is no Cloudflare account or deployment here:

- that `cf.regionCode` is populated on the Free plan, and for pixel requests (both listed under
  "Verify during build" in `plan.md`, with no recorded result);
- which codes Cloudflare sends for the places in H1;
- `vizoalica deploy <name> --update` against a real backend;
- `release.yml` and npm publishing.

A check on one deployed Worker before release would settle the first two.

## Conditions for a go

1. H1: names and markers for the unmatched codes and the Moscow swap, or an owner-accepted limit
   stated in the release notes.
2. H2: show the days covered and why totals differ, or restrict the report to the chosen range.
3. M1: correct `docs/tour.md`.
4. M2: give the map a theme background.
5. Owner decision, recorded, on M3 to M5 (fix, or accept with a tracked follow-up).
