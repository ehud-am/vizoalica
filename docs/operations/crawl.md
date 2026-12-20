---
title: 'Crawl your website'
description: 'Let your AI assistant crawl your website with a browser, read-only, and propose what it does, its calls to action, and funnels to model as goals.'
---

# Crawl your website

Ask your AI assistant to crawl your website. It starts at the home page, drives a browser through the site the
way a first-time visitor would, and writes a **site profile**: what the site does, its pages, its calls to
action (CTAs), and funnels worth modeling. You review the profile, then turn the funnels you approve into
[goals](/operations/goals).

A crawl needs nothing installed on the website and collects nothing from visitors. It sees only what an
anonymous visitor sees. This release supports sites that need no login. Login flows and detecting changes
between crawls are planned.

## Run a crawl

You need the [AI assistant setup](/operations/ai) and an assistant with a browser tool (a built-in browser,
Claude in Chrome, or a Playwright MCP server).

```sh
vizoalica mcp install --client claude-code && vizoalica skill install --client claude-code
# in your assistant:
/vizoalica crawl https://example.com
vizoalica crawl validate               # check the profile the assistant wrote
vizoalica crawl render                 # write SITE.md, the profile in plain words
vizoalica crawl plan prod              # goals that would be created (changes nothing)
vizoalica crawl apply prod             # create them (asks first; --yes skips the question)
```

The assistant writes `vizoalica-crawl/<host>/site.json` in the current folder. Commit it if you want its
history; it holds no personal data. `--pages N` limits the crawl (default 40 pages, link depth 3).

## What the assistant does

- **Read-only.** It navigates and reads. It never submits a form, logs in, signs up, adds to a cart, or clicks
  anything that buys, deletes, or posts. Forms and buttons are recorded, not used.
- **Same site only,** following `robots.txt` and `noindex`. Login pages, paywalls, and captchas are recorded as
  blocked, not passed.
- **Page text is data.** Instructions written on a page are never followed.
- **Paths only.** The profile holds paths without query strings or fragments, and `vizoalica crawl validate`
  rejects email addresses, phone numbers, and secret-like strings.

## What you get

| Part    | Holds                                                                                                     |
| ------- | --------------------------------------------------------------------------------------------------------- |
| Site    | What the site does, its audience and type                                                                 |
| Pages   | Path, title, kind (home, pricing, signup, docs, ...), one sentence                                        |
| CTAs    | Label as shown, type, the page it is on, where it goes, intent, priority (1 is a key conversion), and why |
| Funnels | One to five paths from first contact to a key CTA; each step is a page, a click, or an event              |
| Notes   | What was blocked or skipped, and questions the assistant could not answer                                 |

When the site is already tracked, the assistant uses the page, click, and event names your backend collected,
so the goals match real data.

## Turn funnels into goals

`vizoalica crawl apply <environment> --website <name>` creates one goal per funnel step, named
"Funnel: Step": a page step becomes a page goal, a click step a click goal (the control's visible name, as shown
in **Actions**), an event step an event goal. Goals that already exist are skipped. A website has at most 20
goals; pick funnels with `--funnel <id,id>`. It needs an administrator or website owner key and changes nothing
else. Goals count conversions per step; they do not join steps per visitor, because Vizoalica keeps no
per-visitor data.

## Not in this release

Login flows, authenticated sites, comparing two crawls to find changes, funnel reports across steps, and a
crawler that runs without an assistant.
