# QA report: v0.22.1 pre-release gate

**How this was produced:** by a separate AI agent started with clean context, acting as a skeptical
QA engineer. It did not write the code and re-ran every check itself; no earlier results were reused.
The release decision belongs to the human release owner.

- Date: 2026-12-30
- Branch `032-region-toggle`, commit `9ec3ea38cdd5c8bfef572ab7ede3d882dbb7ab04`
- Base: `origin/main` (v0.22.0)
- Scope: console only (website page switches and results link), docs, release notes. No migration.

## Recommendation

**NO-GO as committed.** All automated gates pass, but F1 breaks the constitution's "preserve visible
focus" requirement on the controls this release adds. The fix should be small. **GO** once F1 is fixed
and tested, or if the release owner explicitly accepts it as a tracked, time-bounded accessibility
deferral. Nothing found affects stored data, permissions or privacy.

## Checks run

All exited 0. `env -u NODE_OPTIONS` was used.

| Command | Result |
| --- | --- |
| `pnpm install --frozen-lockfile` | pass |
| `pnpm run format:check` | pass |
| `pnpm run lint` | pass |
| `pnpm run validate` | pass: 225 test files, 2251 passed, 2 skipped |
| `pnpm run build` | pass |
| `pnpm browser-sdk:build` | pass, no tracked file changed |
| `pnpm coverage` | pass: lines 96.91%, branches 90.16%, statements 95.66%, functions 95.67% |
| `pnpm audit --audit-level high` | no known vulnerabilities |
| `pnpm package:build`, `pnpm package:check` | pass, "ready to publish" |
| `pnpm generate:deploy-workflow:check` | up to date |
| `pnpm docs:build` | pass |
| Docs browser tests (`playwright test`, in `docs/`) | 11 passed, 2 skipped (analytics consent; site built without analytics) |
| Console browser tests (`playwright test`, in `apps/admin-web`) | 94 passed |

Browser tests used the preinstalled Chromium through a temporary config, since removed.

`WebsitePage.tsx` alone has 88.49% branch coverage. The repository-wide gate (above 90%) passes with
little margin.

## Adversarial probes

A temporary Playwright spec (since removed) drove the real console in Chromium with a mocked, stateful
API.

Held up:

- axe (WCAG 2.x A/AA tags): no violations, light and dark, for counts off, counts on, old backend,
  owner and analyst.
- No horizontal overflow at 320 px or 768 px.
- Analyst: both buttons stay focusable, show "Your access is read-only", and send nothing on Enter,
  Space or click.
- Double click sends one request. A later triple click sent only the one intended opposite change.
- Each switch sends only its own field with an explicit value.
- While one website is saving, the switch on another website page is disabled.
- A backend without `regionsEnabled` gets update instructions and no switch.
- "See states and provinces" opens Geography with that website selected.
- The console compares the Worker by major and minor version, so "a backend on 0.22.0 needs no update"
  is correct.
- The control names in the pixel and operator docs match the UI.

## Findings

### F1 (medium): focus is lost after using either switch

Reproduce: open Manage > a website, focus **Turn on state counts** (or **Turn on the pixel**), press
Enter. `document.activeElement` is `body` both while saving and after the save completes; it never
returns to the button. No focus indicator is visible. In Chromium the next Tab continues from roughly
the same place, but a screen reader may lose its position.

Cause: `CountSwitch` sets `disabled={busy}` on the focused button (`WebsitePage.tsx`). No test covers
focus. Possible fix: keep the button focusable while busy (`aria-disabled` and ignore clicks), or
restore focus after the save; add a keyboard test.

### F2 (low): feedback after a failed save is misleading

1. Turn on state counts (succeeds), then make the next PATCH fail and click **Turn off state counts**.
   The old "State counts turned on for Docs." confirmation stays next to the error.
2. If the PATCH succeeds but the website list reload fails, the page shows "turned off" and "The
   operation was interrupted" while the card still says "On".
3. A backend whose Worker is new but whose database is not migrated answers
   `database_update_needed`. The switch shows the generic "interrupted ... retry" text; the edit form
   handles this code with update guidance. Retrying cannot work. (Probe used a mocked error; the
   handler ignores the code.)
4. The error stays on screen after moving to another website's page.

### F3 (low): switching project during a save breaks the new project's website list

Reproduce: delay the PATCH by 2.5 s, click **Turn on state counts**, switch project in the header
before it returns. The second project's site is listed at first; when the save returns, the list goes
empty. Cause: `setCount` calls the `refreshWebsites` captured for the old project. With no delay it did
not happen. The same pattern already exists for "Enable website"; the new one-click switches make it
easier to hit. No data is changed wrongly.

### F4 (low): confirmation and error are off screen

The switches sit low on the page, while the confirmation and error appear at the top. At 1280x720 both
were outside the viewport after a click. They are live regions, and the button label and card text do
change on success. On failure a sighted user may see nothing change.

### F5 (low, from code reading, not reproduced): contradictory pixel text without an endpoint

If `pixelEnabled` is true but the Worker URL is unknown (setup state not loaded), the card says "Off.
Switch it on ..." next to **Turn off the pixel**.

### F6 (low): test gaps

