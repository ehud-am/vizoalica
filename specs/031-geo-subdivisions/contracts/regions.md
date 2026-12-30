# Contract: state or province counts

## Setting

`regionsEnabled` (boolean, default false) on website create, update and list. Changing it needs the
same role as other website edits. Turning it off keeps earlier counts until they expire.

## Report

`GET .../regions/report` for one project, website and time range (at most 30 days). Returns
`RegionsReport`: `projectId`, `sourceId`, `startUtc`, `endUtc`, `enabled`, `topPlaces` (10), and
`countries`, each with `country`, `views` and `regions` (`region`, `views`). `region` is the ISO
3166-2 suffix, or `Other`. Counts cover every UTC day the range touches.

A backend without this route answers 404; without migration 0016 it answers 503.

The MCP tool `get_regions` returns the same figures. The event contract and browser SDK are unchanged.
