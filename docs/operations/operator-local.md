# Start the console day to day

Start here when your backend is already set up. You added it once with `vizoalica env add`; if you run more
than one (`dev`, `prod`), each is listed. One command starts the console:

```sh
vizoalica env list        # what is configured, and whether each one works
vizoalica console         # from a source checkout: pnpm vizoalica env list, pnpm vizoalica console
```

With the npm package it opens `http://127.0.0.1:4318` (see [From the npm package](#from-the-npm-package)). From a
checkout it starts the private API and the web console beside it; open `http://127.0.0.1:5173` (or the URL Vite
prints). Keep the terminal open and press Ctrl+C once to stop both processes. Keep only one console
instance running. `pnpm vizoalica run` is an alias for the same command.

Backends are never added or removed inside the console. When none is usable (none added yet, a token that was
revoked, a wrong role, an unreachable Worker), the console opens a welcome page that says what is wrong
with each one and which `vizoalica env` command fixes it. With at least one usable environment it opens on
the one you used last; the picker in the top bar switches between them. See
[Run more than one backend](environments.md) for the file, the commands, and what is checked.

| Where the secret lives | In `environments.json`                            | What happens on a request                                                        |
| ---------------------- | ------------------------------------------------- | -------------------------------------------------------------------------------- |
| In the file            | `"secret": "…"` (mode `0600`)                     | The console calls the Worker directly                                            |
| In OneCLI              | `"secret": { "onecli": { workspace, agent, … } }` | A small helper started under `onecli run` for that environment makes the request |

The console itself is never started under OneCLI, so switching environments, or between the two ways of
holding a secret, needs no restart.

## From the npm package

If you installed the package with `npm install -g vizoalica`, there is no checkout and no separate web server.
`vizoalica console` starts the private API and serves the console itself on `http://127.0.0.1:4318`, opens
it in your browser, and stops on one Ctrl+C. Add your environments first with `vizoalica env add <name>`;
without any, it starts anyway and shows the welcome page explaining that. If the environments file can be
read by other users, or is damaged, the welcome page (and `vizoalica env list`) says so and prints the one
command that fixes it, and nothing from inside the file. Update with `npm update -g vizoalica`. `--no-open`
skips opening the browser. From a source checkout, `pnpm vizoalica console` also opens the browser; `--no-open` skips it.

## Check the mode and status

```sh
pnpm vizoalica status
```

This reports the credential mode, Worker hostname, configuration path and permissions, whether
ports 4318 and 5173 are occupied, and the public-health and authenticated-access results of the direct
operator credential. It never prints the configuration or a credential.
`pnpm vizoalica verify` runs only the authenticated check.

## Using the console

The console has two areas, shown as two groups in the left navigation.

- **Analytics** is for reading. It contains Overview, Pages, Actions, Events, Sources, Geography,
  Technology, and Traffic quality, and nothing in it can change or delete anything.
- **Manage** is for setting up. It contains Projects, Websites, and Health. Deleting or disabling
  something asks you to confirm by name, and deleting lives in a separate danger zone.

**Websites** is a list of cards, one per website. Open a card to reach that website's own page:
its origins, identifiers, status, and the actions **Edit**, **Install**, and **View analytics**,
with enable and disable in its Status card, and delete kept apart in a danger zone. **Edit** and **Add website** are
pages of their own with a back link, and they ask before you leave with unsaved changes.
**Install** asks how the website is deployed (GitHub → Cloudflare Pages, or paste a snippet),
lists the steps, and ends with **Check now**, which reads the last 24 hours of page views.

The project and website you are looking at are chosen once, in the bar under the header. That
choice, and the time range, follow you between screens and are remembered when you reload.

**Geography** shows countries by full name on a world map, a table of every country (sortable), and
totals by continent. Traffic through the Tor network or with no determinable location is labelled
as such.

To see states and provinces, open the website under **Manage** and select **Turn on state counts**
(the edit form has the same setting). Zoom the map to see a marker per place; hover or focus one for its
name, page views and rank. The table below lists the same values with bars. Each country lists its
10 leading places, however few visitors they have. See [privacy](privacy.md#location) and the
[audience attributes review](../privacy/audience-attributes-review.md).

**Pages** lists each page of your site with its views. A site that shows different screens without
loading a new address (fragment routes such as `#/pricing`, or a single-page app) is listed screen by
screen, and pages that differ only by an identifier are one row (`/orders/:id`).

**Actions** shows what visitors click, page by page: each row is a page and an action (a button or
link) with how many times it was used, by how many visitors, and how often per view of that page.
Choose a page to see everything visitors did on it, or an action to see every page it is used on.
The selection is kept in the address, so you can bookmark it or send it to another console user.
Actions appear for websites whose SDK file is version 0.6 or later. Nothing on this page changes a
setting.

**Events** reports the custom events a website sends with `vizoalica.track()`: each event with its
count and distinct visitors, a trend, the pages it was sent from, and, once you choose one event, the
most common values of its properties. Choose an event or a page to narrow it; the selection is kept in
the address. It needs the current backend (`vizoalica deploy <name> --update`), and only events received
after the update are counted. See [Custom events](custom-events.md).

**Campaigns** reports which tagged links brought visitors: page views and visitors by `utm_source`, `utm_medium`
and `utm_campaign`, the share of all page views that came from a tagged link, a trend, and the top combinations.
Choose a source, medium or campaign to narrow it; the selection is kept in the address. It needs the current
backend, and only page views received after the update are counted. See [Campaigns](campaigns.md).

**Rage clicks** lists the buttons and links that visitors click repeatedly in quick succession (3 or more clicks
within a second): bursts over time and, per control, its page, bursts, all clicks, and bursts per click. It needs
the current backend (`vizoalica deploy <name> --update`), and only bursts received after the update are counted.
See [Rage clicks](rage-clicks.md).

A website's page has a **Your own visits** card: how many addresses it excludes, how many events that dropped in
the last 30 days, and a link to change the list on the Edit page. See
[Exclude your own visits](internal-traffic.md).

The complete country list, and lists of more than ten pages or sources, need the current backend.
After updating Vizoalica, update the backend (`vizoalica deploy <name> --update`). Until then the console
still works and shows the top ten with the rest grouped as "Other".

## Never switch modes casually

Do not switch modes merely by changing the startup command or editing the JSON file. Intentionally
recreate the configuration with the setup guide for the new mode
([without OneCLI](local-analytics.md), [with OneCLI](onecli.md)), using its explicit replacement
option where documented. Then start with `pnpm vizoalica console` as usual.

See [troubleshooting](troubleshooting.md) when status or startup fails.
