# Vizoalica data model

## Structure

- **Environment**: one backend (Worker, D1 database, R2 bucket) plus the role and credential this computer
  uses for it. Defined in `~/.config/vizoalica/environments.json`, managed with `vizoalica env`.
  Environments never share data.
- **Project**: a group of websites in one environment.
- **Website** (called a _source_ in the API): one site, with its allowed origins (exact addresses such as
  `https://example.com`) and a status (`active` or `disabled`).
- **Roles**: `admin` sees everything. An `owner` or `analyst` access key may be limited to one project or
  one website; anything outside that scope answers "not found".

## What is collected

- **Page views**: each page, and each screen of a single-page app. The page key is the path with
  identifiers grouped: `/orders/8841` becomes `/orders/:id`. No query strings or fragments.
- **Actions**: clicks (or Enter/Space) on buttons and links: page, name, kind (`button`, `link`,
  `other`), and for links the destination's origin and path. Names are cleaned: emails become `[email]`,
  long digit runs `[number]`, tokens `[token]`, at most 80 characters. Controls can be named with
  `data-vizoalica-action` and excluded with `data-vizoalica-ignore`.
- **Custom events**: sent by the site's code with `track(name, { properties })`: a lowercase name with
  underscores, the page key, and filtered properties.
- **Campaign labels**: the `utm_source`, `utm_medium` and `utm_campaign` of the landing address, on the first
  page view of a page load only: lowercased, emails/long digit runs/tokens replaced, letters, digits, space and
  `_ - . + : /` only, 64 characters. `utm_term`, `utm_content` and click ids are never stored.
- **Rage clicks**: an extra action event with `rage: true` when a control gets 3 or more mouse or touch clicks
  within a second (at most one per control per 5 seconds). Stored as a count per minute, page and control, with
  no visitor digest, no position and no element id.
- **Context per event**: country and continent, browser, operating system, device type (desktop, mobile,
  tablet), bot vs human, referrer (minimised), consent state.
- **State or province** (off unless the owner switches it on): page views per day, country and subdivision,
  with no visitor identifier and no minimum count. The 10 leading places per country are listed.
- **Unique visitors**: counted by the backend from a daily-rotating digest (daily salt, IP address, user agent; the salt is deleted after the day). Nothing is stored in the browser. A person counts once per website per day, so a multi-day range sums daily visitors. There are no visitor identifiers to list.

## What is never collected

Form values, typed text, passwords, payment data, page text, DOM snapshots, click positions, heatmaps,
session replay, cookies, auth headers, raw URL query values, per-visitor histories.

## Reading results

- `totals.pageViews`, `totals.uniqueUsers` (unique visitors).
- `trend`: hourly for ranges of 24 hours or less, else daily. All times UTC.
- `rankings.pagePaths | referrers | countries | userAgents`: top items with `count`; `otherCount` is the
  rest. Across a project, page items carry `website`.
- `distributions.browsers | operatingSystems | devices | traffic`: shares of the total.
- `availability.state`: `complete`, `processing` or `incomplete` (recent data may still grow),
  `unavailable`.
- Actions report: `rows` (page, action, kind, count, visitors, pageViews of that page), `actions`
  (totals per action across pages), `other` (what is beyond the rows).
- Custom events report: `events` (count, visitors, pages per event), `trend`, `pages` (top pages of the
  selection), `withoutPage`, and, only when one event is named, `properties` (the most common text and
  true/false values, redacted, 64 characters; numbers are not grouped). Only events received after the
  backend got the custom events update are counted; earlier ranges report `incomplete`.
- Campaigns report: `totals` (campaign `pageViews`, `uniqueUsers`, and `allPageViews` of the range, so a share can
  be shown), `trend`, three rankings (`sources`, `mediums`, `campaigns`: label, count, visitors; an empty label
  means not set), `rows` (source/medium/campaign combinations), `other`. Only page views received after the
  backend got the campaigns update are counted; earlier ranges report `incomplete`.
- Rage clicks report: `totals` (`bursts` and all `clicks` of the range and selection), `trend`, `rows` (page,
  action, kind, destination, bursts as `count`, and `clicks` on the same control; at most 50), `other`. Only
  bursts received after the backend got the rage click update are counted; earlier ranges report `incomplete`.
- Goals report (one website): `totals` (`pageViews`, `visitors`), `goals` (name, kind `page`/`action`/`event`,
  target, `conversions`, `visitors` or null for a page goal, `rate`, `rateBasis`, `trend`). Conversions come from
  the existing counts, so a new goal also covers earlier days within retention.
- Website status also reports `pixelPaths` (`count`, `max`, `capReached`) when the pixel is on: views of new
  paths past the cap are ignored. Page grouping rules (per website) rename page keys as events arrive.
- Website status also reports `excludedAddressCount` and `excludedHits30d`: events dropped for addresses the
  website excludes (never the addresses); browser opt-outs send nothing and are not counted.
- A range is at most 30 days. Data older than the project's retention period is not available.
