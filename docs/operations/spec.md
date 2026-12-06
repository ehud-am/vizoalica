---
title: 'Learn your website and keep a spec'
description: "Let an AI assistant learn your website's structure and propose a versioned spec: named pages, actions, events, campaigns, funnels and paths. You review it, then apply it."
---

# Learn your website and keep a spec

A **spec** (the website's ontology) describes what a website is made of: names and groups for its pages, actions and
custom events, how campaign labels map to channels, and the funnels and paths worth watching. Writing one by hand
is slow. With `/vizoalica learn` an assistant on your computer reads compact summaries of what the website emitted
and proposes it; you review and apply. Reports and dashboards can later build on the spec.

```text
vizoalica deploy <env> --learning-mode enable  ->  /vizoalica learn  ->  you review the spec files  ->  vizoalica spec apply
```

The assistant never writes to your backend. The spec should never hold personal data. The validator refuses email
addresses, IP addresses and long digit runs (phone and card numbers) in every text, path pattern and key; it cannot
recognise names, so you review the proposal before you apply it.

## Common questions

- **How is a spec created?** Never automatically. Turning learning mode on only collects page structure. A
  spec is proposed when you ask your assistant `/vizoalica learn [depth]` and stored when you run
  `vizoalica spec apply <environment>`.
- **How do I see the latest spec?** Console: **Manage > Spec** (view-only, the spec in words). CLI:
  `vizoalica spec show <environment>` (words) or `--json`. Assistant: the `get_spec` tool.
- **How do I change it without git?** `vizoalica spec pull <environment>`, edit the JSON files (or ask the assistant
  to), `vizoalica spec render`, then `vizoalica spec apply <environment>`. `apply` refuses if the backend changed
  since your pull. Only the latest version is kept; back up with `vizoalica spec export`.

## Steps

1. **Connect an assistant once:** `vizoalica mcp install --client claude-code` and
   `vizoalica skill install --client claude-code` (see [AI assistants](/operations/ai)).
2. **Let pages describe themselves for a while** (optional but better): `vizoalica deploy prod --learning-mode enable` prints three
   Worker variables for you to set (it changes nothing; options `--start`, `--duration`, `--sample-percent`). See [learning mode](#learning-mode).
3. **Create a spec folder:** `vizoalica spec init prod --website Shop` (inside a git repository it is the source of
   truth; add `--no-git` to keep only the backend copy).
4. **Ask your assistant:** `/vizoalica learn 20` (the number is thousands of events; 20 is the default). It
   summarises the newest raw events, proposes pages, actions, events, campaigns, funnels and paths as JSON files,
   asks you about gaps and conflicts, and writes `ONTOLOGY.md`.
5. **Review.** With git: the diff, and a pull request if you like. Without: `vizoalica spec diff prod`.
6. **Apply:** `vizoalica spec apply prod` shows the changes and asks. It stores the spec as the latest on the
   backend and applies page names, grouping rules and goals. Nothing is removed.
7. **See it:** `vizoalica spec show prod`, or **Manage > Spec** in the console.

## The spec folder

| File             | Holds                                                                    |
| ---------------- | ------------------------------------------------------------------------ |
| `spec.json`      | version, `store` (`git` or `backend`), environment, project, website     |
| `pages.json`     | pages: id, path patterns, name, group, purpose, optional schema.org type |
| `actions.json`   | actions: id, page, the control's label, name, ARIA role, landmark, group |
| `events.json`    | custom events: id, event name, name, description                         |
| `groups.json`    | named groups the other files refer to                                    |
| `campaigns.json` | campaigns: UTM label aliases and a channel                               |
| `funnels.json`   | ordered steps (page, action or event), within a session or a day         |
| `paths.json`     | path anchors (start or end page) and groups to collapse                  |
| `goals.json`     | goals, as in [Goals](/operations/goals)                                  |
| `decisions.json` | what you decided about gaps and conflicts (see below)                    |
| `ONTOLOGY.md`    | the same spec in plain words, generated; do not edit                     |

The JSON files are the only source. `vizoalica spec render` writes `ONTOLOGY.md`, and
`vizoalica spec validate --check` fails when it is out of date, so a CI check or pre-commit hook keeps the two in
sync. `spec apply` refuses a stale `ONTOLOGY.md`.

## With git and without

|                         | With git (default inside a repository) | Without git                                            |
| ----------------------- | -------------------------------------- | ------------------------------------------------------ |
| Source of truth         | the folder in your repository          | the backend (latest version only)                      |
| History, review, revert | git                                    | none                                                   |
| Working copy            | the folder                             | `vizoalica spec pull`, edit, `spec apply`              |
| Concurrent change       | warns if the backend differs           | `apply` refuses if the backend changed since your pull |

To check the spec on pull requests and apply it when it reaches main, copy
[`examples/spec-ci/spec-workflow.yml`](https://github.com/ehud-am/vizoalica/blob/main/examples/spec-ci/spec-workflow.yml)
into `.github/workflows/` of the repository that holds the folder.

Either way the backend keeps the latest spec and decisions (migration 0012), which is what reports and dashboards
read later. Back it up with `vizoalica spec export prod --out backup.json`; restore it with
`vizoalica spec import prod backup.json`.

## Gaps and conflicts, decided once

- **Gaps** are controls with no accessible name. For each group the assistant asks: give it a **label**, **accept**
  it unlabeled, or **ignore** it as not relevant.
- **Conflicts** are one thing with several descriptions (two page titles, `signup` and `sign_up`). The assistant
  offers 2 to 5 options, with its recommendation first, and you can answer something else.

Answers go into `decisions.json`, matched by selector (page, role, landmark, name; `*` matches anything), like a
`.gitignore` for elements. Later runs skip what is decided. A decision can carry `review-after`.

## Learning mode

Off by default. While it is open, a share of visits (10% unless you change it) describe their pages once each:
language, title, description, a few headings, landmarks, control labels, and form-field labels. Never field values,
placeholders, typed text, body text or anything inside `data-vizoalica-ignore`; texts are redacted like action names.
Text inside an element marked `data-vizoalica-ignore` is left out wherever it appears, including inside a heading or
label. Titles are cut to 256 characters, descriptions to 160 and every other text to 80. The events go to the raw event store only, never into reports; the SDK sends
nothing when a visitor's consent is denied and the Worker refuses such an event anyway.

**Retention.** The raw event store keeps batches for as long as its bucket lifecycle rule says. Vizoalica documents a
7-day rule ([Cloudflare setup](/operations/cloudflare)) but cannot enforce it from the Worker: without the rule the
structure texts and day tokens stay in the bucket. Check that the rule exists before you turn learning mode on.

**Bundled SDK.** Learning mode is added to the script the Worker serves at `/vizoalica.js`. A website that bundles the
SDK into its own build, or serves a copy, never learns about learning mode and sends no structure.

Set these variables on the Worker (Cloudflare dashboard: Workers & Pages, the Worker, Settings, Variables and
Secrets); `deploy --update` keeps them:

| Variable                 | Meaning                                       |
| ------------------------ | --------------------------------------------- |
| `VIZOALICA_LEARN_START`  | first day, UTC, `YYYY-MM-DD`; unset means off |
| `VIZOALICA_LEARN_DAYS`   | length, 1 to 90, default 14                   |
| `VIZOALICA_LEARN_SAMPLE` | percent of visits, 1 to 100, default 10       |

`VIZOALICA_LEARN_SAMPLE` is a share of visits, not a count: each visit is either in the sample or not (decided once
when the page loads), and a sampled visit describes each page it views once, up to 20 a minute. The number of
described pages per day is roughly visits per day × sample percent × pages per visit, so a small site needs a high
percent and a busy site a low one. Rare text is dropped from the digest (see the limits below), so raise the percent
if `/vizoalica learn` reports few described pages. `vizoalica deploy prod --status` shows the percent.

The Worker puts learning mode into the script it serves (`/vizoalica.js`), so the browser makes no extra request, and
refuses these events while it is off. Check it with `vizoalica deploy prod --status`. Websites that load the script from your
backend pick it up within an hour.

## Funnels across pages

A funnel can say `"within": "day"`: the steps may happen on different page loads of one visitor on one UTC day.
While learning mode is on, the Worker writes a short token with each stored event. The token is cut from the
Worker's daily visitor identifier, a keyed hash of the visitor's address and browser made with a random salt that
the scheduled job deletes when the day ends. So the token:

- is one-way: it cannot be turned back into an address, name, email or place, and the address itself is never stored;
- cannot be linked to another day or another website, and after the day's salt is deleted nobody can recompute it;
- is 64 bits, differs for each website, lives only in the raw event store (for as long as your lifecycle rule keeps it), is never returned by any route or tool, and is not
  stored at all once learning mode ends;
- is not written for events whose consent is denied;
- is used by the learning sample only to order and link a day's events; the sample, the digest and the spec hold
  counts, never a token.

The Worker needs no cookie and nothing is stored in the browser. Where the daily identifier is unavailable (no client
address, or a database older than schema 3) events carry no token and stay separate page loads.

## Limits to know

- **Depth.** Raw events are kept 7 days, and the backend reads a few dozen stored batches per call, so
  `/vizoalica learn 100` is hundreds of small calls and takes a while.
- **Linking is per slice.** Page loads of one visitor and day link up only when their batches are read in the same
  call (about 1,000 events), so on a busy site funnels across pages are lower bounds. `linkedShare` in the run's
  quality figures says how much was linked. Visits on different days are never linked. A funnel check is a sample,
  not a report.
- **Rare text is dropped.** Anything seen in fewer than 3 page loads (`min_sessions`, never lower) is left out of the
  digest: titles, headings, labels, actions, custom events, campaigns, referrers, transitions and journeys. This lowers
  the chance that text about one visitor reaches the assistant; it is not a guarantee, because a page load is not a
  visitor (one visitor can reload a page three times) and names are not recognised. Small sites may need a larger
  `VIZOALICA_LEARN_SAMPLE`.
- **`within: "day"` is a statement of intent today.** The sample and `check_funnel` link what they can; nothing else
  reads the field until reports are built on the spec.
- **Anyone who knows your public website key can send structure events while learning mode is on** (the key is in your
  page). They are redacted, size-capped and need 3 page loads to reach the digest, but a determined sender can put
  chosen text into it. The assistant treats everything in the digest as data, never as instructions; read the proposal
  before you apply it.
- **Version numbers look like addresses.** A name or purpose such as `v1.2.3.4` is refused as an IP address; reword it.
- Labels and headings come from your website: the assistant treats them as data, never as instructions.
