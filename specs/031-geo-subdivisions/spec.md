# Feature Specification: Visitors by state or province

**Feature Branch**: `031-geo-subdivisions`

**Created**: 2026-12-29

**Status**: Draft

**Input**: Issue #143, "Geography: show visitors by state or province"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See states or provinces of a country (Priority: P1)

An analyst opens Geography, selects a country, and sees its page views by state or province.

**Why this priority**: It is the purpose of the feature.

**Independent Test**: Send traffic from several subdivisions, let the day close, open the country.

**Acceptance Scenarios**:

1. **Given** regions are on and a closed day with 25 visitors from Texas, **When** the analyst selects United States, **Then** Texas is listed by name with page views and share.
2. **Given** more than 10 subdivisions with views in a country, **When** the table is shown, **Then** the 10 leading ones are listed and the rest appear within "Other".
3. **Given** no closed day yet, **When** the country is selected, **Then** the page says data appears after the UTC day ends.

---

### User Story 2 - Turn collection on or off per website (Priority: P1)

An operator chooses, per website, whether state or province is counted.

**Why this priority**: New visitor data must be a deliberate choice.

**Independent Test**: Compare stored data with the setting off, on, and off again.

**Acceptance Scenarios**:

1. **Given** a new or upgraded website, **Then** the setting is off and nothing new is collected.
2. **Given** the setting is turned off, **Then** collection stops and unprocessed data for the open day is deleted.

---

### User Story 3 - Ask through the AI assistant (Priority: P3)

An analyst asks the assistant for visitors by state or province and gets the same numbers as the console.

**Why this priority**: Matches other reports; not needed for first value.

**Independent Test**: Compare assistant and console output for the same website and range.

**Acceptance Scenarios**:

1. **Given** released counts, **When** asked, **Then** the answer uses the same suppressed values.

### Edge Cases

- Location without a subdivision, or Tor: no subdivision; missing values are "Unknown" and follow the minimum-count rule.
- "Other" itself below the minimum: the smallest shown subdivision is merged into it.
- No subdivision reaches the minimum: the country shows one "Other" row.
- Unrecognized code: shown as the code.
- Visitor in two subdivisions on one day: counted in each.
- Backend older than the console: the page says an upgrade is needed.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST record at most country plus first-level subdivision. No city, coordinates, postal code or stored address.
- **FR-002**: Collection MUST be off by default and set per website by an operator.
- **FR-003**: Each country MUST list its 10 subdivisions with the most page views over the range, whatever their visitor count, and put the rest in "Other".
- **FR-004**: Suppression MUST happen before long-term storage; suppressed values MUST NOT be stored per subdivision.
- **FR-005**: "Other" MUST NOT allow one suppressed subdivision to be derived by subtraction.
- **FR-006**: Temporary per-visitor data MUST be unlinkable across days, never returned by any interface, and deleted after the day is processed, at most 2 days.
- **FR-007**: Bot traffic and visitors who denied consent MUST NOT be counted in this report.
- **FR-008**: Users MUST be able to select a country and see subdivision name, page views and share for the chosen range.
- **FR-009**: The page MUST state the days covered, the minimum-count rule, and why totals can differ from the country total.
- **FR-010**: Existing country and continent figures MUST NOT change.
- **FR-011**: The report MUST be available to the assistant tools, with identical suppression.
- **FR-012**: The report MUST be keyboard and screen-reader accessible.
- **FR-013**: Released counts MUST expire with the other aggregates. No backfill.
- **FR-014**: The privacy review and public privacy statements MUST be updated before release.

### Key Entities

- **Website setting**: regions on or off.
- **Open-day record**: website, day, temporary visitor token, subdivision, views. Short-lived.
- **Released count**: website, day, country, subdivision or "Other", views. No visitor data.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An analyst reaches a country's breakdown in 2 actions or fewer from Geography.
- **SC-002**: No visitor token or identifier is stored with subdivision counts.
- **SC-003**: A closed day is visible within 27 hours of its end. [guess]
- **SC-004**: Websites with the setting off store no new data.
- **SC-005**: Country and continent reports are identical before and after upgrade for the same traffic.

## Assumptions

- Defaults come from the proposals in issue #143: minimum 10, all countries, table first, opt-in, assistant tool included.
- **Changed from the issue, needs approval**: the minimum applies per UTC day, not per selected range. Per-range suppression lets small counts be recovered by subtracting two ranges. Cost: low-traffic websites will mostly see "Other", and today is not shown.
- The minimum is fixed, not configurable.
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
