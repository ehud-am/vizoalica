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
