# QA report: v0.22.2 pre-release gate

**How this was produced:** by a separate AI agent started with clean context, acting as a skeptical
QA engineer. It did not write the code and re-ran every check itself; no earlier results were reused.
The release decision belongs to the human release owner.

- Date: 2026-12-30
- Branch `033-map-polish`, commit `bf044bd3063efbbd407e52ad389dd529ad48b204`
- Base: `origin/main` (v0.22.1, `60522c6`)
- Scope: console only (Geography map, website page, scope fixes), docs, release notes. No migration.

## Recommendation

**NO-GO as committed.** All automated gates pass, but F1 breaks a MUST in this release's own spec
addendum and a claim in its release notes, and F2 is a new regression. Both, and F3, look like small
fixes. **GO** once F1 and F2 are fixed and tested, or if the release owner explicitly accepts them
(F1 as a tracked, time-bounded accessibility deferral). Nothing found affects stored data, permissions
or privacy.

## Checks run

All exited 0. `NODE_OPTIONS` was unset.

| Command | Result |
| --- | --- |
| `pnpm install --frozen-lockfile` | pass |
| `pnpm run format:check` | pass |
| `pnpm run lint` | pass |
| `pnpm run validate` | pass: 225 test files, 2256 passed, 2 skipped |
| `pnpm run build` | pass |
| `pnpm browser-sdk:build` | pass, no tracked file changed |
| `pnpm coverage` | pass: lines 96.96%, branches 90.32%, statements 95.73%, functions 95.78% |
| `pnpm audit --audit-level high` | no known vulnerabilities |
| `pnpm package:build`, `pnpm package:check` | pass |
| `pnpm generate:deploy-workflow:check` | up to date |
| `pnpm docs:build` | pass |
| Docs browser tests (`playwright test`, in `docs/`) | 11 passed, 2 skipped (analytics consent) |
| Console browser tests (`playwright test`, in `apps/admin-web`) | 97 passed |

Browser tests used the preinstalled Chromium through temporary configs, since removed. The extra probes
below ran against the **production build** (`vite preview`) with the mocked API. Some were repeated on a
build of `origin/main` to tell regressions from older behavior.

## Findings

### F1. Medium: a focused state marker shows no readable value

`apps/admin-web/src/analytics/geo/GeographyMap.tsx` (pins, `map-readout`)

Reproduce: website with state counts on, Geography, focus the map, press `+` twice and `ArrowUp` until
Europe shows, then Tab to "Berlin". The marker gets a focus ring, but its tooltip text is drawn in the
map's top left corner with no bubble (measured bubble width 0): white on pale water in light mode, dark on
dark in dark mode. The read-out below still says "Hover or focus a shaded country for its value."

Cause: the library's tooltip (`react-path-tooltip`) gets its position and size only from a mouse move, and
the read-out handles countries only. Countries have the same tooltip fault, but the read-out covers them.

Impact: sighted keyboard users cannot read a marker's value on the map. It contradicts the addendum
("Values show on hover and focus"), the release notes and `operator-local.md`. The marker's accessible name
is correct for screen readers, the table has the same values, and mouse hover works. Axe does not detect it.

### F2. Medium: "Your previous website is no longer available" repeats on every load (regression)

`apps/admin-web/src/scope/ScopeProvider.tsx`, the `writeSaved` effect

Reproduce: remember a website that no longer exists (for example, one deleted elsewhere), then reload three
times. The notice shows all three times, and `vizoalica.console.scope` keeps the missing ID. On
`origin/main` it shows once and the ID is cleared.

Cause: the effect now writes the pending website while the list loads. When that website is missing, the
pending value is cleared, but no effect dependency changes, so storage is not written again. It lasts until
the user picks a website, project or range.

### F3. Medium: a failed "Enable website" reports far from its button (regression)

`apps/admin-web/src/manage/WebsitePage.tsx`, banner button and `Result place="status"`

Reproduce: disabled website, the update fails, press "Enable website". The button is in the banner at the
top (y = 277) and the error is at the bottom of the Status card (y = 761), below a 720 px high window. At
390 px wide they are about 720 px apart. On `origin/main` the error was directly above the banner. It is
announced through a live region, but a sighted user sees nothing happen.

### F4. Low: 79 of the 252 listed countries and territories are not on the map

Reproduce: traffic from SG 900, HK 500, MT 50, XK 20, US 10. Only Kosovo and the United States can be reached.
The legend runs to 900, a value no shape has, and nothing says that countries are missing. The bundled shapes
have no Singapore, Hong Kong, Malta, Bahrain, Mauritius and others.

The removed map also drew only a world outline set, so this limit is not new. But the addendum says "Every
country with traffic MUST be reachable", and the release notes say so without a limit. The tables do list
them. Suggest a known-limit line and a matching change to the spec.

### F5. Low: focus is lost after enabling or disabling a website (pre-existing)

After either action, and after a failed enable, focus falls to the page body. Same on `origin/main`.

