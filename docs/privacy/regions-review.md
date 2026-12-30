# Privacy review: visitors by state or province

Issue #143. Spec: `specs/031-geo-subdivisions/spec.md`.

| Question          | Answer                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------ |
| Source            | Cloudflare `regionCode`. No IP address, coordinates, city or postal code is stored.        |
| Default           | Off, per website. No backfill.                                                             |
| Open day          | One row per daily token, country and region. The token is a keyed hash that changes daily. |
| Released          | Places with at least 10 distinct tokens in one UTC day.                                    |
| Suppressed        | Smaller places and unknown locations are "Other".                                          |
| Subtraction guard | If "Other" has under 10 visitors, the smallest released place is folded into it.           |
| Deletion          | Tokens at rollup; any open rows older than two days even if the rollup fails.              |
| Excluded          | Bots, denied consent, Tor, unknown country.                                                |
| Retention         | As other aggregates. Removed with a deleted website.                                       |

## Residual risk

- The threshold applies per day. Summing days never reveals a place that was suppressed on a day.
- A released count of page views can reflect a few heavy users among the 10 or more visitors.
- "Other" across a range mixes small places and unknown locations by design.
