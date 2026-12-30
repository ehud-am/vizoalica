# Privacy review: visitors by state or province

Issue #143. Spec: `specs/031-geo-subdivisions/spec.md`.

| Question  | Answer                                                                                  |
| --------- | --------------------------------------------------------------------------------------- |
| Source    | Cloudflare `regionCode`. No IP address, coordinates, city or postal code is stored.     |
| Default   | Off, per website. No backfill.                                                          |
| Stored    | Page view totals per day, country and subdivision. No visitor token or identifier.      |
| Shown     | The 10 leading places per country over the selected range. The rest are "Other".        |
| Minimum   | None, by the owner's decision (2026-12-29). The earlier 10-visitor minimum was dropped. |
| Excluded  | Bots, denied consent, Tor, unknown country.                                             |
| Retention | As other aggregates. Removed with a deleted website.                                    |

## Residual risk

- A listed place can stand for one visitor. Combined with a narrow date range and other reports,
  this can point to a person on a low-traffic website. The website setting says so.
- "Other" limits the list length only. It is not a privacy protection.