### F6. Low: a failed switch is silent if the user has left the page

Reproduce: start a switch, open another website before it answers, then let it fail with 403. No message
appears anywhere. The new website's page is otherwise correct and its switches are usable.

### F7. Nits

- `.prettierignore` still lists the deleted `apps/admin-web/src/geo/world-paths.ts`. No other leftover of the
  removed map was found in source, styles, scripts or dependencies.
- Size claim: the built console is 3.3 MB, down from 9.9 MB (sum of file sizes). The notes' 3.6 MB matches
  disk usage here; I could not reproduce 11 MB as a like-for-like figure. The whole npm package is 5.3 MB
  unpacked; npm reports 11.9 MB for 0.22.1.
- The notes' list of fixed names omits Greece (Attica), which was also added.
- No browser test covers a marker's value on focus, which is how F1 passed the gates.

## Verified working

- **Map:** one map with and without state counts; no printed names; country tooltip and read-out on mouse
  hover; marker tooltip on mouse hover in both themes. Tab reaches each drawn country with a visible outline
  and its value; Enter moves focus to its table row, or to its states when listed; no focus trap. When zoomed,
  off-screen markers leave the tab order.
- **Dragging:** a drag that starts on a country pans and does not select it; the next click selects. Tap works
  in a touch context.
- **Production build:** the stubbed map files cause no page error or failed request up to the maximum zoom
  (7.5), and no request left the console's own address.
- **Layout and axe:** no overflow on the map at 320 px. Website page checked as admin, owner, analyst, older
  backend, disabled, and long names, each at 1280 (light, dark), 960, 600 and 320 px: no overflow and no axe
  violations. The zoomed map also had none in either theme.
- **Website page:** 403, database-update and general failures each show the right text beside the switch; a
  failed delete reports beside its button and keeps focus; read-only users get unavailable controls with a
  reason.
- **Scope fixes:** switching project during a save keeps the new project's website list (it was empty on
  `origin/main`); the chosen website survives quick repeated reloads.
- **Added places:** codes and names reviewed for all added countries, and each position tested against the
  bundled borders. Those in Norway, Czechia, Kazakhstan, Morocco, Sri Lanka and Greece fall in the expected
  area. Three Philippine regions (07, 08, 11) fall just outside a coarse coastline, close enough for a
  marker. Požega-Slavonia falls in a shape that the bundled data labels Brod-Posavina; that data has two
  shapes with that name, so the override looks right. Singapore and Bahrain have no bundled borders to test.

## Not verified

- A real backend, real Cloudflare subdivision codes, or an upgrade from an installed 0.22.1.
- Code lists were checked from the reviewer's knowledge, not against the published ISO 3166-2 standard.
- Firefox, Safari, forced-colors mode, a physical touch device, and a real screen reader.
- The two skipped docs tests for analytics consent.
- CI on GitHub for this commit.

# Re-verification: commit 3eb278e

**How this was produced:** by the same separate QA agent, which did not write the code or the fixes. It
re-ran every check and probed the production build in a real browser with the mocked API.

- Date: 2026-12-30
- Commit `3eb278e994ac4c3c22510abc34a056ac2357949b`

## Recommendation

**NO-GO as committed.** F1, F2, F3 and F5 are fixed. Two items remain: F8, a new accessibility finding that
I missed in the first pass, and F9, a browser test that fails intermittently. F8 breaks the constitution's
"preserve visible focus" rule and is a regression from v0.22.1; the likely fix is one CSS line. **GO** once F8
is fixed and F9 is made stable, or if the release owner explicitly accepts them. Nothing found affects stored
data, permissions or privacy.

## Checks run

`NODE_OPTIONS` was unset. All exited 0 except the console browser tests.

| Command | Result |
| --- | --- |
| Install, format, lint, build, browser SDK build | pass |
| `pnpm run validate` | pass: 225 test files, 2259 passed, 2 skipped |
| `pnpm coverage` | pass: lines 96.92%, branches 90.22%, statements 95.68%, functions 95.75% |
| `pnpm audit --audit-level high` | no known vulnerabilities |
| Package build and check, deploy-workflow check, docs build | pass |
| Docs browser tests | 11 passed, 2 skipped (analytics consent) |
| Console browser tests | **96 passed, 1 failed** (F9) |

## Status of the earlier findings

| Finding | Status |
| --- | --- |
| F1 marker value on focus | **Fixed.** Tooltip appears beside the marker with its bubble, and the read-out names it, in both themes. |
| F2 repeated notice | **Fixed.** Shown once, then storage is cleared. A valid choice survives quick reloads and a failed list load. |
| F3 far-off enable error | **Fixed.** The error is directly above the button at 1280 and 390 px wide. |
| F4 countries not drawn | **Fixed as documentation.** Spec, changelog and notes now state the limit. |
| F5 lost focus | **Fixed.** Focus stays on the one button after enabling, disabling, cancelling and a failure. |
| F6 silent failure after leaving | **Partly fixed.** See F10. |
| F7 nits | **Fixed.** The size figures match my measurement. |