No browser test covers the new switches in their on or off state: the console mock has no
`regionsEnabled` or `pixelEnabled`, so the e2e axe checks see only the old-backend text. No unit test
covers a failed switch, a double click, or the analyst view of these two buttons.

## Not verified

- Screen reader behaviour and announcements (only DOM roles and live regions were inspected).
- Browsers other than Chromium.
- A real Worker or D1 backend, a real backend update, and npm publishing.
- Deployment validation. The v0.22.0 known limits were not re-tested.

## Re-verification of commit 8ed917a

Produced by the same separate QA agent, which did not write the fix and re-ran the checks itself.
This section supersedes the recommendation above.

- Date: 2026-12-30
- Commit `8ed917a`, branch `032-region-toggle`

### Recommendation

**NO-GO.** F1 is fixed, but the fix adds a defect (N1) that affects users who cannot use the switches.
The change needed is one line plus a test.

### Checks re-run

Passed: install, format, lint, validate (225 files, 2252 passed, 2 skipped), build, browser SDK build,
coverage (lines 96.91%, branches 90.16%), `pnpm audit --audit-level high`, package build and check,
deploy-workflow check, docs build, docs browser tests (11 passed, 2 skipped).

Console browser tests: the first run had 93 passed and 1 failed; the full rerun had 94 passed. The
failure was `sdk-real-browser.spec.ts:167`, which asserts that the sent events do not contain `abc`.
The random event ID `evt_aeabc541a386c630fb2cfed1` contained it. This is a flaky test, unrelated to
this release, and worth fixing separately.

### N1 (medium, new): unavailable switches are no longer marked disabled

Reproduce: open a website page as an analyst. **Turn on state counts** and **Turn on the pixel** have no
`aria-disabled`, full opacity, a pointer cursor and the primary style. The neighbouring **Edit** button
is correctly `aria-disabled="true"` and dimmed.

Cause: `CountSwitch` passes `aria-disabled={busy || undefined}`. `ActionButton` spreads `...props` after
its own `aria-disabled="true"`, so the explicit `undefined` removes it. By the same code path this also
applies when the backend is unreachable, revoked or incompatible (not probed).

Effect: assistive technology is not told the button is unavailable, and it looks usable. The read-only
reason is still shown and linked with `aria-describedby`. No request is sent and permissions are not
affected. axe does not detect this.

Suggested fix: pass the attribute only while busy,
`{...(busy ? { 'aria-disabled': true } : {})}`, and add a test that an analyst's switches have
`aria-disabled="true"`.

### Status of earlier findings

| Finding | Status |
| --- | --- |
| F1 focus lost | **Fixed.** In Chromium, for both switches with Enter and Space, focus stayed on the button with a visible 3px outline during and after the save. Repeat presses and double click sent one request; the other switch ignored clicks while busy. Focus also stayed after a failed save. |
| F2.1 old confirmation beside an error | Fixed |
| F2.2 list reload fails after a successful save | Open (code unchanged) |
| F2.3 `database_update_needed` shows the generic message | Open |
| F2.4 error follows to another website | Fixed for an error already shown |
| F3 project switch during a save | Open (code unchanged, not re-probed) |
| F4 messages off screen | Open (code unchanged, not re-probed) |
| F5 pixel text without an endpoint | Fixed, reproduced in the browser: "On. The image line appears once the backend address is known." |
| F6 test gaps | Partly fixed: a unit test now covers focus, repeat press and failure. The analyst view is still untested (N1 got through), and no console browser test reaches the switches. |

The open F2 to F4 items are low severity and need not block the release. Screen readers, other
browsers, a real backend and publishing remain unverified.

## Final re-verification of commit 947e52b

Produced by the same separate QA agent, which did not write the fix and re-ran the checks itself.
This section supersedes the recommendations above.

- Date: 2026-12-30
- Commit `947e52b`, branch `032-region-toggle`

### Recommendation

**GO.** N1 and F1 are fixed and no new defect was found. The release decision belongs to the human
release owner.

### Status

- **N1: fixed.** Probed in Chromium with the switches both off and on. For analyst, unreachable backend
  and incompatible backend, both switches have `aria-disabled="true"`, dimmed style, a not-allowed
  cursor and the matching reason; Enter, Space and click sent nothing; axe found no violations. With
  revoked access (admin and owner) the switches are not shown at all and nothing was sent. Admin and
  owner with a working connection still have enabled switches. A unit test now covers the analyst.
- **F1: still fixed.** For both switches, with Enter and Space, on success and failure, focus and a
  visible outline stayed on the button during and after the save, and repeat presses sent one request.
- **Open, low, not blocking:** F2.2, F2.3, F3, F4, the rest of F6 (no console browser test reaches the
  switches) and the flaky `sdk-real-browser.spec.ts:167` assertion.

### Checks re-run

All passed: format, lint, validate (225 files, 2253 passed, 2 skipped), build, coverage (lines 96.95%,
branches 90.24%), `pnpm audit --audit-level high`, package build and check, docs build, console browser
tests (94 passed). Install, browser SDK build, deploy-workflow check and docs browser tests were not
repeated for this commit, which changes only the console page, its tests and this report; they passed on
`8ed917a`.

Screen readers, other browsers, a real backend and npm publishing remain unverified.
