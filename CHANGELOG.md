# Changelog

All notable changes to Vizoalica are documented in this file.

## [Unreleased]

## [0.23.0] - 2027-01-01

### Added

- Drill-down from report counts to events (#147). A count on Pages, Sources, Events, Actions, Campaigns, Rage
  clicks, Geography, Technology and Traffic quality opens a table of the events behind it, and each event opens a
  page with every stored field. Reads the raw event batches in R2 through a new read-only Worker route; no migration.
  Only events still in R2 (7-day lifecycle [likely]) can be opened.
- Raw events now store the country, state or province, browser, operating system, device, traffic class and browser
  version the Worker derived from the request (never a visitor identifier). Geography and Technology drill-downs list
  events received after the backend is updated; earlier events have none of these values.

### Fixed

- The `deploy-cli` test for the OneCLI Node options no longer depends on the `NODE_OPTIONS` of the machine running it.

## [0.22.2] - 2026-12-30

### Changed

- Geography uses one map, `react-svg-worldmap`, with and without state counts. No names are printed on it:
  hover, focus or select a country, or a state marker, for its value. The old map is removed.
- The website page is reorganized: status and details, then what is counted, goals and access keys.

### Fixed

- On the map, countries with traffic that it draws are reachable by keyboard, with a value read-out and a legend.
- A switch on the website page reports success or failure beside itself, and says when the backend needs
  an update.
- Switching project while a website change is saving no longer empties the website list.
- The chosen website is no longer forgotten when the console starts twice in quick succession.
- State and province names for current codes in Czechia, Norway, Morocco, Kazakhstan, the Philippines,
  Sri Lanka, Singapore, Bahrain and Croatia.

## [0.22.1] - 2026-12-30

### Added

- The website page shows whether states and provinces are counted, with a one-click switch.

### Changed

- The no-script pixel switches on and off with one click on the website page.

## [0.22.0] - 2026-12-30

### Added

- **States and provinces** (Analytics > Geography): the 10 leading places per country with a zoomable map
  (`react-svg-worldmap`) and table. Off by default per website. No minimum visitor count.
  Migration 0016 (schema 16) adds `sources.regions_enabled` and `region_daily` (totals only).
- MCP tool `get_regions` and admin route `GET .../regions/report`.

### Security

- `minimatch` override raised to 11.0.25 (GHSA-p9q2-3w37-w9wr, moderate, development only).

### Changed

- Dependency and GitHub Actions updates (Dependabot).

## [0.21.3] - 2026-12-24

### Added

- **`vizoalica doctor`**: checks Node.js, the operating system, npm, Cloudflare access, and the environments file, and says how to fix each. Read-only; it contacts nothing.
- **Check an install** and **Status and maintenance** pages, and a five-term glossary in the quick start, on vizoalica.dev.

### Changed

- **README and npm README now match the code**: the console's reports, funnels in what is collected, browser sign-in as the default way to reach Cloudflare, and adding a website into the project chosen at the top.
- **Docs site**: the agent warning is the first thing in the deploy step; internal pages sit under a separate "Contributing" group; internal paths are gone from old release notes.
- **CI**: the docs-site run now fails on main when publishing is not set up, instead of printing a notice.

## [0.21.2] - 2026-12-23

### Security

- Bumped the `hono` override to 4.13.26 (GHSA-fchq-xxfc-3c5m, low; reached through the MCP SDK). The browser SDK no longer uses `Math.random()` for its page-load id (CodeQL js/insecure-randomness); it uses Web Crypto, with a counter fallback. The site (vizoalica.dev) is now light only: no dark theme and no appearance switch. Two test URL checks now compare the host exactly. No backend change, no migration.

## [0.21.1] - 2026-12-23

### Changed

- **Messaging**: the site, README and npm README now lead with "Web analytics for the AI age" and four points: born in the AI age, really free, as private as it gets, and cost-effective.
- **Site**: "Release notes" is now "Changelog" and lists the latest 10 versions. A footer with links to GitHub and npm is on every page, and the header has an npm link.

## [0.21.0] - 2026-12-22

### Added

- **Analytics > Funnels**: each funnel of the deployed site spec as a Sankey chart (entry channels, ordered steps,
  where visitors left). Migration 0015 (schema 15) adds `funnel_progress` (same-day tokens) and `funnel_daily`
  (counts). Tokens live until the next daily job, then become counts; none for denied consent or bots.
- Funnel `priority` (1 to 3) and `track` in the site spec; the crawl asks which funnels matter and which to count.
- MCP tool `get_funnels` and admin route `GET .../funnels/report`.
- Crawl scope controls (#129): max pages and depth, include and exclude path patterns, robots.txt and sitemap.xml;
  the scope is recorded in the spec (`crawl.scope`) so a re-crawl can repeat it.
- Crawl change detection (#128): MCP tool `compare_spec` and the `deploy_spec` plan list pages, calls to action and
  funnels that were added, removed, renamed or moved, and funnel steps whose target was not found.
- Suggested custom events (#130): the spec's `events` give names, properties (no personal data), where to place the
  `track()` call, and the funnel step each measures.
- Update flows (#127): on a staging or test site the user names and approves per flow, the crawl may exercise a flow
  with synthetic data and records steps, success, failures and cleanup in the spec (`flows`). Never on the live site.

## [0.20.0] - 2026-12-21

### Added

- A site spec per website: `/vizoalica crawl <address>` crawls in the assistant, drafts a spec (what the site does,
  pages, calls to action, funnels), asks the user questions, and deploys it to an environment after confirmation.
  Migration 0014 (schema 14) stores one spec per website; deploying creates a goal per funnel step.
- MCP tools `validate_spec`, `get_spec`, and `deploy_spec` (the only writing tool: it needs `confirmed`, and `replace`
  when a spec exists). Console **Manage > Spec** shows a website's deployed spec.

### Removed

- **Breaking**: the `vizoalica crawl` command from 0.18 (its work moved into the assistant).

## [0.19.0] - 2026-12-20

### Added

- The MCP server serves the Vizoalica skill over MCP (the Skills extension, SEP-2640): `skills/list`, `skills/get`, and
  every skill file as a `skill://vizoalica/...` resource with SHA-256 digests. Clients that support it need only
  `vizoalica mcp install`; `vizoalica skill install` stays for the others.

## [0.18.0] - 2026-12-20

### Added

- `/vizoalica crawl <address>`: an AI assistant with a browser crawls a website read-only and writes a site profile
  (what the site does, pages, calls to action, funnels). `vizoalica crawl validate | render | plan | apply` check it,
  write `SITE.md`, and turn approved funnel steps into goals.
- `vizoalica deploy <environment> --status` reads the backend: its version, database schema and health.
- Console: a **Set goal** link beside each page, action and event in the Pages, Actions and Events reports opens the website's goal form with the kind and target filled in (#108).

### Removed

- **Breaking, no redirects**: the v0.17 learning implementation: `vizoalica spec`, `/vizoalica learn`, the console
  Spec page, the `get_spec`, `learn_start`, `learn_get` and `check_funnel` tools, learning mode and its Worker
  variables, the page-structure event, the per-day visitor token, `vizoalica learning-mode` and
  `vizoalica deploy --learning-mode`, and the example spec CI workflow. Migration 0013 drops the `site_specs` table.

## [0.17.2] - 2026-11-27

### Changed

- **Breaking, no redirects**: `vizoalica learn status | enable-guide | disable-guide` is now
  `vizoalica learning-mode status | enable | disable` (still prints steps only); `--days` is now `--duration`.

### Removed

- `vizoalica mapping export | apply` and the guided-setup page. `/vizoalica learn` and `vizoalica spec apply` replace
  them. The MCP tool `get_inventory` stays; its note now points to `vizoalica spec apply`.

## [0.17.1] - 2026-11-25

### Added

- `vizoalica spec show <environment> [--json]` and a view-only **Manage > Spec** page in the console show the latest
  spec stored on the backend. `vizoalica learn status` suggests the next step.

### Changed

- **CLI cleanup**: `vizoalica learn enable | disable` are renamed `enable-guide | disable-guide` because they only print
  instructions; the old names say so and exit 1. `--sample` is now `--sample-percent`. `--option=value` is accepted by
  every command, `<command> --help` and `-h` work for every command, usage text uses `<environment>` consistently, and
  help marks what each command changes (read-only, this computer, Cloudflare, backend, AI client, prints steps).
  `rotate` lists `--cloudflare-login` with the main options.
- README, npm README, docs and site cover the learn features; "Why Vizoalica" now leads with self-deployed, data stays
  in your account, free to deploy, and AI-first self-learning. Docs explain how a spec is created, viewed and changed
  without git, and that `VIZOALICA_LEARN_SAMPLE` is a percent of visits.

## [0.17.0] - 2026-11-25

### Added

- **Site spec (ontology)**: versioned JSON files (pages, actions, events, groups, campaigns, funnels, paths, goals,
  decisions) with a generated `ONTOLOGY.md` kept in sync (`spec validate --check`). `vizoalica spec init | validate |
render | diff | apply | pull | export | import`. With git the folder is the source of truth; without it the backend
  keeps the latest version. Personal data (emails, IP addresses, phone numbers) is refused.
- **`/vizoalica learn [depth]`** in the Vizoalica skill, with MCP tools `learn_start`, `learn_get`, `check_funnel`
  and `get_spec` (read-only). Operator answers about unlabeled controls and conflicting descriptions are kept in
  `decisions.json` and reused.
- **Learning window** (off by default): Worker variables `VIZOALICA_LEARN_START`, `VIZOALICA_LEARN_DAYS`,
  `VIZOALICA_LEARN_SAMPLE`; a bounded `com.vizoalica.page_structure.v1` event, raw store only; `vizoalica learn
status | enable | disable`. Worker routes `GET/PUT /spec` and `GET /learn/sample`.
- **Funnels across pages**: while a learning window is open the raw store keeps a one-way token per visitor and UTC day
  (cut from the daily visitor identifier; random per-day salt deleted after the day; no address stored; never returned).
  Funnels may use `"within": "day"`; digest quality adds `linkedShare`.
- **Privacy hardening from review**: `data-vizoalica-ignore` is honoured inside headings, labels and control names;
  the spec validator checks path patterns, page keys and decision subjects; rare text is dropped from every digest
  section (floor of 3 page loads); the day token differs per website; denied-consent structure events are refused.
- **Example CI workflow** `examples/spec-ci/spec-workflow.yml`: validate and diff on pull requests, apply on main.
- **One database migration** (additive): `0012_site_specs.sql` (schema 12). Update with
  `vizoalica deploy <name> --update`.

### Changed

- `wrangler.example.toml` sets `keep_vars = true`, so variables set in the Cloudflare dashboard survive a redeploy.

## [0.16.0] - 2026-11-22

### Changed

- **Events page** no longer shows the per-interval "Exact event values" table. The chart, the events list and the
  top pages remain.
- **`vizoalica console`**: typing `o` or `open` and pressing Enter always shows the console. If a console tab is
  open it is reloaded; otherwise a new browser tab opens. Works with `--no-open` too.
- New local endpoint `GET /api/console/live` (event stream; sends only a reload signal; no data).
- No database migration. No backend update needed.

## [0.15.0] - 2026-11-21

### Added

- **Guided setup** ([spec 027](specs/027-guided-setup/spec.md)). An AI assistant on your computer proposes page
  names, groups, grouping rules and goals from what a website collected; you review a file, then apply it.
  `vizoalica mapping export <env>` writes an inventory (page keys, actions, events, referrers, counts; no visitor
  data). `vizoalica mapping apply <env> <file>` shows a diff and, after a yes (or `--yes`), creates goals, saves
  rules, and saves names. Nothing is removed; the file is validated like the console. The assistant never writes
  to your backend.
- **Page names and groups** (display-time labels, up to 500 per website). They apply to all data already
  counted and can be changed at any time. Shown beside the page key in the console and in assistant answers.
- MCP tool `get_inventory` (read-only); `get_traffic_overview` returns `pageNames`. A guided-setup recipe in the
  Vizoalica skill.
- Worker routes `GET /inventory` and `GET/PUT /labels` per website.
- **One database migration** (additive): `0011_page_labels.sql` (schema 11). Update with
  `vizoalica deploy <name> --update`; until then guided setup answers "database update needed" and nothing else
  changes.

### Changed

- `pnpm vizoalica console` from a source checkout now opens the browser by default, like the npm command
  (issue #98). `--no-open` skips it.
- Routine dependency updates (dev tooling, `wrangler`, `recharts`, `vite`, Tailwind).

### Security

- Pinned `hono` to 4.13.16 and `@hono/node-server` to 2.1.6 (pulled in by the MCP SDK) to fix the open
  Dependabot advisories. `pnpm audit` reports no known vulnerabilities.

## [0.14.1] - 2026-11-05

### Fixed

- **Pixel path slots free themselves** (issue #86). Each counted pixel path records `last_seen_at` (refreshed at most
  once a day); a path unseen for 32 days is deleted by the daily cleanup, so made-up or renamed paths no longer hold
  the per-website limit for good. Documented in the pixel guide.
- **Goal limit holds under concurrency** (issue #88): the 20-goal limit is checked in the same statement that adds
  the goal. Page goals and grouping patterns that could never match (trailing slash, doubled slash, spaces,
  numeric ids) are refused with a clear error. The goals panel shows a retryable error for a failed request and the
  "older backend" note only for a backend that predates goals.
- `VIZOALICA_PIXEL_MAX_PATHS` with an invalid value is ignored (default 100) instead of stopping the Worker.
- README lists goals and grouping rules under "Collects"; pixel docs show the real `/readme` and `/npm/readme` paths.

### Added

- Privacy review for goals, grouping rules and pixel paths (issue #87), with retention for each.
- **One database migration** (additive apart from a backfill of its own new column; annotated):
  `0010_pixel_path_expiry.sql` (schema 10). Update with `vizoalica deploy <name> --update`; until then slots are
  not freed and nothing else changes.

## [0.14.0] - 2026-11-03

### Added

- **Goals** (issue #63). Per-website goals of three kinds (page view of a path, click action, custom event), a
  **Goals** report (conversions, distinct visitors, rate, trend), a goals panel on the website page, admin API
  routes under `/v1/admin/projects/<id>/sources/<id>/goals`, and the `get_goals` assistant tool. Conversions are
  read from existing counts; a page goal has no visitor figure. Up to 20 goals per website.
- **Page grouping rules** (issue #62). `groupingRules` on a website maps path patterns (`*` one segment, final `**`
  the rest, no regular expressions) to page keys, applied as events arrive; website → Edit → Group pages.
- **Pixel path limit** (issue #82). At most 100 distinct paths per website (`VIZOALICA_PIXEL_MAX_PATHS`); the
  website status reports `pixelPaths`, and the console and `get_website_status` say when the limit is reached.
- **One database migration** (additive): `0009_goals_grouping_pixel_cap.sql` (schema 9: one column with a default,
  two tables). Update with `vizoalica deploy <name> --update`.

### Fixed

- `get_website_status` misdiagnosed websites that need no token (issue #83): it now probes the script tag.
- `compare_periods` with `previous_start` and no `previous_end` now compares a period as long as the current one.
- The assistant's instructions mark all site-controlled text (paths, referrers, event and action names) untrusted.
- The access keys page button reads "+ Add key" on one line (issue #69).
- `minimatch` 11.0.1 resolves the open Dependabot alert (issue #84).

## [0.13.1] - 2026-10-31

### Changed

- **README pixel uses the shared website key.** The pipeline reads `VIZOALICA_INGEST_ENDPOINT` and
  `VIZOALICA_WEBSITE_KEY`, the same variables as the docs site; `VIZOALICA_README_WEBSITE_KEY` is no longer read.
  The repository README counts under the page `/readme` and the npm README under `/npm/readme`, so they can be
  told apart. The filled block keeps Prettier's blank lines, so the file stays formatted after the workflow runs.
- Dependency updates: `reviewdog/action-actionlint` 1.80.8 and the minor-and-patch group.

## [0.13.0] - 2026-10-27

### Added

- **No-script pixel** (issue #47). `GET /v1/pixel.gif?website=<website-key>&path=/npm/vizoalica` records one page
  view and returns a 1x1 GIF with `Cache-Control: no-store`, for pages that cannot run the script, such as a GitHub
  or npm README. It is off by default and switched on per website (`pixelEnabled`, console: website → Edit), because
  an image request carries no origin and hits can be forged. Pixel events are marked `pixel` in the raw archive.
  Visitors are counted with the daily salted digest; nothing is stored in the browser. Known limits: image proxies,
  generic referrers, blockers. New docs page: [Count views of a README](docs/operations/pixel.md); privacy review:
  [pixel](docs/privacy/pixel-review.md).
- **README pixel from the pipeline.** `scripts/readme-pixel.mjs` fills a marked block in a README from
  `VIZOALICA_INGEST_ENDPOINT` and `VIZOALICA_README_WEBSITE_KEY` (or `VIZOALICA_WEBSITE_KEY`). A workflow
  (`readme-pixel.yml`) does it for `README.md` on a push to `main`; the npm build does it for the package README.
- **One database migration** (additive): `0008_pixel_page_views.sql` (one column with a default). Update with
  `vizoalica deploy <name> --update`.

## [0.12.1] - 2026-10-25

### Fixed

- **Security updates.** `undici` 7.30.1 (through `wrangler`'s local runtime; one high, two moderate advisories),
  `fast-uri` 3.1.9 (through `ajv`; four moderate and low advisories) and `ip-address` 10.7.4 (through the MCP SDK;
  one moderate advisory). No database migration and no change to behavior; the Worker is rebuilt.
- **Dependabot security updates** failed on `main` because the `vitest` and `@vitest/coverage-v8` versions were
  pinned apart; both are now 4.1.12.

### Changed

- **The documentation site sends unsigned events** (`data-token-url="none"`): no token endpoint, Pages Function or
  signing secret. Its workflow reads the public settings from repository variables, and accepts
  `VIZOALICA_WEBSITE_KEY` (the older `VIZOALICA_PUBLIC_SOURCE_KEY` still works).
- **Accessibility:** the docs search button and the console's install-path tabs are named by their visible text.

## [0.12.0] - 2026-10-24

### Added

- **Rage clicks report.** The console has a **Rage clicks** page and the MCP server a `get_rage_clicks` tool: the
  buttons and links that visitors click 3 or more times within a second, with bursts over time and, per control,
  its page, bursts, all clicks, and bursts per click. The SDK detects bursts in the browser (mouse and touch only,
  at most one burst per control every 5 seconds and 20 a minute per page load) and sends one extra action event
  flagged `rage: true`, in its own request. Only a count per minute, page and control is stored: no visitor, no
  session, no click position. New docs page: [Rage clicks](docs/operations/rage-clicks.md); privacy review:
  [rage clicks](docs/privacy/rage-clicks-review.md).
- **One database migration** (additive): `0007_rage_click_reports.sql` (two tables). Only bursts received after
  the update are counted. Update with `vizoalica deploy <name> --update`, before bundling the new SDK.

## [0.11.1] - 2026-10-18

### Changed

- **Dependency updates only; no database migration, no change to behavior.** `wrangler` 4.150.0, `vite` 8.3.4,
  `zod` 4.6.7, `@playwright/test` 1.64.0, `prettier` 3.9.10, `@typescript-eslint` 8.71.2 and
  `@testing-library/user-event` 14.6.8, and the pinned `reviewdog/action-actionlint` 1.80.2 in CI. The package, the
  Worker and the console are rebuilt with them. Contributors running the browser tests need
  `playwright install chromium` once for the new Playwright.

## [0.11.0] - 2026-10-17

### Added

- **Campaigns report** (#59). The console has a **Campaigns** page and the MCP server a `get_campaigns` tool: page
  views and visitors by `utm_source`, `utm_medium` and `utm_campaign`, the share of all page views that came from a
  tagged link, a trend, and the top combinations. Filter by source, medium or campaign. The SDK reads only these
  three parameters from the landing address, on the first page view of a page load, cleans them (lowercase, emails,
  long digit runs and tokens replaced, 64 characters) and the backend cleans them again; every other query value is
  still dropped. New docs page: [Campaigns](docs/operations/campaigns.md).
- **Exclude internal traffic** (#61). A website can list IP addresses and ranges (IPv4 and IPv6, up to 25) whose
  visits are dropped on arrival and never stored, set on the website's Edit page. The website page shows how many
  events were dropped in the last 30 days (a count per day, no address); `get_website_status` reports the same.
  Separately, opening a site with `?vizoalica_ignore=1` turns Vizoalica off in that browser (`=0` turns it back
  on). New docs page: [Exclude your own visits](docs/operations/internal-traffic.md).
- **Two database migrations** (additive): `0005_campaign_reports.sql` (three tables) and
  `0006_internal_traffic_exclusion.sql` (one column on `sources` and one table). Only page views received after the
  update are counted in the Campaigns report; the report says so for an earlier range. Update with
  `vizoalica deploy <name> --update`.
- **Privacy reviews** for both: [campaign labels](docs/privacy/campaign-labels-review.md) and
  [internal traffic](docs/privacy/internal-traffic-review.md).

### Changed

- **Update the backend before bundling the new `@vizoalica/browser-sdk`.** The page-view event gained an optional
  `campaign` field; a backend older than this release rejects page views that carry it. Websites that load the SDK
  from their own backend are unaffected.
- The one thing the SDK can write to a browser is the `?vizoalica_ignore=1` switch, on your own device and only
  when you open a link asking for it. Visitors' browsers still get nothing.

## [0.10.0] - 2026-10-10

### Added

- **Custom events report** (#60). The console has an **Events** page and the MCP server a `get_custom_events`
  tool: each event with its count, distinct visitors, and pages, a trend, the top pages of one event, and its
  most common property values (text and true/false only, redacted, 64 characters). Filter by event or page.
  New docs page: [Custom events](docs/operations/custom-events.md).
- **Database migration `0004_custom_event_reports.sql`** (additive: four tables). Only events received after
  the backend update are counted; the report says so for an earlier range. Update with
  `vizoalica deploy <name> --update`.
- **Custom events carry their page.** The SDK adds the page key to `track()` events. An optional `page` field
  was added to the event schema; a backend older than this release rejects events that carry it, so update the
  backend before bundling the new `@vizoalica/browser-sdk`.

### Fixed

- **A website with no token is no longer reported as misconfigured.** The website page, Health and the MCP
  `website_status` tool no longer probe `/vizoalica/config.json` for a website that needs no token; they have no
  configuration endpoint to check.
- **The console started from a source checkout accepts backends at the current schema.** A leftover
  `apps/cli/package/dist` from an older build no longer sets the expected schema.

## [0.9.1] - 2026-10-10

### Added

- **Sign in to Cloudflare in your browser.** `vizoalica env add` and `vizoalica deploy` ask whether to
  sign in with the browser (Wrangler's own sign-in, the default) or paste an API token; there is no token to
  create for the first. `--cloudflare-login` chooses it without the question. For a token, the prompt links to
  Cloudflare's token form with the four permissions already filled in.
- **`vizoalica deploy --update --all`** updates every environment you administer on this computer, with the
  Cloudflare credential settled once, and stops at the first failure.
- A note before the first Cloudflare call that npm is downloading Wrangler.
- **Access keys page for each website.** A website's page has an **Access keys** card with a **Manage access keys**
  button, like Install. It opens a full page listing keys by name and role (admin, website owner, analyst), with
  Create, Rename, Rotate, and Delete. The built-in Admin key is listed and cannot be deleted there. Key values are
  never shown after creation. Backend: `PATCH /v1/admin/access-keys/:id` (rename) and
  `POST /v1/admin/access-keys/:id/rotate`; no schema change.
- **The website page's Details card shows the ingestion endpoint** (`<backend address>/v1/events:batch`) with a copy button.
- **The console footer shows the Vizoalica version** (`Vizoalica v0.9.0`), and the backend version when it differs (#42).

### Changed

- **Share setup is gone** from the website page; the Access keys page replaces it.
- **One vocabulary** in the console, CLI, README, and docs: project ID, website ID, website key, ingestion
  endpoint, backend address, token endpoint, admin key, access key.

### Fixed

- From a source checkout, `vizoalica deploy` and `env add` built nothing: they deployed whatever
  `pnpm package:build` last wrote, so `--update` after a `git pull` shipped the old Worker under the new
  version. They now build the Worker files and database changes from the checkout on every run.
- The npm README, npm description, and homepage no longer describe the removed "save two secrets" step.

## [0.9.0] - 2026-09-29

### Added

- **One script tag for static websites.** A website can turn off **Require a signed token** (new
  websites start that way). Its events are then accepted without a token, only from its allowed
  origins, and marked `origin-checked`; an invalid token is never downgraded. The Worker serves the
  SDK at `/vizoalica.js`, and the SDK takes its endpoint from the script's address, so the tag names
  only the website's public key. The console's Install page shows the tag and checks the home page
  for it (`tag-missing`). Existing websites keep requiring tokens.
- **A recorded demo** of Claude Code answering traffic questions through `vizoalica mcp`, on fictional
  data, on the homepage (`pnpm promo:mcp-demo:record`, `pnpm promo:mcp-demo`).

### Changed

- **Unique visitors are counted without browser storage.** The SDK no longer keeps an identifier in
  local storage. The Worker counts visitors with a keyed digest of a random per-day salt, the website,
  the IP address, and the user agent; the daily job deletes each finished day's salt. A person counts
  once per website per day. Visitor counts from before the update are not comparable day to day.
- **Database migration `0003_static_sites_daily_visitors.sql`** (additive): `sources.token_required`
  and `daily_visitor_salts`. Run `vizoalica deploy <name> --update`.
- The homepage and README lead with the AI assistant, add an "Is this for you?" box, and the
  architecture diagram shows AI assistants (through the local MCP server) as a client. Install and
  privacy docs are rewritten around the script tag, with plainer wording.
- **Nothing to copy at setup.** `vizoalica deploy` and `vizoalica env add` no longer show the token and
  digest secrets or wait for `saved`. The administrator secret is saved in `environments.json` as before;
  the token secret is needed only by signed-token websites and is fetched the first time with
  `vizoalica rotate <name> token`. `--secrets-file` still writes a backup of every generated secret, and a
  deploy without a terminal no longer requires it.
- **OneCLI is opt-in.** `vizoalica env add` no longer asks whether OneCLI holds a secret; it is used only
  with `--onecli`, `--secret-onecli`, or `--cloudflare-onecli`. The help lists these under "Advanced".
- **Plainer words.** "Website key" and "website ID" replace "public source key" and "source ID" in the
  console and docs (API names are unchanged). "Access keys" is now **Share access**, with a new
  [Share with someone](docs/operations/share.md) page. The header control is "Backend", and shows a
  role only for a shared key. Console success messages say what happened, without "audit recorded".
  The docs say "backend" for one backend, and move multiple backends, OneCLI, and the manual
  source-checkout guides under **Advanced**.

## [0.8.0] - 2026-09-28

### Added

- **Ask an AI assistant about your analytics: `vizoalica mcp`.** A local, read-only MCP server that works on
  every environment in `vizoalica env list` and starts every answer with the environment it came from. Tools:
  `list_environments`, `use_environment`, `get_environment_status`, `list_websites`, `get_website_status`,
  `get_traffic_overview`, `compare_periods`, `get_actions`, plus three prompts. Secrets stay in the `vizoalica`
  process. `vizoalica mcp install --client claude-code|claude-desktop|codex|cursor` adds it to a client.
- **A Vizoalica skill** for AI assistants (setup, health, operations, analytics), shipped in the package.
  `vizoalica skill install --client claude-code|codex` installs it; `vizoalica skill path` shows where it is.
  See [Use Vizoalica with AI](docs/operations/ai.md).
- **`vizoalica deploy <name> --update`** updates a backend created by `vizoalica deploy` to the installed
  version, from the package: it deploys the packaged Worker, applies pending migrations, keeps data and
  secrets, generates only a missing secret, and checks the environment still works. It uses the Cloudflare
  token saved with the environment and the account it was deployed in.
- **`pnpm vizoalica demo --env <name>`** adds sample data to an environment of this computer.
- `mcp` and `skill` also run from a source checkout (`pnpm vizoalica mcp install …`), and its help lists them.
- **The console asks for alpha feedback.** An **Alpha** badge sits beside the logo, and the footer has a
  **Send feedback** link that opens a new GitHub Discussion in Ideas with three short questions, the console's
  version and the screen you were on already filled in. It carries nothing else: no project, website,
  environment or analytics value.

### Removed

- **`pnpm vizoalica backend`** (checkout-only install or update). Use `vizoalica deploy <name> --apply` to
  create a backend and `vizoalica deploy <name> --update` to update one; `backend` now says so and exits 2.
- **`pnpm vizoalica deploy-pages`** and the Pages settings of `pnpm vizoalica setup` (unused). Deploy a website
  with `wrangler pages deploy`, as in [Activate a website](docs/operations/pages.md).
- **The Worker's `/mcp` endpoint** (admin secret only, two tools, never documented) and the page-view-count
  query only it used. `/mcp` now answers 404. Use `vizoalica mcp` instead. This is a backend (Worker) change with
  no D1 schema change.

## [0.7.5] - 2026-09-27

### Changed

- **Top pages name the website each page belongs to** when a project has more than one website and the console
  shows all websites ("/ · Blog"). The same path on two websites is now two rows, not one merged count. Page
  rankings gain an optional `website` field on each item; single-website scopes are unchanged. This is a
  backend change (Worker query) with no D1 schema change.
- **The docs site's analytics is on by default**; visitors can turn it off, and Global Privacy Control and Do Not
  Track are honored. This affects this repository's own docs site only.

## [0.7.4] - 2026-09-26

### Changed

- **Development dependencies are current**, including jsdom 30, eslint 10.11, wrangler 4.136 and the `actionlint`
  step in CI. The package's runtime code is unchanged.
- **The docs site's analytics needs five settings, not eight.** `prepare-analytics.mjs` now defaults
  `VIZOALICA_SDK_SRC` (`/vizoalica.js`), `VIZOALICA_TOKEN_URL` (`/vizoalica/ingest-token`) and `VIZOALICA_CONSENT`
  (`unknown`) like the deploy workflow does, and the docs workflow reads the identifying values from secrets.
  This affects this repository's own docs publish only.

### Fixed

- **The Geography table's location names read correctly to assistive technology** ("Germany DE") whichever DOM
  implementation renders them: the space now sits outside the code's span.

## [0.7.3] - 2026-09-25

### Changed

- **A website needs far fewer values to install.** The recommended snippet is now `src`, `data-endpoint` and
  `data-source`; the token path (`/vizoalica/ingest-token`), consent (`unknown`) and project (taken from the
  source key) are defaults, and the script location is site-relative so it is right on every hostname. Use
  `data-token-url="none"` for an unsigned demo. Older snippets keep working. The GitHub → Cloudflare Pages
  workflow takes one bundled `VIZOALICA_SITE` variable (plus the two Cloudflare values and two secrets: five
  values, down from twelve), defaults the site folder to the repository root, and still accepts the separate
  variables. The starter workflow now references `v0.7.3`; websites already deploying with an older reference keep working.
- **Adding a website asks for an address.** Paste it as you copied it (`Example.com/pricing` becomes
  `https://example.com`), see exactly what will be saved, allow the `www` counterpart with one tick, and
  leave the name empty to use the domain. The project is the one chosen at the top and is shown, not asked.
- **The install check names one thing to fix.** It looks at the SDK file, the token endpoint and the allowed
  origin on every allowed address, never follows a redirect (a redirect to an address you have not allowed is
  named), then at page views, and answers with a single next action; "I've deployed" starts it. It asks the token
  endpoint for a token and discards it unread; the page says so.
- **A snippet without `data-token-url` now asks the conventional token path** instead of sending unsigned; a
  missing endpoint still sends, unsigned. Use `data-token-url="none"` for an unsigned demo.
- **Access keys are usable.** Role and access are dropdowns that explain each choice; a website is picked by name
  from its project instead of typing an id; problems are named beside their field; the list shows what each key
  reaches and when it was issued, with revoked keys last. After issuing, the page says what to do with the key:
  nothing to deploy, and how the recipient adds a console environment in a private file, with OneCLI, or from a
  script, with the backend's address and the role filled in. The same guidance stays on the page under "How is a
  key used?".
- **The install check works against a real Worker.** The console asked the Worker for a website's bare record,
  which the Worker has never offered (only its snippet), so the reachability route and the install check answered
  "not found" on a deployed backend while the tests, which stubbed the Worker, passed. It now reads the snippet,
  and the test stub answers as the Worker does.
- **The project survives an environment switch** even when browser storage is blocked, and the menu supports
  type-ahead. Health messages say `vizoalica status`, not `pnpm vizoalica status`.
- **One place to choose the environment and project.** They sit together at the top of every page except
  Projects. The environment control no longer overlaps its own text, and shows the role and an unusable
  environment's reason separately. The project menu only switches; projects are created and deleted on the
  Projects page.
- **The footer is one line**: Vizoalica, vizoalica.dev, GitHub. The console version is on the Health page.
- **Health includes the backend.** The Backend page is now the first section of Health (its old address opens
  Health). Projects and Access keys leave the sidebar; Access keys is reached from a website's Share section
  and the environment menu, for administrators only.

## [0.7.2] - 2026-09-25

### Fixed

- **The release workflow's package check works with the latest npm.** The workflow installs the newest npm
  before packing, and npm 12 prints `npm pack --json` as an object keyed by the package name instead of an
  array, which the check could not read, so 0.7.1 could not be published either. The check now reads both
  shapes, and CI installs the latest npm before the package check, as the release workflow does, so this is
  caught on the pull request. 0.7.2 is 0.7.0 as it was meant to ship; nothing else changed.

## [0.7.1] - 2026-09-25

### Fixed

- **The npm package builds on a clean checkout.** The package bundle resolved `@vizoalica/ops-core` to its
  compiled output, which the release workflow never builds, so 0.7.0 could not be published to npm. It is now
  bundled from source like the other workspace packages, and CI builds the package before anything else so a
  repeat is caught on the pull request. 0.7.1 is 0.7.0 as it was meant to ship; nothing else changed.

## [0.7.0] - 2026-09-25

### Added

- **Install and run the console from npm, with no source checkout.** `npm install -g vizoalica` then
  `vizoalica console` starts a console that carries everything it needs, and shows the same three
  areas (analytics, websites and projects, backend versions) to an admin, a website owner, and an analyst.
- **Environments, managed outside the console.** `vizoalica env list | add | update | remove | check`
  manages the list of backends you work with (`dev`, `stage`, `prod`, or any names). They are kept in one
  editable file, `~/.config/vizoalica/environments.json` (mode `0600`), like Claude's own list of MCP
  servers. Each environment has its own Worker address (a `workers.dev` address or a **custom domain**),
  role (`admin`, `owner`, or `analyst`), and secret, written in the file or held by OneCLI as a local vault,
  plus an optional Cloudflare API token for admins. Every environment is verified against its Worker,
  including that the credential really has the chosen role, before it is saved and every time the console
  starts.
- **`vizoalica deploy <name>` creates a backend from the installed package.** With `--apply` it creates the
  D1 database, R2 bucket, and Worker (asking first, never touching what exists, resumable with `--resume`)
  and adds the environment; without it, it only shows what would be created. See
  `docs/operations/deploy.md`.
- **`vizoalica rotate <environment> <admin|token|digest|all>`** replaces a secret on an environment's Worker.
  It says what the change affects, asks to confirm, updates this computer's environment for `admin` (and
  checks it), and hands the other secrets over once. It needs only a Cloudflare token with Workers Scripts:
  Edit; the account is remembered, given with `--account`, or asked for.
- **`env add` explains every question and asks again after an answer it cannot use** (a taken or invalid
  name, an address with a path, an unknown role), offers to save an environment that does not verify yet,
  and stops cleanly on Ctrl-C. `--verbose` on any command prints each step, question, request, and Wrangler
  call, never a secret or an answer.
- **The deploy and rotate secrets cannot be scrolled past.** They are shown last, in a framed block that says
  what each is for, and the command waits until you type `saved`. A `--secrets-file` that could not be
  written is refused before anything changes.
- **The GitHub install steps say where to find each value** (`CF_ACCOUNT_ID`, `CF_PAGES_PROJECT`,
  `CF_API_TOKEN`, `VIZOALICA_TOKEN_SECRET`), in both the GitHub and the `gh` instructions.
- **A welcome page instead of a broken console.** With no usable environment (none yet, a broken file, a
  rejected or revoked secret, a wrong role, an unreachable Worker, an incompatible version, OneCLI
  unavailable) the console explains what is wrong with each environment and the `vizoalica env` command that
  fixes it. With at least one usable environment it opens on the one you used last, and a picker in the top
  bar switches between them. The console has no environment forms of its own.
- **Multiple backend environments.** Each environment is an independent backend with its own Worker, D1
  database, R2 bucket, secrets, access keys, projects, and websites; resource names are
  `<environment>-something`, so environments can share one Cloudflare account.

### Changed

- OneCLI now says **workspace** where Vizoalica used to say project (OneCLI's installed `run` command still
  calls the flag `--project`; Vizoalica maps it in one place).
- The console is never started under OneCLI any more. An environment whose secret OneCLI holds is reached
  through a small helper started under `onecli run` for that environment, so switching environments needs no
  restart.
- The console's backend page is read-only: the three versions and the backend's health.

### Removed

- The console's first-run questions, connect and disconnect forms, and environment creation, deletion, and
  Cloudflare-credential forms.
- Deploying, updating, rotating secrets (now `vizoalica rotate`), and purging deleted data from the console, and the Worker bundle and
  in-console screens. Backend creation moved to `vizoalica deploy`; updating an existing backend stays
  `pnpm vizoalica backend` from a source checkout.
- Whole-process OneCLI wrapping, the `vizoalica serve` command, the `onecli-managed` placeholder in the
  console's own files, and the per-environment file layout (`environments/<name>.json`,
  `active-environment.json`) of the in-development build. Nothing had shipped in that layout, so there is no
  migration: add your environments with `vizoalica env add`.

## [0.6.2] - 2026-09-21

### Changed

- Dependency updates: TypeScript 6, ESLint 10, Vite 8, a group of minor and patch updates (React 19.3,
  Wrangler 4.134, and others), and a newer actionlint action. TypeScript 6 needed two small settings
  (`types: ["node"]` in the shared tsconfig, and `--ignoreConfig --types node` for the examples check).
  `@types/node` stays on 22, the oldest supported Node, and Dependabot is told not to propose newer
  major versions.

### Fixed

- Starting the console (or running `pnpm vizoalica verify` or `purge`) through OneCLI no longer prints
  `UNDICI-EHPA: EnvHttpProxyAgent is experimental` on every start. OneCLI injects proxy settings, which
  makes Node's built-in fetch switch on that agent and warn; exactly that one warning is now silenced in
  the processes launched through OneCLI, and your own `NODE_OPTIONS` is kept.

## [0.6.1] - 2026-09-21

### Fixed

- **Actions are attributed to the page they were clicked on.** In 0.6.0, on a site whose router handles
  link clicks itself (VitePress and many single-page frameworks do), the router had already navigated
  when the SDK read the address, so a click on a link was recorded on the page it opened. The SDK now
  reads the page when the press begins (pointer down, or a key press), before any router acts. Update a
  website's SDK file to get the fix; no backend change is needed. Page views were not affected.

## [0.6.0] - 2026-09-21

This release also contains everything in 0.5.3 below, which was never published on its own.

### Added

- **Actions.** A new Analytics view, Actions, shows what visitors click, page by page: each row is a
  page and an action (a button or link) with its count, distinct visitors, and how often it is used
  per view of that page. Choose a page or an action to narrow the report; the selection is kept in
  the address. The SDK records an action for a click or Enter or Space on a button, link, or control
  that behaves like one. It is always on for a website that runs the new SDK file, and it begins only
  when that file is deployed. It records a short redacted name (at most 80 characters), the page, the
  kind, and for links the destination's origin and path, and never anything typed, a field value, a
  link query, a click position, or a cookie. Developers exclude a control or area with
  `data-vizoalica-ignore` and name a control with `data-vizoalica-action`. New event type
  `com.vizoalica.action.v1`, two new tables, and `GET /v1/admin/projects/:id/analytics/actions`. See
  the [action collection review](docs/privacy/action-collection-review.md).
- **Identifiers in paths are grouped.** `/orders/8841` and `/orders/8842` are one page,
  `/orders/:id`. Numbers, UUIDs, long hexadecimal values, ULIDs, random tokens, and email-shaped
  segments become `:id` in the browser and again at the backend, so the identifier is never stored.
  Readable slugs, versions, and dates are kept. See
  [How pages are grouped](docs/operations/browser-sdk.md#how-pages-are-grouped).
- **In-page navigation.** The SDK reports a page view when a visitor moves to a different page by
  `pushState`, `replaceState`, back or forward, or a fragment change.
- **Get involved.** A community page on vizoalica.dev, a "Get involved" section in the README, and a
  rewritten contributing guide invite ideas, questions, bug reports, and contributions, with GitHub
  Discussions and Issues as the place for them. Issue forms for bugs, feature requests, and
  documentation problems, a code of conduct, and a support guide.
- **A copy of the documentation site on GitHub Pages** (`https://ehud-am.github.io/vizoalica/`),
  built from the same files, with every page naming vizoalica.dev as its canonical address. It has
  its own workflow, with no secrets, and is off until the maintainer turns it on
  ([Publishing this site](docs/operations/docs-site.md#a-copy-on-github-pages)).

### Changed

- **Every page is reported, not just "/".** A page's path now includes the route after `#` for
  fragment-routed sites (`/#/pricing`), which used to be dropped so that all screens appeared as
  `/`. Anchors and sign-in data in a fragment are still never recorded. Pages recorded before this
  release keep the paths they were recorded with.
- The SDK sends actions in their own requests, and drops a batch the backend rejects as invalid or
  too large (HTTP 400 or 413) instead of retrying it forever, which could stall later events.
- `client.stop()` ends the SDK's observation of navigation and clicks.
- The generated website-workflow reference points at `v0.6.0`.

### Upgrade notes

- **The D1 schema changed** (two tables for actions in `0001_initial.sql`), so this is a
  fresh-install release: install it on a new, empty database. `pnpm vizoalica backend --update`
  cannot add the tables to a running installation.
- **Backend first, then websites.** An older SDK file keeps working with the new backend. A newer SDK
  file with an older backend loses no page views, because action requests are separate and a
  rejected request is dropped.
- **Actions and route-level pages start when a website's SDK file is updated** (rebuild with
  `pnpm browser-sdk:build` and copy `vizoalica.js`). Update your privacy notice if it lists what
  your analytics record.

## [0.5.3] - 2026-09-19

Not published on its own: included in [0.6.0](#060---2026-09-21).

### Added

- **Geography.** A new Analytics view shows visitor countries by full name on a world map, a
  sortable table of every country, and totals by continent. Tor traffic and unknown locations are
  labelled ("Tor network", "Unknown location") instead of showing `T1` or `XX`. Only country and
  continent are shown; the [audience attributes review](docs/privacy/audience-attributes-review.md)
  records why nothing finer is collected. The map is bundled with the console and makes no network
  requests.
- **Overview with comparison.** Page views and unique users now show the change against the
  previous period of equal length, with a small trend.
- Sources, Pages, Technology, and Traffic quality are separate Analytics views. Long lists have a
  "Show all" control, and distributions use bars with a table view instead of pie charts.
- A Manage > Health screen showing every website's status and reachability, with the next step;
  each website's name links to its own page.
- **A page for each website.** It shows the website's origins, identifiers with copy controls, live
  status, and the actions Edit, Install, and View analytics, with enable, disable, and delete
  apart from the routine ones.
- **The documentation is now a website.** `docs/` builds into a static site for vizoalica.dev with a
  home page, a quick start, a product tour, search, and every existing guide in grouped navigation.
  It loads nothing from another origin, has no tracking, is checked for accessibility (light and
  dark) and for its security headers, and has a sitemap, `robots.txt`, and an `llms.txt`. Preview it
  with `pnpm docs:dev`; build it with `pnpm docs:build`.
- **A pipeline to Cloudflare Pages.** `.github/workflows/docs-site.yml` builds and checks the site on
  every change to `docs/`, and publishes it from the main branch once the maintainer has done the
  one-time setup in [Publishing this site](docs/operations/docs-site.md). Until then it only builds
  and checks. Nothing is deployed or created in Cloudflare by the repository itself.
- Six product snapshots in `docs/assets/promo-src/` and a 13-second intro video (typed key messages
  over the console, with the official logo), all generated from fictional demo data by
  `pnpm promo:snapshots` and `pnpm promo:video`.

- Repository hygiene for going public: a `.gitleaks.toml` for secret scanning, Dependabot for npm
  and GitHub Actions, a pull-request template, and an issue-template chooser that sends
  vulnerability reports to private advisories.

### Changed

- **The console is reorganized into Analytics (viewing) and Manage (setup) areas.** Nothing under
  Analytics can create, change, disable, or delete anything, which prepares the ground for
  role-based access. The project and website are chosen once, in the shell, and are remembered
  across screens and reloads.
- Deleting or disabling a project or website now happens in a "danger zone" with an in-console
  confirmation that names the target (a project also asks you to type its name), replacing the
  browser's native dialog.
- **Websites are now a list, a page per website, and separate add and edit pages.** The Websites
  screen no longer mixes a list, two forms, and a detail pane. It lists websites as cards, each one
  a link to that website's page. **Edit** and **Add website** are pages of their own with a back
  link, field-level validation, Save available only when something changed, and a prompt before
  leaving with unsaved changes. Adding a website now ends on its Install page.
- **The Install page is rebuilt.** Instead of a "Static snippet / Dynamic configuration" radio
  group and one long block of code, it asks how the website is deployed (GitHub → Cloudflare Pages,
  recommended, or Paste a snippet), then shows numbered steps with one action and at most one code
  block each. The two ways of adding settings are a toggle inside one step, variables and secrets
  are named in a small list, the token endpoint requirement is stated, and the generic loader for
  other hosts is in a disclosure. Each code block has its own copy control that confirms in place.
  The step list ends with **Check now**, which reads the last 24 hours of page views and, on the
  GitHub path, whether the configuration file is reachable. The chosen path is remembered per
  website in the browser.
- **Installation is no longer a separate item in the Manage navigation** (it asked which website
  you meant). Manage is Projects, Websites, and Health; installing is done from a website. An old
  `#/manage/installation` link opens Overview.
- Filled buttons use a darker blue so their white text meets the 4.5:1 contrast requirement.
- The Worker's overview response now returns up to 300 countries and up to 100 pages, sources, and
  user agents (was 10). **Redeploy the Worker to get the complete lists**; an older Worker still
  works and the console shows its top ten.
- The console's header no longer has the "Local workspace" indicator. What it explained (the console
  and its credential-holding service run on your computer; your data may be remote) is in the
  operator guides.
- The time range picker's options are ordinary radio buttons with the label after them on one line
  (the scope bar's label style had been stacking them).
- On wide screens the Technology view shows two bar lists to a row so their values no longer wrap,
  and website cards show each website's full origin, with its status beside the name.
- The README screenshot is regenerated for the current console.
- The analytics overview reads its fifteen queries in one D1 round trip instead of fifteen.
- The console asks for the previous period (for the change indicators) only on the Overview, not on
  every Analytics view.
- Removed code nothing used: the pre-0.5.3 summary card and its client call, unused icons and
  exports, and dependencies no package imported (`ajv` from the console service,
  `@vizoalica/privacy` from the Worker, the MCP SDK, and the Workers test pool).

### Security

- The Worker now refuses to start when the token, admin, or digest secret is shorter than 32
  characters or contains characters other than printable ASCII (`weak_secret:<NAME>`). Secrets made
  by `pnpm vizoalica` were already 256-bit; this stops a hand-typed weak one.
- Ingest tokens must declare `alg: HS256` in their header; anything else is `malformed_token`.
- Repeated denied admin and MCP requests write at most one audit row per minute per Worker
  instance, so a flood of bad credentials cannot fill the audit log. Denials are still refused.
- CORS preflight responses carry `Access-Control-Max-Age: 86400`, so browsers stop repeating them.
- The local console service prunes expired sessions and keeps at most 32; the session lifetime
  (`VIZOALICA_SESSION_TTL_MS`, default 30 minutes) is validated and rejected outside 1 minute to 24
  hours.
- The reusable deploy workflow passes every input and repository variable through environment
  variables instead of pasting them into shell scripts, validates them (no whitespace, quotes,
  backslashes, `$`, backticks, or `..` paths), and pins Wrangler to an exact version.

### Removed

- The Overview "principles" panel and the sidebar privacy note. Their text moved into the help
  popover under "Local workspace".
- The separate Installation destination and its Static/Dynamic radio chooser (replaced by the
  website's Install page).

## [0.5.2] - 2026-09-18

### Added

- **Guided setup.** `pnpm vizoalica install` takes an empty Cloudflare account to a connected console
  with sample data: it creates the D1 database and R2 bucket, writes the production Wrangler config
  from the example, deploys, generates the three secrets, shows them once (then clears the screen),
  saves the administrator secret for this computer, and sends signed sample events through the real
  ingestion path. `backend` installs or updates (it detects which and asks), `connect` sets up another
  operator computer, `demo` adds or removes the sample, and `rotate` replaces one or all secrets after
  explaining what each rotation breaks. Secrets travel to Wrangler over stdin only and are never
  arguments; a first install never adopts an existing database and, on failure, offers to remove only
  the empty resources it created.
- `pnpm vizoalica console` starts the private API and the web console together in either credential
  mode (a local secret file, or OneCLI). `run` remains as an alias.
- A reusable GitHub Actions workflow that deploys a customer website and the Vizoalica
  configuration and token Functions to Cloudflare Pages on push, with every per-deployment value
  supplied from repository variables and secrets and none committed to the website's source.
  Missing or malformed values fail the run before anything is deployed.
- The console's website integration panel now leads with the required variables and secrets and a
  starter workflow, and shows whether the website's configuration endpoint is reachable.
- Project deletion from the console and API. Like website deletion it is permanent (see Changed).
- `pnpm vizoalica purge-deleted` (a dry run, or `--apply`) and the daily Cron run permanently remove every
  trace of deleted websites and projects: raw event batches in R2 and all their D1 rows, including
  audit entries, quota policies, and the website and project rows. Backed by
  `POST /v1/admin/purge-deleted`, which requires an explicit `dryRun`.
- An optional Workers Rate Limiting binding that throttles ingest per client address. It ships commented out in `wrangler.example.toml`.

### Changed

- **Breaking: the command line is now `vizoalica`.** `pnpm ops <command>` (introduced in 0.5.0) is
  `pnpm vizoalica <command>`; `pnpm ops run` is `pnpm vizoalica console` (`run` still works). There is no
  `pnpm ops` alias. The package declares a `vizoalica` bin, so `pnpm link --global` makes
  `vizoalica <command>` work from any directory; it always operates on the checkout it was linked
  from. An existing OneCLI settings file (`~/.config/vizoalica/ops.json`) keeps its name and keeps
  working. The OneCLI guide moved to `docs/operations/onecli.md`.
- **Breaking: deleting a website or project is now permanent.** In 0.5.1 a delete was soft and kept
  aggregate history and audit evidence. Now new events are rejected at once and the next daily run
  removes all of its data. The console's wording says so, and its button reads "Delete" rather than
  "Soft delete".
- The README opens with a logo, badges, a one-command path, and a screenshot, then explains the
  three parts in deployment order (backend, console, website); it renders in GitHub and gitlocal.
  The operations guides were reorganised to remove contradictions: one console start command for both
  modes, a documented procedure for updating a running backend (the install commands refuse a
  non-empty database), consistent placeholders, and a website guide that puts shared steps before its
  GitHub Actions and manual paths. `scripts/capture-console-screenshot.ts` regenerates the screenshots
  (with `--live`, from a real console against a real backend that has the sample data).
- Ingest requests without a valid signed token are rejected with 401 before any database read.
  An unknown source key without a token now reports 401 instead of 403.

### Fixed

- `pnpm build` failed on a fresh clone (`TS6305` in `local-ops-api`): the per-package `tsc -p` build
  does not build referenced projects, and the failure was hidden wherever an earlier `tsc -b` had
  left `dist` behind, including CI, which type-checked before it built. The root build now runs
  `tsc -b` first, and CI builds on a clean tree.
- Soft-deleted websites and projects no longer accept events. Authorization now allows only
  `active` sources and projects.
- The daily retention job could not keep up with steady traffic (1,000 rows per table per day) and
  never pruned `ingestion_decisions` or `quota_windows`, so D1 grew without bound. It now repeats
  until each table is drained, up to a per-run cap, and prunes both tables.
- `pnpm vizoalica console` says so when the console ports are already in use, instead of failing with a raw
  `EADDRINUSE` trace. `demo --remove` no longer needs an interactive terminal (it asks nothing).
- The config-overwrite guard no longer depends on hard-link support, so it works on network and
  FAT-family filesystems.
- The token issuer accepts multiple site origins.

### Security

- Findings, resolutions, and accepted risks are recorded in
  `specs/011-quality-simplicity-release/security-findings.md`. No critical or high finding is open
  without a written rationale.
- **Accepted risk:** `VIZOALICA_TOKEN_SECRET` is one backend-wide secret shared by every website, so
  a leak from one website allows forging tokens for any project on that backend. Treat it like the
  administrator secret and rotate it everywhere on suspicion of exposure (`pnpm vizoalica rotate token`).
  Per-website signing secrets are deferred to a future release.
- The console's reachability check caps the response it reads at 16 KiB.

### Validation

- Formatting of source and docs, lint, type checking, a production build from a clean tree, the
  deploy-workflow generation check, the standalone SDK build, and 589 unit and integration tests
  pass. Repository coverage is 94.60% for lines and 90.70% for branches. All 11 Chromium responsive
  and accessibility scenarios pass. A production dependency audit reports no known vulnerabilities.
- Two from-scratch `pnpm vizoalica install` runs on a real Cloudflare account (signed in) took 113 s and
  102 s, each ending with sample events read back from analytics (96 page views, 29 visitors); update,
  connect-again, admin-secret rotation, the refuse-to-adopt guard, and sample removal were also run
  there, and the scratch resources were deleted afterwards. A real end-to-end deployment through the
  new workflow completed in 21-32 seconds of Actions runtime and recorded a page view in the backend.
- Not verified: Windows (not supported: the console's file-permission checks and the deploy scripts
  assume macOS or Linux), and the interactive Cloudflare sign-in and R2-activation error paths
  (covered by tests with doubles only).

### Upgrade

- **Existing 0.5.1 databases need one manual statement.** The baseline schema gained a
  `projects.status` column for project deletion. This release still supports fresh deployments
  only and adds no migration file. To keep an existing 0.5.1 database, run this once before
  deploying the 0.5.2 Worker:
  `ALTER TABLE projects ADD COLUMN status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deleted'));`
  Then deploy with `pnpm vizoalica backend --update` (or Wrangler directly); `pnpm deploy:check` and
  `pnpm deploy:apply` still refuse a non-empty database. Otherwise deploy to a new, empty D1
  database as usual.
- **Anything already soft-deleted is removed at the first daily run after you deploy.** If you want
  to keep that history, export it first.
- Replace `pnpm ops …` with `pnpm vizoalica …` in your notes and scripts.
- Existing static snippets remain compatible. The rate limiter is opt-in.
- Publishing the source release does not deploy or alter Cloudflare resources.

## [0.5.1] - 2026-09-13

### Added

- Projects are now a primary console destination with explicit project selection and direct
  Overview and Websites actions.
- Website creation starts with a required, empty Project selector and safely retains draft values
  when project access changes or creation fails.
- Installation guidance now offers two choices: the compatible static snippet and a generic
  dynamic loader backed by a versioned six-field public configuration document.
- A Cloudflare Pages configuration Function, generic loader asset, provider-neutral hosting
  contract, ordered deployment guidance, and dynamic website verification mode.
- An accessible Local workspace explanation and a centered footer with the Vizoalica website,
  GitHub repository, current year, and release version.

### Security

- Dynamic configuration validates HTTP(S) locations, same-origin token routing, version, project,
  source, and consent before loading the SDK, and fails closed without disrupting the host page.
- Public browser configuration is separated from token-signing and deployment secrets throughout
  the API, console, generated commands, examples, tests, and documentation.
- Website creation remains authenticated, explicitly project-scoped, and atomic when the selected
  project is invalid or no longer available.
- Production dependencies report no known high-severity vulnerabilities. Automated accessibility
  checks report no serious or critical findings on the primary console destinations.

### Validation

- Formatting, lint, type checking, production builds, browser bundle generation, 445 unit and
  integration tests, and 11 Chromium scenarios pass.
- Repository coverage is 95.83% for lines and 90.07% for branches. The Cloudflare Pages Functions
  compile successfully and the local dynamic configuration endpoint returns the expected secure
  response headers and public contract.

### Upgrade

- No database migration or breaking ingestion contract is introduced. Existing static snippets
  remain compatible; operators may continue using them or adopt dynamic configuration per site.
- This release remains fresh-deployment-only and does not deploy or alter Cloudflare resources when
  the source release, tag, or GitHub Release is published.

## [0.5.0] - 2026-09-11

### Added

- A production-ready V-and-rising-analytics brand system with a compact mark, favicon,
  monochrome asset, and dedicated light- and dark-mode lockups.
- A responsive browser-validation suite covering 320, 768, 1024, and 1440-pixel layouts,
  touch-sized controls, resize-state preservation, contained overflow, both themes, and automated
  accessibility checks.
- A guided `pnpm ops` workflow for non-secret setup, diagnostics, one-terminal local console
  startup, and confirmation-gated Direct Upload Pages deployment.

### Changed

- Redesigned the local console as a compact developer tool with graphite neutral surfaces,
  system sans and monospace typography, tabular data, restrained cyan/blue/violet accents,
  consistent SVG iconography, flatter panels, and clearer analytics hierarchy.
- Overview, Websites, filters, charts, tables, code snippets, forms, notices, and access states now
  adapt across compact, medium, standard, and wide viewports without changing application state.
- Consolidated setup and deployment documentation around three explicit credential lanes:
  Worker/D1/R2 infrastructure, native Wrangler Pages uploads, and OneCLI-held local-console access.

### Security

- Guided setup rejects secret-bearing options, writes private non-secret configuration and a
  literal OneCLI placeholder, rejects Docker-only gateway hostnames, and protects existing client
  credential files from accidental replacement.
- Pages uploads show the resolved site, Functions directory, project, branch, and native-Wrangler
  authentication path before requiring the exact project name as confirmation.
- The complete publishable tree and all reachable Git history were scanned with Gitleaks 8.30.1;
  no credentials or private deployment configuration were found. Production dependencies report
  no known vulnerabilities.

### Upgrade

- No new D1 migration or analytics API change. Existing installations remain on migrations through
  `0005_dashboard_visual_refresh.sql`.
- Run `pnpm install --frozen-lockfile`, then `pnpm ops setup`, `pnpm ops doctor`, and
  `pnpm ops run` to adopt the guided OneCLI console workflow.
- Rebuild and redeploy the admin console to receive the new visual system. Rebuild/copy
  `vizoalica.js` only when updating the browser SDK asset distributed with the release.

## [0.4.0] - 2026-09-09

### Added

- A full analytics dashboard on the Overview page: one coherent, privacy-safe result per scope
  (all of a project's websites, deduplicated, or one website) and time range, with page-view/
  unique-user totals, an hourly/daily trend chart with an exact-value table alongside it, top-ten
  rankings with an explicit "Other" remainder for pages/countries/user agents/referrers, and
  operating-system/browser/device/human-or-bot distributions.
- A time-range selector: five rolling presets (last 6/12/24 hours, last 7/30 days) plus a custom,
  minute-aligned range up to 30 days, applied through one accessible popover with inline
  validation and no request issued for an invalid or unapplied draft.
- Light/dark theme, following the operating system by default; an explicit choice from the new
  theme toggle persists to a local, permission-locked preferences file and takes priority on every
  later launch.
- An original Vizoalica brand identity (a magnifying-glass mark, in icon/lockup/monochrome/favicon
  variants) replacing the placeholder letter mark, and a footer showing the current year, product
  name, and release version on every console page.

### Changed

- Classification of country, browser, operating system, device, and bot/human traffic now happens
  once at ingest, from trusted Worker-provided signals only, and is stored as bounded taxonomy
  values - never the raw User-Agent, IP, or other request metadata that produced them.
- The browser SDK's default anonymous ID now persists in consent-eligible first-party storage,
  namespaced per website, instead of being regenerated every session; an explicitly configured ID
  still always takes precedence, and storage failures fall back to a safe ephemeral ID.

### Database

- Migration `0005_dashboard_visual_refresh.sql`: adds minute-granularity totals, eight independent
  classification dimensions, visitor-presence tracking, an event-digest idempotency ledger, and a
  per-source completeness watermark, plus their supporting indexes. Purely additive - no existing
  table is modified or dropped. See
  [the deployment guide](docs/operations/cloudflare.md#6-apply-and-deploy) for the
  secret it introduces, the daily cleanup it enables, and rollback limits.

### Security

- Every classification value is drawn from a fixed, non-reversible taxonomy before it ever reaches
  storage; end-to-end tests prove a spoofed `CF-IPCountry`, a raw or oversized User-Agent, and
  forwarded-IP-style headers never reach D1, R2, logs, or the response body.
- Visitor presence uses a keyed HMAC digest with separate project-wide and per-source-domains, so a
  reviewed project-wide pseudonym and a source-local pseudonym for the same visitor are
  unrelatable. The new local theme-preference store enforces the same allowlisted-schema,
  `0600`-permission, symlink-refusing pattern as the existing credential file, and structurally
  cannot carry a credential.

### Upgrade

- Apply every migration through `0005_dashboard_visual_refresh.sql`; it is additive only. The
  existing per-source `24h`/`7d`/`30d` analytics endpoint is retained unchanged as a one-release
  compatibility adapter.
- A time range that starts before your deployment's migration-`0005` watermark is reported as
  explicitly incomplete rather than silently partial; this is expected immediately after upgrading
  and resolves on its own as new data accumulates.
- No operator action is needed for the new analytics digest secret or the daily cleanup Cron
  Trigger - both are provisioned automatically by the existing `deploy:configure`/`deploy:apply`
  flow.

## [0.3.1] - 2026-09-09

### Fixed

- Reworked first-run Cloudflare installation into ordered steps with success checks, exact token
  permission labels, both Worker secrets before preflight, live resource comparison, all four
  migrations, and current-schema SQL.
- Added a complete Pages website recipe and copyable token Function, standalone browser SDK build,
  consent-before-load demo, and content-aware website verification.
- Local console snippets now include the configured Worker endpoint, hosted SDK origin, project,
  public source key, token URL and consent state, with source ID visible for token issuer setup.
- Local API accepts normal same-origin browser GETs via Referer when Origin is absent while
  rejecting foreign, missing and malformed provenance.
- OneCLI-wrapped Wrangler receives a non-secret initialization placeholder after ambient credential
  removal; provider operations now allow 60-second reads, 120-second dry runs and 300-second
  migrations/deployments.
- Documented exact generic vault fields, supported local gateway override, Pages deployment modes,
  the external upload-JWT collision, inexpensive operation and all 18 first-run findings.

### Security

- Patched vulnerable development dependency resolutions for sharp and js-yaml while retaining the
  tested Wrangler version.

### Upgrade

- No new database migration. Apply every existing migration through `0004_local_operations.sql`.
- Restart the local API and console, rebuild/copy the SDK for your website, and redeploy its Function
  if adopting the example. Preserve operator-owned configuration and secrets.
- OneCLI Pages JWT rewriting remains an external limitation; use the explicitly documented native
  Pages route or obtain a verified gateway fix. No automatic credential fallback is introduced.

## [0.3.0] - 2026-09-07

### Added

- Native OneCLI credential-provider integration for Cloudflare deployments, with explicit
  OneCLI project, agent, connection, account, and environment selection.
- A typed deployment CLI covering configuration, offline planning, non-mutating preflight,
  explicitly approved apply, bounded health verification, and local status reporting.
- Short-lived preflight receipts, canonical plan and configuration digests, private deployment
  artifacts, and allowlisted 90-day deployment audit evidence.
- A versioned Vizoalica Cloudflare deployment skill that preserves the human approval boundary.
- Separate client-machine setup paths for local analytics and administration with OneCLI gateway
  injection or a direct operator-owned credential file.

### Changed

- Existing `deploy:check`, `deploy:apply`, and `deploy:verify` entry points now route explicit
  deployment profiles through the typed CLI while retaining the no-profile Cloudflare-native path.
- Expanded automated coverage to 165 tests with 96.48% line and 90.24% branch coverage.
- Clarified that Cloudflare infrastructure deployment, website JavaScript integration, and local
  analytics/admin client authentication are independent operational concerns.

### Security

- OneCLI deployments strip ambient Cloudflare authentication, never fall back to another provider,
  validate connection grants and account identity before mutation, and redact bounded upstream
  output.
- Apply requires the exact reviewed plan ID and a current receipt bound to the actor, provider,
  connection, account, profile, and Wrangler configuration.
- OneCLI-backed client machines can retain only a `onecli-managed` placeholder locally while the
  gateway injects the Worker administrator credential at request time.

### Migration

- No D1 schema or browser snippet migration is required. Existing Cloudflare-native deployments
  remain supported. OneCLI adoption is opt-in through a new non-secret deployment profile or the
  documented local-client setup path.

## [0.2.0] - 2026-09-06

### Added

- On-demand React analytics console with 24-hour, 7-day, and 30-day page-view and unique-user
  summaries.
- Loopback-only operations API for secure project and website management without exposing remote
  administrator credentials to the browser.
- Hourly D1 page-view and privacy-safe visitor-presence aggregates, website lifecycle operations,
  integration snippets, operational status, and audit evidence.
- Local operations, backup, recovery, export, migration, cost, accessibility, and teardown
  documentation.

### Changed

- Expanded automated coverage to 111 tests and enforced repository-wide minimums of 90% for line
  and branch coverage.
- Updated the test toolchain to patched releases and added browser interaction coverage.

### Security

- Restricted the local operations service to exact loopback host and origin checks with expiring,
  HttpOnly, SameSite sessions.
- Kept visitor identifiers out of analytics responses by storing only keyed presence digests and
  returning bounded aggregate fields.

## [0.1.2] - 2026-09-03

### Added

- Protected non-UI administration for creating, listing, and disabling isolated analytics sources.
- Read-only MCP tools for listing configured sources and querying bounded page-view aggregates.
- Source-level conservative quota defaults, privacy-safe administrative audit records, and the
  required administrator-secret deployment checks.

### Security

- Administrative and MCP access require a separate Worker-managed administrator credential.
- MCP access is read-only, has no browser CORS, accepts no arbitrary queries, and limits aggregate
  page-view queries to a single source and 31 calendar days.

## [0.1.0] - 2026-08-31

### Added

- Self-hosted Cloudflare ingestion Worker with D1 configuration and rollups, R2 raw-event storage,
  signed ingestion tokens, quotas, and privacy filtering.
- Browser SDK for asynchronous page-view and custom-event collection.
- Shared CloudEvents and JSON Schema contracts, plus privacy utilities.
- Explicit operator-owned deployment commands: `deploy:check`, `deploy:apply`, and
  `deploy:verify`. Releases never deploy to Cloudflare automatically.

### Security

- Production ingestion requires short-lived server-issued tokens; demo mode is disabled by default.
- URL/query redaction, sensitive-data filtering, and bounded event/property limits are enforced
  before storage.
