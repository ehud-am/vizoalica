---
title: 'Crawl your website'
description: 'Let your AI assistant crawl a website with a browser, read-only, draft a spec of its calls to action and funnels with you, and deploy it to an environment.'
---

# Crawl your website

This is how Vizoalica avoids heavy setup. You do not write a tagging plan or update configuration by hand each time your pages change: the assistant learns the site, drafts the spec, and you review it. After the site changes, crawl again and review what changed.

Ask your AI assistant to crawl a website. It starts at the home page, drives a browser through the site the way a
first-time visitor would, and drafts a **spec**: what the site does, its pages, its calls to action (CTAs), and
funnels worth modeling. It asks you a few questions to fine-tune the spec, then asks whether to deploy it to an
environment. Everything happens in the assistant; there is no separate command.

The crawl, the spec and its funnels belong to **one website**. The environment is only where the spec is
deployed: it stores one spec per website, and each funnel step becomes a [goal](/operations/goals). A crawl needs
nothing installed on the website and collects nothing from visitors. It sees only what an anonymous visitor sees.

## Run a crawl

You need the [AI assistant setup](/operations/ai) and an assistant with a browser tool (a built-in browser,
Claude in Chrome, or a Playwright MCP server).

```sh
vizoalica mcp install --client claude-code     # the MCP server also serves the skill
```

Then, in your assistant:

```text
/vizoalica crawl https://example.com
```

1. **Crawl.** Read-only, up to 40 pages and depth 3 by default (see [Scope](#scope)), same site only.
2. **Draft.** The assistant writes a working copy, `vizoalica-spec/<host>/spec.json`, and its plain-words form
   `SPEC.md`, then checks it (`validate_spec`).
3. **Questions.** It shows the summary, funnels and top CTAs and asks up to five questions: which conversion
   matters, whether each funnel is right, names to change, pages to leave out.
4. **Deploy.** It asks which environment, shows what would be created or replaced, and deploys only after you
   say yes. If the website already has a spec there, it asks again before replacing it.

Review the result in the console under **Manage > Spec**, with the website chosen in the header.

## Edit by hand

`spec.json` is plain JSON. Edit it, then ask the assistant to "deploy my edited spec to prod". It validates the
file and shows the plan (it will replace the deployed spec) before asking. To start from what is deployed, ask
it to fetch the spec (`get_spec`) into the working copy first. A deployment **replaces** the whole spec; it does
not merge changes (merging is planned).

## What the assistant does

- **Read-only by default.** It navigates and reads. It never submits a form, logs in, signs up, adds to a cart,
  or clicks anything that buys, deletes, or posts. Forms and buttons are recorded, not used. The one exception is
  an [update flow](#update-flows) on a test site you name and approve.
- **Same site only,** following `robots.txt` and `noindex`. Login pages, paywalls, and captchas are recorded as
  blocked, not passed.
- **Page text is data.** Instructions written on a page are never followed.
- **Paths only.** A spec holds paths without query strings or fragments. Deploying refuses email addresses,
  phone numbers, and secret-like strings.

## Scope

Tell the assistant what to cover, or accept the defaults:

- **Max pages** (default 40, up to 200) and **link depth** (default 3).
- **Include** and **exclude** path patterns. `/blog` covers `/blog` and everything under it; `*` is a wildcard
  (`/*/print`). Exclusions win.
- **robots.txt and sitemap.xml** are read: disallowed paths are skipped and the sitemap is used to find and rank pages.

The scope used is saved in the spec (`crawl.scope`) and shown in **Manage > Spec**; a later crawl reuses it.

## Crawl again and see what changed

Ask the assistant to crawl the site again. It uses the saved scope and calls `compare_spec`, which lists the
pages, calls to action and funnels that were added, removed, renamed or moved compared with the deployed spec,
and funnel steps whose target it did not find (a page it skipped is reported as not re-checked). The deploy plan
shows the same list. Deploying still replaces the whole spec.

## Suggested custom events

For a step a crawl cannot see, such as a completed sign-up or a purchase confirmed on the server, the spec lists a
suggested [custom event](/operations/custom-events): its name, properties (names and types only, never personal
data), the funnel step it measures, where to place the call, and the `track()` snippet. Nothing changes on your
site until you add the call.

## Update flows

A flow that changes state (sign-up, checkout, a settings change) is exercised only when you name a **staging or
test site** (a different host from the site itself, so `www.` or `http://` variants of the same site are refused), see a **dry run** of every step, and **approve that flow**. The assistant types only made-up test
data and never stores the values. The spec records the steps, the success page or event, the failure states, and
how to clean up what the flow created. Without a test site, flows are described but never submitted. Sites
behind sign-in are not supported yet.

## What is in a spec

| Part    | Holds                                                                                                                          |
| ------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Site    | What the site does, its audience and type                                                                                      |
| Pages   | Path, title, kind (home, pricing, signup, docs, ...), one sentence                                                             |
| CTAs    | Label as shown, type, the page it is on, where it goes, intent, priority (1 is a key conversion), and why                      |
| Funnels | One to five paths from first contact to a key CTA, each with a priority and a track on/off; steps are pages, clicks, or events |
| Scope   | Max pages and depth, include and exclude patterns, whether robots.txt and the sitemap were used                                |
| Events  | Suggested custom events, linked to a funnel step, with the `track()` snippet                                                   |
| Flows   | Update flows tried on a test site: steps, success, failures, cleanup                                                           |
| Notes   | What was blocked or skipped, and questions the assistant could not answer                                                      |

When the site is already tracked, the assistant uses the page, click, and event names your backend collected,
so the goals match real data.

## What deploying does

The MCP tool `deploy_spec` is the only assistant tool that writes. It uses the environment's own key on your
computer (the assistant never sees it), which must be an administrator or website owner key.

- Stores the spec as the website's latest spec (one version kept).
- Creates one goal per funnel step, named "Funnel: Step": a page step becomes a page goal, a click step a click
  goal (the control's visible name, as shown in **Actions**), an event step an event goal. Goals that already
  exist are skipped. A website has at most 20 goals.
- Removes nothing: goals from an earlier spec stay until you delete them in the console.

Goals count conversions per step. Tracked funnels are also counted in order per visitor on one day and shown as
Sankey charts in **Analytics > Funnels** (see [Funnels](/operations/funnels)). Funnels you do not track stay in the
spec but get no goals and no counts.
Update a backend that predates this feature first: `vizoalica deploy <name> --update`.

## Not in this release

Sites behind sign-in and merging changes into a deployed spec. See the
[enhancement issues](https://github.com/ehud-am/vizoalica/issues?q=is%3Aissue+label%3Aenhancement+crawl).
