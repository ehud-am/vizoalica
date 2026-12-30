<p align="center">
  <img src="docs/assets/vizoalica-logo.svg" alt="Vizoalica: self-hosted, privacy-first web and product analytics on Cloudflare" width="380">
</p>

<p align="center"><strong>Web analytics for the AI age. Free, open source, and running in your own Cloudflare account: your AI assistant learns your site, models its goals and funnels, and answers from your own data.</strong></p>

[![CI](https://github.com/ehud-am/vizoalica/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ehud-am/vizoalica/actions/workflows/ci.yml)
[![Website](https://img.shields.io/badge/website-vizoalica.dev-168bff)](https://vizoalica.dev)
[![Discussions](https://img.shields.io/badge/discussions-join%20in-8250df)](https://github.com/ehud-am/vizoalica/discussions)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D22-brightgreen)](https://nodejs.org)

**Documentation, a product tour, and a short video: [vizoalica.dev](https://vizoalica.dev).**

**Live demo of every feature: [example.vizoalica.dev](https://example.vizoalica.dev).**

<p align="center">
  <img src="docs/assets/mcp-answer.png" alt="Claude Code answering “Why did traffic to the blog drop?” with numbers from the Vizoalica MCP server: page views fell 34%, most likely because a newsletter referrer stopped" width="900">
</p>

<p align="center"><strong>Your assistant answers from your own data (fictional demo data).</strong></p>

<p align="center">
  <img src="docs/assets/console-overview-light.png" alt="The Vizoalica console overview: page views and unique visitors over time, top pages, referrers, and countries, on sample data" width="900">
</p>

<p align="center"><strong>The console, on your computer (sample data).</strong></p>

**Vizoalica** is an open-source (MIT) web and product analytics platform that you host yourself on
Cloudflare Workers, D1, and R2. One script tag on your site sends privacy-filtered page views, clicks,
and custom events to your own backend. A local console shows traffic over time, top pages, actions, rage
clicks, referrers, campaigns, goals, funnels, countries, states and provinces (opt-in), browsers, and devices, and a local MCP server lets
your AI assistant answer questions from the same data. Visitor data stays in your own Cloudflare account.

## Why Vizoalica

- **Born in the AI age.** No tagging plan to write, no dashboards to build by hand. Ask your assistant to crawl your site (`/vizoalica crawl <address>`). It browses read-only, learns your pages, calls to action, and how they connect, and drafts a spec of events, goals, and funnels with you. You confirm, it deploys. When the site changes, crawl again and review what changed. See [how crawling works](docs/operations/crawl.md).
- **Really free.** MIT licensed, with no paid or enterprise edition, and no per-site, per-event, or per-seat fee from Vizoalica.
- **As private as it gets.** The data is yours, not ours. Everything runs in your own Cloudflare account, with no Vizoalica-hosted service in between and nothing sent to us or to a third party. Cookieless, with no form values, typed text, or session replay.
- **Cost-effective.** No subscription. Cloudflare bills only the usage in your own account, and the platform is designed to keep writes per event low ([cost model](docs/operations/cost-model.md)).

## At a glance

<p align="center">
  <img src="docs/assets/at-a-glance.svg" alt="Many websites send privacy-filtered events to a backend in your Cloudflare account (R2 and D1); consoles and AI assistants (through a local MCP server) read the results" width="900">
</p>

- **Crawl your website:** `/vizoalica crawl <address>` has your assistant browse your site, read-only, draft a spec of its calls to action and funnels with you, and deploy it to an environment after you confirm. See [Crawl your website](docs/operations/crawl.md).
- **Ask your AI assistant:** a local, read-only MCP server and skill for Claude Code, Claude Desktop, Codex, and Cursor ("How did my websites do last week?"). See [Use Vizoalica with AI](docs/operations/ai.md).
- **Install on a website:** one script tag, on any host. Nothing is stored in visitors' browsers: no cookies, no local storage. (Only if you opt your own browser out of being counted, with `?vizoalica_ignore=1`, does it store one value on your own device.)
- **No-script pages:** an optional 1x1 image counts views of a README or any page that cannot run the script. See [Count views of a README](docs/operations/pixel.md).
- **Runs on:** Cloudflare Workers (event ingestion and admin API), D1 (aggregates), and R2 (raw event batches), all in your account.
- **Collects:** page views (each screen of a single-page site, with identifiers such as `/orders/8841` grouped as `/orders/:id`), clicks on buttons and links as **actions** (and a count of rage clicks, bursts of rapid clicks on one control), custom events, the UTM source, medium and campaign of the landing address, goal conversions, funnel steps (counted per visitor per day, with a daily-rotating identifier), and page-grouping rules you define (definitions and counts only), with URLs, referrers, and properties minimised before delivery. It never collects form values, typed text, page text, click positions, or session replay, and it records the consent state on every event.
- **Standards:** CloudEvents batches, JSON Schema validation, and optional short-lived signed (JWT/JOSE) ingest tokens.
- **Setup:** `npm install -g vizoalica`, `vizoalica env add prod` (deploys the backend to your Cloudflare account, explaining each question), then `vizoalica console`. You need Node.js 22 or newer and a Cloudflare account. macOS and Linux are supported; Windows is not yet.
- **License:** MIT.

## Deployment in four steps

Set these up in order, because each step needs something the previous one produces.

<p align="center">
  <img src="docs/assets/deploy-steps.svg" alt="Step 1: install the vizoalica cli on one admin machine. Step 2: create your backend, or connect to one that already exists, then open the console. Step 3: add websites in the console and paste one script tag into your pages. Step 4: verify everything works." width="900">
</p>

The three parts you end up with:

| Order | Part         | Runs on                             | What it does                                                                                             | Set up with                                          |
| ----- | ------------ | ----------------------------------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| 1     | **Console**  | An admin's computer, only on demand | A local web app for projects, websites, and analytics. Its browser never holds a remote credential.      | `npm install -g vizoalica`, then `vizoalica console` |
| 2     | **Backend**  | Your Cloudflare account             | Serves the script, receives event batches, filters them, and stores raw events (R2) and aggregates (D1). | `vizoalica deploy <name> --apply`                    |
| 3     | **Websites** | Wherever each site is hosted        | One script tag. Optionally, a small token endpoint for signed events.                                    | The console's **Websites** panel                     |

The backend has three secrets, and none of them is ever in browser code. `vizoalica env add` saves the first for
you and shows none of them:

| Secret                              | Held by                                                    | You need it to…                          |
| ----------------------------------- | ---------------------------------------------------------- | ---------------------------------------- |
| `VIZOALICA_ADMIN_SECRET`            | The Worker and each admin's console                        | Connect another computer as a console    |
| `VIZOALICA_TOKEN_SECRET`            | The Worker and your website's token endpoint (server side) | Set up a website that uses signed tokens |
| `VIZOALICA_ANALYTICS_DIGEST_SECRET` | The Worker only                                            | Nothing                                  |

## Step 1: Install the vizoalica cli

You need Node.js 22 or newer on macOS or Linux (on Windows, use WSL), and a Cloudflare account. No source
checkout is required.

```sh
npm install -g vizoalica
vizoalica doctor      # checks this computer is ready; changes nothing
vizoalica help
```

New to the terms? See the [glossary](docs/get-started.md#the-five-terms).

Update with `npm update -g vizoalica`; remove with `npm uninstall -g vizoalica`. Your settings stay in
`~/.config/vizoalica/`.

**Something not working?** Add `--verbose` to any command (for example `vizoalica deploy prod --apply --verbose`).
It prints, with timings, what the command is doing: the files and settings it uses, each question it asks, each
request it makes, and each Wrangler step with its output. It never prints a secret, a credential, or your
answers, so the output is safe to paste into an issue.

## Step 2: Create your backend

One command creates your backend in your Cloudflare account and saves it on this computer:

```sh
vizoalica env add prod
```

Have R2 enabled on your Cloudflare account. The command asks one question at a time and explains each. Say
**yes** to deploying; it then asks how to reach your Cloudflare account: sign in in your browser (the default),
or paste an API token with **Workers Scripts: Edit, D1: Edit, Workers R2 Storage: Edit, and Account Settings:
Read** (it links to a form with those filled in). It creates a D1 database, an R2 bucket, and
a Worker named `prod-vizoalica-…`, then checks that they work. It never changes or deletes anything that already
exists, and Ctrl-C stops without changing anything. Add `--verbose` to see each step.

**There is no secret to copy.** The admin key is saved in `~/.config/vizoalica/environments.json`,
readable only by you, and never printed. The token secret is needed only by websites that require signed
tokens; get it when you first need it with `vizoalica rotate prod token`. Setting this up with an AI coding
agent? Run this step yourself, so your Cloudflare API token does not pass through an agent conversation.

To script it, give the answers as options; a script needs no terminal. (A token is needed here, because the
browser sign-in needs a person.)

```sh
export CLOUDFLARE_API_TOKEN=...
vizoalica env add prod --deploy --yes
```

Deploying is also a command of its own (`vizoalica deploy prod` shows the plan, `--apply` creates it, and
`--update` brings it to the installed version). See [Create a backend](docs/operations/deploy.md).

**Then open the console:**

```sh
vizoalica console
```

It starts the console on your computer at `http://127.0.0.1:4318` and opens it in your browser. If something is
not set up yet, a welcome page says what is wrong and which command fixes it. The console does not deploy or
update a backend; update one with `vizoalica deploy <name> --update`.

**More than one backend, or someone else's.** Say **no** to deploying to connect to a backend that already
exists, with the access key you were given. Run `vizoalica env add` once per name to keep `dev` and `prod` side
by side; a picker in the console switches between them. See
[Run more than one backend](docs/operations/environments.md) and [Access keys](docs/operations/share.md).
To keep secrets in a vault instead of a file, see [OneCLI](docs/operations/onecli.md).

Returning operators: [Start the console day to day](docs/operations/operator-local.md).

## Step 3: add your websites

In the console, pick your project at the top, open **Websites**, and choose **Add website**. Enter the
site's address and a name. Saving takes you to that website's **Install** page, which shows **one script tag** to paste into your pages:

```html
<script
  defer
  src="https://prod-vizoalica.<you>.workers.dev/vizoalica.js"
  data-source="<website key>"
  data-token-url="none"
></script>
```

Your backend serves the script, and it accepts events only from the addresses you entered for the
website. Any host works: GitHub Pages, Netlify, WordPress, or plain HTML. Nothing is stored in your
visitors' browsers; unique visitors are counted with an identifier that changes every day (see
[privacy defaults](#privacy-defaults)).

**Signed tokens (optional).** Turn on **Require a signed token from my site’s server** for a website whose server can run a
small function, so fake events are harder to send. The Install page then offers two paths:
**GitHub → Cloudflare Pages** (a generated workflow deploys your site with Vizoalica's
**dynamic configuration** and token endpoint) or **Paste a snippet** (a **static snippet**, with an
SDK file and token endpoint you host). The token endpoint needs `VIZOALICA_TOKEN_SECRET`; get it with
`vizoalica rotate <backend> token` the first time. The values in either snippet are public browser configuration,
not secrets.

Full guide: **[docs/operations/pages.md](docs/operations/pages.md)**; SDK reference:
[docs/operations/browser-sdk.md](docs/operations/browser-sdk.md).

## Count views of a README

A GitHub or npm README cannot run the script tag. For pages like these, switch on the **pixel** for a website
(console: website → **Edit** → _Count views from pages that cannot run scripts_; update the backend first with
`vizoalica deploy <name> --update`), then add a Markdown image to the README, with its own `path`:

```md
![](https://<backend>/v1/pixel.gif?website=<website-key>&path=/readme)
```

It is off by default because an image request carries no origin, so anyone who knows the website key can forge
views: use a separate website for READMEs. GitHub and npm proxy images, so counts there are rough and unique
visitors cannot be told apart. Details: [docs/operations/pixel.md](docs/operations/pixel.md).

## Step 4: verify it works

Open your site, then choose **Check now** on the website's Install page to see the page views arrive. Without the console, [check from the command line](docs/operations/verify.md). Want to see the console with data before your own site is connected? From a source
checkout, `pnpm vizoalica demo --env <name>` adds sample page views for a make-believe website
(`pnpm vizoalica demo --env <name> --remove` deletes them).

If a step fails, see [troubleshooting](docs/operations/troubleshooting.md) and resume at that step. A
signed-token website whose events are rejected with `invalid_signature` has a different
`VIZOALICA_TOKEN_SECRET` from its Worker.

## Ask an AI assistant

Let Claude, Codex, or Cursor answer questions about your analytics and the health of your backends, read-only:

```sh
vizoalica mcp install --client claude-code      # or claude-desktop, codex, cursor
```

The MCP server also serves the Vizoalica skill, so clients that support skills over MCP need no second install.
For other clients, run `vizoalica skill install --client claude-code` (or `codex`).

The MCP server runs on your computer, works on every environment you have, names the environment in every
answer, and never hands a secret to the AI client. See [Use Vizoalica with AI](docs/operations/ai.md).

## Crawl your website

Let an assistant with a browser read your site and propose the calls to action and funnels to model. All of it
happens in the assistant (the MCP server and skill above); there is no separate command:

```text
/vizoalica crawl https://example.com
```

The assistant crawls read-only, drafts the site's spec, asks a few questions to fine-tune it, then asks whether
to deploy it to an environment. Deploying replaces that website's spec in the environment (it asks first) and
creates a goal for each funnel step. Review it in the console under **Manage > Spec**. You can edit the spec
file by hand and ask the assistant to deploy it again. See [Crawl your website](docs/operations/crawl.md).

## For contributors: build from source

You do not need this to use Vizoalica. It is for contributors and for anyone who deploys a reviewed tag
or commit from source. You need Node.js 22 or newer, Git, and Corepack, which supplies the pinned pnpm
(9.15.4). The commands below, and the `pnpm vizoalica <command>` entry point in a checkout, are for that
path only.

```sh
git clone https://github.com/ehud-am/vizoalica.git && cd vizoalica
git checkout YOUR_APPROVED_TAG_OR_COMMIT      # deploy a reviewed tag or commit, not a moving branch
corepack enable && corepack prepare pnpm@9.15.4 --activate
pnpm install --frozen-lockfile
pnpm build                                    # compiles every workspace package and the console
pnpm browser-sdk:build                        # script-tag bundles for a website (optional)
```

- **Backend:** Wrangler bundles the Worker from source when you deploy, so there is nothing to
  publish by hand.
- **Console:** `pnpm vizoalica console` runs it from the checkout. Nothing is installed system-wide.
- **Website:** the Worker serves the SDK at `/vizoalica.js`. For a signed-token website that hosts
  its own copy, `pnpm browser-sdk:build` writes `packages/browser-sdk/dist/vizoalica.js` and
  `vizoalica-loader.js`. The same build refreshes the Worker's copy in
  `apps/ingest-worker/src/generated/`.

To check a checkout, run `pnpm validate` (type check and all tests), plus `pnpm lint` and
`pnpm format:check`. `pnpm test:e2e` runs the Chromium responsive and accessibility scenarios and
`pnpm coverage` enforces the coverage gates. Prefer the manual, step-by-step install, for example
under an approval process? It is documented in full in the
[backend guide](docs/operations/cloudflare.md#manual-install).

Releases, pushes, tags, and builds never deploy your Worker: an operator does, with
`vizoalica deploy` ([guide](docs/operations/deploy.md)) or from a chosen checkout with the
[backend guide](docs/operations/cloudflare.md). A Git-connected **website** may deploy on
its own push; the [website guide](docs/operations/pages.md) explains the difference.

## Privacy defaults

Vizoalica avoids collecting sensitive information by default:

- nothing stored in the visitor's browser: no cookies or local storage (the optional `?vizoalica_ignore=1` switch writes one value to your own browser, only when you open a link asking for it). Unique visitors are counted
  by the backend with a daily-rotating identifier whose daily salt is deleted after the day ends;
- no raw form values;
- no passwords, payment data, API keys, cookies, or auth headers;
- no raw URL query values;
- no page text, DOM snapshots, heatmaps, or session replay;
- custom properties are filtered by name, type, count, and value length.

Client-side filtering is a convenience, not a trust boundary: the backend also rejects
sensitive-looking payloads before persistence. See [privacy operations](docs/operations/privacy.md).

No custom domain, paid Workers subscription, hosted dashboard, or always-on local process is
required for a small test. Review current Cloudflare pricing and configure retention and usage
alerts; included usage is not a guaranteed spending cap. See the
[cost model](docs/operations/cost-model.md).

## Architecture

```text
Website
  └─ One script tag: the browser SDK, served by your Worker
      ├─ builds CloudEvents JSON events
      ├─ redacts URL, query, and referrer data; stores nothing in visitors' browsers
      ├─ queues events in memory with bounded size
      ├─ optionally obtains a short-lived ingest token from the website's own server
      └─ sends non-blocking event batches

Cloudflare Worker
  ├─ /vizoalica.js, /healthz, /v1/events:batch, /v1/admin/*
  ├─ origin authorization, and token verification for signed-token websites
  ├─ daily-rotating visitor identifier (salt deleted after each day)
  ├─ CloudEvents + JSON Schema validation, event-age and token checks
  ├─ quota and payload-size enforcement, backend privacy guard
  └─ safe metrics and logging

Storage
  ├─ R2: immutable raw JSON event batches
  └─ D1: projects, websites, quotas, audit, and bounded daily/hourly/minute aggregates

Your computer (on demand)
  ├─ React console → loopback API → Worker administration and aggregates
  └─ AI assistant → local MCP server (read-only; deploys a reviewed spec only after you confirm) → the same aggregates
```

Open standards in use: [CloudEvents](https://cloudevents.io/) envelopes and batches,
[JSON Schema](https://json-schema.org/) validation, optional short-lived JWT/JOSE-compatible ingest
tokens, the [Model Context Protocol](https://modelcontextprotocol.io/), and an explicit consent state
on every event.

## Get involved

Vizoalica is built in the open, and it gets better when the people who run it help shape it. You
do not need to write code.

- **Share an idea, or ask a question:** [start a discussion](https://github.com/ehud-am/vizoalica/discussions). What would make Vizoalica more useful to you?
- **Something broke or was confusing:** [open an issue](https://github.com/ehud-am/vizoalica/issues/new/choose). A bug report, a docs problem, or a specific request.
- **Show how you run it:** post in [Show and tell](https://github.com/ehud-am/vizoalica/discussions/categories/show-and-tell).
- **Help build it:** pick a [`good first issue`](https://github.com/ehud-am/vizoalica/labels/good%20first%20issue) or a [`help wanted`](https://github.com/ehud-am/vizoalica/labels/help%20wanted) issue, or fix a page with the **Edit this page on GitHub** link on [vizoalica.dev](https://vizoalica.dev/community).

[CONTRIBUTING.md](CONTRIBUTING.md) explains how to propose a bigger change and what the project
holds to (privacy-minimal, self-hosted, easy to audit). Everyone taking part follows the
[code of conduct](CODE_OF_CONDUCT.md), and [SUPPORT.md](SUPPORT.md) says where each kind of question
goes.

## Documentation

| Topic                                                              | Guide                                                                                          |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| Create a backend, and replace its secrets (`deploy`, `rotate`)     | [Create a backend](docs/operations/deploy.md)                                                  |
| Environments and `vizoalica env`                                   | [Environments](docs/operations/environments.md)                                                |
| Ask Claude, Codex, or Cursor about your analytics (MCP and skill)  | [Use Vizoalica with AI](docs/operations/ai.md)                                                 |
| Let an assistant crawl your website and propose funnels            | [Crawl your website](docs/operations/crawl.md)                                                 |
| Deploy, update, and maintain the backend from a source checkout    | [Cloudflare backend](docs/operations/cloudflare.md)                                            |
| Console from a checkout, private credential file                   | [Without OneCLI](docs/operations/local-analytics.md)                                           |
| Console, OneCLI-managed credential                                 | [With OneCLI](docs/operations/onecli.md)                                                       |
| Daily console startup and mode check                               | [Start the console](docs/operations/operator-local.md)                                         |
| Using the console: Analytics and Manage                            | [Using the console](docs/operations/operator-local.md#using-the-console)                       |
| Register, deploy, verify, and remove a website                     | [Website activation](docs/operations/pages.md)                                                 |
| Browser SDK reference                                              | [Browser SDK](docs/operations/browser-sdk.md)                                                  |
| What is collected and what is not                                  | [Privacy](docs/operations/privacy.md)                                                          |
| Which location data is kept, and why                               | [Audience attributes review](docs/privacy/audience-attributes-review.md)                       |
| What an owner or analyst key can see, and its environment boundary | [Access keys review](docs/privacy/access-keys-review.md)                                       |
| D1 and R2 cost and capacity                                        | [Cost model](docs/operations/cost-model.md)                                                    |
| Publishing the documentation site (vizoalica.dev)                  | [Publishing this site](docs/operations/docs-site.md)                                           |
| Check an install works, from the command line                      | [Check an install](docs/operations/verify.md)                                                  |
| Something failed                                                   | [Troubleshooting](docs/operations/troubleshooting.md)                                          |
| Release cadence, support, and stability                            | [Status and maintenance](docs/status.md)                                                       |
| Publishing a release, and making the repository public             | [Releases](docs/operations/releases.md), [public checklist](docs/operations/public-release.md) |
| Getting involved, and where to ask                                 | [Get involved](docs/community.md), [Support](SUPPORT.md)                                       |
| Vulnerability reports, contributing, brand                         | [Security](SECURITY.md), [Contributing](CONTRIBUTING.md), [Brand](docs/brand.md)               |

Vizoalica is released under the [MIT License](LICENSE).

<!-- readme-pixel:start -->

![](https://prod-worker.vizoalica.dev/v1/pixel.gif?website=546ad4fe-0a95-45af-8dce-f8a4aac8ab1a&path=/readme)

<!-- readme-pixel:end -->