## New findings

### F8. Medium: the focus outline on countries is too faint to see (regression)

`apps/admin-web/src/styles.css`, `.world-map svg a:focus-visible path`

Reproduce: Geography, Tab to Germany. The rule sets the outline's color and width, but the library's
`stroke-opacity` of 0.2 still applies (computed style: 2px, opacity 0.2). The outline's contrast with the map
colors is about 1.3:1 to 1.8:1 in both themes, below the 3:1 that WCAG asks of such indicators. Zoomed in with
state borders drawn, the focused country cannot be told apart in light mode. At full opacity it would be 3.3:1
or better on every color tested. v0.22.1 drew this outline at full opacity.

The read-out names the focused country, so the value is available, but its place on the map is not. Axe does
not detect this. It was already present in `bf044bd`: **my first pass wrongly listed the outline as visible.**

### F9. Medium: one browser test fails intermittently

`apps/admin-web/e2e/website-pages.spec.ts:188`, "a refused switch says why, beside the switch, and stays off"

It failed in the full run, and in 1 of 25 repeats alone, because the message was outside the viewport. The
test passed in the first pass, and 3eb278e did not change it. CI retries twice, which can hide it.

Likely cause: the Status card grows when its checks finish. With those answers delayed by 600 ms, the switch
and its message moved down 94 px after the click. I did not reproduce the exact failing position this way.
Users on a slow connection would see the same jump.

### F10. Low: a failure after leaving shows only on some pages

The message appears on another website's page, the website list and Install. It is still silent on Overview,
Health, Projects and the website's edit page, which do not render the message area.

### F11. Low: marker focus and confirmation details

- Panning with the arrow keys while a marker is focused leaves its tooltip behind at the old place.
- Zooming out until markers disappear drops focus to the page body.
- The marker's focus ring grows with the zoom (about 8 px thick at 4x) and can cover nearby markers.
- After enabling from the Status card, the confirmation is at the top of the page and can be off screen. The
  button and status label do change.
- `docs/operations/operator-local.md` says enable and disable are in the danger zone. They are in the Status
  card. This was already wrong before this release.

## Also verified

Mouse hover, click and leaving a marker keep the read-out correct, including when the marker disappears on
zoom-out. Escape hides a marker's tooltip. A second press while enabling is ignored. Read-only users still get
an unavailable enable button. No page errors, and no axe violations on the zoomed map or the failed-enable page.

The "Not verified" list above still applies.

# Final re-verification: commit dd7fc75

**How this was produced:** by the same separate QA agent, which did not write the code or the fixes. It
re-ran the checks and probed the production build in a real browser with the mocked API.

- Date: 2026-12-30
- Commit `dd7fc75bf6b44caaf7386b11498c933329e27308`

## Recommendation

**GO.** No high or medium finding is open. The remaining items are low and can follow in a later release.
The human release owner decides.

## Checks run

All exited 0, with `NODE_OPTIONS` unset.

| Command | Result |
| --- | --- |
| Install, format, lint, build, browser SDK build, package build and check, docs build | pass |
| `pnpm run validate` | pass: 225 test files, 2259 passed, 2 skipped |
| `pnpm coverage` | pass: lines 96.92%, branches 90.20%, statements 95.64%, functions 95.66% |
| `pnpm audit --audit-level high` | no known vulnerabilities |
| Docs browser tests | 11 passed, 2 skipped (analytics consent) |
| Console browser tests | 98 passed |
| The flaky test, repeated | 140 of 140 passed (it failed 1 of 25 before) |
| The page-jump test and the two map tests, 40 times each | 120 of 120 passed |

## Status

| Finding | Status |
| --- | --- |
| F8 country focus outline | **Fixed.** 2.5px at full opacity; clearly visible in both themes, also zoomed in with state borders. |
| F9 intermittent test | **Fixed.** At 1280 px the switch now moves 5 px when the checks arrive, not 94 px. |
| F10 silent failure on some pages | **Open, low.** Left as a known item. |
| F11 marker and confirmation details | **Mostly fixed.** Zooming out keeps focus on the map, the ring no longer grows, the confirmation is beside the button, and the docs are right. See R1 for panning. |

## Remaining, all low

- **R1.** While a marker is focused, panning places the tooltip where the marker was before the movement
  finished. After one arrow key it sits about 70 px from the marker, and further away after several. It names
  the marker, and the read-out is correct. Cause: the position is measured one frame into the map's 0.2 s
  movement.
- **R2.** The reserved space fits the wide layout only. On phones the content below the Status card still moves
  195 px when the checks arrive, though the browser kept the message in place in my test. If the checks fail,
  the content moves up 89 px.
- **R3.** On a small phone window (390 x 500), with the button near the top, the enable confirmation can end up
  behind the fixed header. The button label and status still change.

No page errors and no axe violations on the zoomed map in either theme. The "Not verified" list above still
applies, including CI on GitHub for this commit.
