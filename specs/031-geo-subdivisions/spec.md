# Feature Specification: Visitors by state or province

**Feature Branch**: `031-geo-subdivisions`

**Created**: 2026-12-29

**Status**: Implemented (v0.22.0); the addenda supersede the minimum-count design

**Input**: Issue #143, "Geography: show visitors by state or province"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See states or provinces of a country (Priority: P1)

An analyst opens Geography and sees page views by state or province for each country.

**Why this priority**: It is the purpose of the feature.

**Independent Test**: Send traffic from several subdivisions, then open Geography.

**Acceptance Scenarios**:

1. **Given** regions are on and there are page views from Texas, **When** the analyst opens Geography, **Then** Texas is listed by name with page views and share.
2. **Given** more than 10 subdivisions with views in a country, **When** the table is shown, **Then** the 10 leading ones are listed and the rest appear within "Other".
3. **Given** regions are on and no counts yet, **When** the page is opened, **Then** it says there are no counts in this range.

---

### User Story 2 - Turn collection on or off per website (Priority: P1)

An operator chooses, per website, whether state or province is counted.

**Why this priority**: New visitor data must be a deliberate choice.

**Independent Test**: Compare stored data with the setting off, on, and off again.

**Acceptance Scenarios**:

1. **Given** a new or upgraded website, **Then** the setting is off and nothing new is collected.
2. **Given** the setting is turned off, **Then** collection stops and earlier counts are kept until they expire.

---

### User Story 3 - Ask through the AI assistant (Priority: P3)

An analyst asks the assistant for visitors by state or province and gets the same numbers as the console.

**Why this priority**: Matches other reports; not needed for first value.

**Independent Test**: Compare assistant and console output for the same website and range.

**Acceptance Scenarios**:

1. **Given** released counts, **When** asked, **Then** the answer uses the same values as the console.

### Edge Cases

- Location without a subdivision, or Tor: no subdivision; missing values are "Unknown" and are counted in "Other".
- Unrecognized code: shown as the code.
- Visitor in two subdivisions on one day: counted in each.
- Backend older than the console: the page says an upgrade is needed.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST record at most country plus first-level subdivision. No city, coordinates, postal code or stored address.
- **FR-002**: Collection MUST be off by default and set per website by an operator.
- **FR-003**: Each country MUST list its 10 subdivisions with the most page views over the range, whatever their visitor count, and put the rest in "Other".
- **FR-004**: Only daily totals MUST be stored.
- **FR-005**: (withdrawn: no minimum count.)
- **FR-006**: No per-visitor data MUST be stored for this report.
- **FR-007**: Bot traffic and visitors who denied consent MUST NOT be counted in this report.
- **FR-008**: Users MUST be able to select a country and see subdivision name, page views and share for the chosen range.
- **FR-009**: The page MUST state the days covered and why totals can differ from the country total.
- **FR-010**: Existing country and continent figures MUST NOT change.
- **FR-011**: The report MUST be available to the assistant tools, with identical figures.
- **FR-012**: The report MUST be keyboard and screen-reader accessible.
- **FR-013**: Released counts MUST expire with the other aggregates. No backfill.
- **FR-014**: The privacy review and public privacy statements MUST be updated before release.

### Key Entities

- **Website setting**: regions on or off.
- **Released count**: website, day, country, subdivision or "Other", views. No visitor data.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An analyst reaches a country's breakdown in 2 actions or fewer from Geography.
- **SC-002**: No visitor token or identifier is stored with subdivision counts.
- **SC-003**: A page view appears in the report on the same day.
- **SC-004**: Websites with the setting off store no new data.
- **SC-005**: Country and continent reports are identical before and after upgrade for the same traffic.

## Assumptions

- All countries, opt-in, assistant tool included. No minimum count.
- Out of scope: city, per-country map, subdivision trends, export, combining with other dimensions.

## Addendum: map design (2026-12-29)

This replaces any "table first, no per-country map" statement above.

- The map uses `react-svg-worldmap` with `react-svg-worldmap-regions` when a website has released
  state counts; otherwise the existing country map is shown.
- The library cannot shade regions (yanivam/react-svg-worldmap#219). "More visitors" is shown by
  rank and count captions, a distinct shape and color for the top three, and bars in the table.
- Markers appear from zoom level 3. The table is the accessible equivalent.

## Addendum: no visitor minimum (2026-12-29)

The owner replaced the 10-visitor minimum with "top 10 per country". This supersedes every
statement above about a minimum, suppression, daily tokens, `region_progress`, rollup or
next-day availability. Counts are written when events arrive.

## Release decision (2026-12-30)

The release owner approved releasing v0.22.0 with these limits:

- The zoomable map lacks keyboard-focusable countries, a legend and a value read-out. The tables carry
  the values. Tracked in [react-svg-worldmap#220](https://github.com/yanivam/react-svg-worldmap/issues/220);
  to be revisited for v0.23.0, including what the console can do without library changes.
- Some subdivision codes show raw, without a marker.
- Region codes from a deployed Worker, a real backend update and npm publishing were not validated
  before release.

## Addendum: switches on the website page (v0.22.1)

- The website page MUST show whether state or province counting is on, and switch it with one click for
  users who can edit the website. The note that there is no minimum count MUST be visible there.
- The no-script pixel MUST switch the same way, with its forged-view warning visible while off.
- A backend without the setting MUST get update instructions, not a switch.

## Addendum: one map, and a clearer website page (2026-12-30)

This supersedes the map rules above.

- Geography MUST use the same `react-svg-worldmap` map with and without state counts.
- The map MUST NOT print country names or marker captions. Values show on hover and focus.
- Every country with traffic that the map draws MUST be reachable and named by keyboard, with a value read-out, and lead to
  its row in the tables. The map MUST have a legend for shading and marker ranks. This closes the
  accessibility limit accepted for v0.22.0 on the console's side. Small territories the library does not
  draw are listed in the tables only.
- The website page MUST report the result of a switch beside that switch.
