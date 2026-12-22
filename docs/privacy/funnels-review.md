# Funnels: privacy review

**Status**: Recorded 2026-12-22 for the funnels release. This is the review the constitution requires before any new data
field is accepted. It covers the daily funnel token and the counts built from it.

## Decisions

| Data                                                                            | Decision | Purpose                                                      | Retention                                                                                                                      | Access boundary                                                        | Re-identification risk                                                                                                                                               |
| ------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Funnel token** (`funnel_progress`: token, funnel, step reached, day, channel) | Approved | Follow one visitor through the steps of a funnel for one day | Until the next daily job after the day ends (at most about 27 hours): it rolls finished days into counts and deletes the rows. | Worker only. No route, report, or assistant tool returns it.           | Low. A keyed digest (first 16 hex characters) of the daily visitor identifier. The salt behind it is deleted after the day, so it cannot be tied to a person or day. |
| **Funnel counts** (`funnel_daily`: funnel, day, channel, step, visitors)        | Approved | Report how many visitors reached each step                   | 32 days, like the other counts                                                                                                 | As the other reports: admin and website owners in scope, analysts read | Low. Counts only. Entry channels under 3 visitors are merged into "Other" at report time.                                                                            |
| **Funnel definition** (in the deployed spec)                                    | Approved | Which steps to follow                                        | Until replaced or the website is deleted                                                                                       | As the spec                                                            | None. Typed by the website owner or drafted by their assistant, never taken from a visitor.                                                                          |

## Rules that hold

1. **No cookie, no browser storage, no new field in events.** The token is computed in the Worker.
2. **Tokens are same-day only.** Finished days' tokens are turned into counts and deleted by the daily job (the salt that made them unlinkable is deleted in the same run); a visit on another day is a new
   visitor.
3. **Only tracked funnels create tokens.** A website with no deployed funnels, or a funnel with `track: false`, stores
   nothing.
4. **Counts only leave the database.** Reports contain visitors per step and channel; never a token.
5. **Small channels are merged.** An entry channel with fewer than 3 visitors appears as "Other".
6. **Purged with the website.** Both tables are removed when the website or project is purged.

## Known limits

- Journeys across days are not linked, by design.
- A channel is a referring host or a campaign source; it can still be specific on a very small site.
- Steps advance in the order requests arrive. The browser script sends clicks in a separate request from page views and custom events, so a step that arrives before the one it follows is not counted for that visitor and day. Counts are lower bounds.
- Visits with denied consent and bot traffic create no token.
