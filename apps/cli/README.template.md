# Vizoalica

Web analytics for the AI age. Free, open source, and running in your own Cloudflare account (Workers, D1, and R2):
your AI assistant learns your site, models its goals and funnels, and answers from your own data.

Website: <https://vizoalica.dev> · Source: <https://github.com/ehud-am/vizoalica>

<p align="center">
  <img src="https://raw.githubusercontent.com/ehud-am/vizoalica/main/docs/assets/mcp-answer.png" alt="Claude Code answering “Why did traffic to the blog drop?” with numbers from the Vizoalica MCP server: page views fell 34%, most likely because a newsletter referrer stopped" width="900">
</p>

<p align="center"><strong>Your assistant answers from your own data (fictional demo data).</strong></p>

<p align="center">
  <img src="https://raw.githubusercontent.com/ehud-am/vizoalica/main/docs/assets/console-overview-light.png" alt="The Vizoalica console overview: page views and unique visitors over time, top pages, referrers, and countries, on sample data" width="900">
</p>

<p align="center"><strong>The console, on your computer (sample data).</strong></p>

## Why Vizoalica

- **Born in the AI age.** No tagging plan to write, no dashboards to build by hand. Ask your assistant to crawl your site (`/vizoalica crawl <address>`). It browses read-only, learns your pages, calls to action, and how they connect, and drafts a spec of events, goals, and funnels with you. You confirm, it deploys. When the site changes, crawl again and review what changed. See [how crawling works](https://vizoalica.dev/operations/crawl).
- **Really free.** MIT licensed, with no paid or enterprise edition, and no per-site, per-event, or per-seat fee from Vizoalica.
- **As private as it gets.** The data is yours, not ours. Everything runs in your own Cloudflare account, with no Vizoalica-hosted service in between and nothing sent to us or to a third party. Cookieless, with no form values, typed text, or session replay.
- **Cost-effective.** No subscription. Cloudflare bills only the usage in your own account, and the platform is designed to keep writes per event low ([cost model](https://vizoalica.dev/operations/cost-model)).

## Install

You need Node.js 22 or newer on macOS or Linux, and a Cloudflare account.

```sh
npm install -g vizoalica
vizoalica doctor           # checks this computer is ready; changes nothing
vizoalica env add prod    # deploys a new backend for "prod", or connects one you already have
vizoalica console
```

`vizoalica env add` asks one question at a time and says what each is for. To deploy, it asks how to reach your
Cloudflare account: sign in in your browser (the default), or paste an API token with Workers Scripts: Edit,
D1: Edit, Workers R2 Storage: Edit, and Account Settings: Read (it links to a form with those filled in). It
creates a D1 database, an R2 bucket, and a Worker named `prod-vizoalica-…`. There is no secret to copy: the
admin key is saved for you in `~/.config/vizoalica/environments.json`, readable only by you. A website
with one script tag needs nothing else. Lost the secret? `vizoalica rotate prod admin` replaces it.

`vizoalica console` starts the console on your computer at <http://127.0.0.1:4318> and opens it in your browser,
on the environment you used last. If no environment works yet, it shows a welcome page that says what is wrong
and which `vizoalica env` command fixes it. Pick between environments (`dev`, `stage`, `prod`) from the top bar.

Press Ctrl+C once in the terminal to stop it.

## Crawl your website

Let an AI assistant with a browser read your website, read-only, and propose its calls to action and funnels. It
drafts a spec with you, then deploys it to an environment after you confirm. It all happens in the assistant:

```sh
vizoalica mcp install --client claude-code     # the MCP server also serves the skill; or: vizoalica skill install
```

```text
/vizoalica crawl https://example.com
```

Deploying replaces the website's spec in that environment (it asks first) and creates a goal for each funnel
step. Review it in the console under Manage > Spec. Details:
[vizoalica.dev/operations/crawl](https://vizoalica.dev/operations/crawl).

## Count views of a README

A GitHub or npm README cannot run the script tag. For pages like these, switch on the **pixel** for a website
(console: website → **Edit** → _Count views from pages that cannot run scripts_; update the backend first with
`vizoalica deploy <name> --update`), then add a Markdown image to the README, with its own `path`:

```md
![](https://<backend>/v1/pixel.gif?website=<website-key>&path=/readme)
```

It is off by default because an image request carries no origin, so anyone who knows the website key can forge
views: use a separate website for READMEs. GitHub and npm proxy images, so counts there are rough and unique
visitors cannot be told apart. Details: [vizoalica.dev/operations/pixel](https://vizoalica.dev/operations/pixel).

## Update and uninstall

```sh
npm update -g vizoalica       # update
npm uninstall -g vizoalica    # remove the program
```

Your settings live in `~/.config/vizoalica/`. They survive updates and are not removed by uninstalling. The list of
environments (`environments.json`, which you can also edit by hand) is readable only by you. Delete the folder to forget everything.

## Commands

| Command                                           | What it does                                                         |
| ------------------------------------------------- | -------------------------------------------------------------------- |
| `vizoalica doctor`                                | Check this computer is ready: Node.js, npm, Cloudflare access        |
| `vizoalica env add [name]`                        | Add an environment: deploy a new backend, or connect an existing one |
| `vizoalica env list`, `update`, `remove`, `check` | Show, change, forget, or verify environments                         |
| `vizoalica deploy <name> [--apply \| --update]`   | Create a backend on its own, or update it; `--update --all` does all |
| `vizoalica rotate <name> <secret>`                | Replace a secret: `admin`, `token`, `digest`, or `all`               |
| `vizoalica console`                               | Start the console (`--no-open` to skip opening the browser)          |
| `vizoalica mcp install --client <client>`         | Let Claude, Codex, or Cursor read your analytics and health          |
| `vizoalica skill install --client <client>`       | Teach Claude Code or Codex how Vizoalica works                       |
| `vizoalica deploy <env> --status`                 | Read the backend: version, schema, health                            |
| `vizoalica help`, `vizoalica --version`           | Show the commands, or the installed version                          |

Add `--verbose` to any command to see what it is doing, step by step. It never prints a secret or your answers,
so the output is safe to share in an issue. Without a terminal, every question has an option instead
(`vizoalica env` and `vizoalica deploy` list them).

The console only listens on your own computer (`127.0.0.1`). The command talks only to the Workers you add, and
to Cloudflare when you deploy or rotate; for those two it runs the pinned Wrangler with `npm exec`, which npm
downloads the first time.

## More

Guides, privacy notes, and the deployment steps are at <https://vizoalica.dev>. Report a problem or a question at
<https://github.com/ehud-am/vizoalica/issues>. MIT licensed.

<!-- readme-pixel:start -->
<!-- readme-pixel:end -->
