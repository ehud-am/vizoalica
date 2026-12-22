---
title: 'Funnels'
description: 'See how many visitors get through each step of a funnel, in order, and where they leave, as a Sankey chart. Counts only, no visitor is identified.'
---

# Funnels

A funnel is a short path toward a key action, such as pricing, then sign-up, then a confirmation. **Analytics >
Funnels** in the console shows each funnel as a Sankey chart: where visitors came from, how many reached each step,
and how many left after it. The assistant tool `get_funnels` reports the same counts.

Funnels come from the [site spec](/operations/crawl) deployed for a website. Each funnel has a **priority** (1 is the
conversion the site exists for) that orders the page and the report, and a **track** switch: a funnel with
`"track": false` stays in the spec but is not counted and gets no goals. Ask your assistant to change either and
deploy the spec again.

## What is counted

- Steps are counted **in order**. A visitor reaches step 3 only after step 2, and step 2 only after step 1.
- A visitor is followed **within one UTC day**. A visit that spans two days counts as two visitors.
- A step is a page view, a click (the control's visible name, as in **Actions**), or a custom event.
- **Entry channels** show where visitors who started the funnel came from: direct, a referring host, a campaign
  source, or another page of the same site. Channels with fewer than 3 visitors are merged into "Other".
- Counting starts when the spec with the funnel is deployed. Earlier visits are not counted.

## How it stays private

Following a visitor through steps needs a way to tell the day's visitors apart. Vizoalica uses a token made from the
same daily identifier as unique visitors: a keyed digest of a one-day salt. The salt is deleted after the day, so
nobody can link the token to a person or to another day. Tokens live in the database only for the current day; the
daily job turns them into counts and deletes them. No page, report, or assistant tool shows a token, and the browser
stores nothing. See the [privacy review](/privacy/funnels-review).

## Update the backend

Funnel reports need database schema 15. Update with `vizoalica deploy <name> --update`; the console says when a
backend is behind.
