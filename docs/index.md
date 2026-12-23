---
layout: home
title: 'Vizoalica — web analytics for the AI age'
titleTemplate: false
description: 'Free, open-source web analytics for the AI age. Your AI assistant learns your site, models its goals and funnels, and answers from your own data, in your own Cloudflare account.'
hero:
  name: Vizoalica
  text: Web analytics for the AI age
  tagline: Your AI assistant learns your site, models its goals and funnels, and answers from your own data. Free, open source, and running in your own Cloudflare account.
  image:
    light: /brand/vizoalica-mark.svg
    dark: /brand/vizoalica-mark-dark.svg
    alt: ''
  actions:
    - theme: brand
      text: Get started
      link: /get-started
    - theme: alt
      text: Take the tour
      link: /tour
    - theme: alt
      text: Live demo site
      link: https://example.vizoalica.dev
    - theme: alt
      text: View on GitHub
      link: https://github.com/ehud-am/vizoalica
    - theme: alt
      text: View on npm
      link: https://www.npmjs.com/package/vizoalica
features:
  - title: Ask your AI assistant
    details: A local, read-only MCP server and skill for Claude Code, Claude Desktop, Codex, and Cursor. One command, <code>vizoalica mcp install</code>, sets it up, and every answer names the environment it came from. <a href="/operations/ai">How it works</a>.
  - title: It models your website
    details: Ask your assistant to crawl your site with <code>/vizoalica crawl</code>. It browses read-only, drafts what the site does, its key calls to action, and funnels to model, asks you a few questions, and deploys the spec to an environment after you confirm. <a href="/operations/crawl">How crawling works</a>.
  - title: Your data, your account
    details: Vizoalica runs on Cloudflare Workers, D1, and R2 in your own account. There is no hosted service between you and your visitors’ data.
  - title: One script tag, no cookies
    details: Add one tag to any site, including GitHub Pages, Netlify, and WordPress. Nothing is stored in visitors’ browsers, and unique visitors are counted with an identifier that changes every day. It never collects form values, page text, or session replay.
  - title: A few commands to install
    details: <code>npm install -g vizoalica</code>, then <code>vizoalica env add prod</code> deploys the backend to your Cloudflare account, explaining each question, and <code>vizoalica console</code> opens the console.
  - title: A console that stays local
    details: The console runs on demand on your computer. Its browser never holds a remote credential, and there is a clear line between viewing analytics and managing setup.
  - title: Open standards
    details: CloudEvents batches, JSON Schema validation, the Model Context Protocol, and optional short-lived signed (JWT/JOSE) ingest tokens, under the MIT license.
  - title: Made to be read by people and agents
    details: Plain Markdown guides and an <a href="/llms.txt">llms.txt</a>, so coding agents can help you set it up.
---

## Why Vizoalica

<div class="promo-steps">
  <div><strong>Born in the AI age</strong>No tagging plan to write, no dashboards to build by hand. Your assistant crawls the site read-only, learns its pages, calls to action, and how they connect, and drafts a spec of events, goals, and funnels with you. You confirm, it deploys. When the site changes, crawl again and review what changed. <a href="/operations/crawl">How crawling works</a></div>
  <div><strong>Really free</strong>MIT licensed, with no paid or enterprise edition, and no per-site, per-event, or per-seat fee from Vizoalica.</div>
  <div><strong>As private as it gets</strong>The data is yours, not ours. It runs in your own Cloudflare account, with no Vizoalica-hosted service in between and nothing sent to us or to a third party.</div>
  <div><strong>Cost-effective</strong>No subscription. Cloudflare bills only the usage in your own account, and the platform is designed to keep writes per event low. <a href="/operations/cost-model">Cost model</a></div>
</div>

## See it answer

<McpDemoVideo />

## Set it up in three parts

A Vizoalica installation has three parts. Set them up in this order, because each one needs something the previous one produces.

<div class="promo-steps">
  <div><strong>1. Backend</strong>A Cloudflare Worker, database, and storage in your account that receive, filter, and store events. <a href="/operations/deploy">Create a backend</a></div>
  <div><strong>2. Console</strong>A local web app on an admin’s computer for projects, websites, and analytics. <a href="/operations/environments">Add it as an environment</a></div>
  <div><strong>3. Website</strong>Paste one script tag into your pages. Any host works. <a href="/operations/pages">Add a website</a></div>
</div>

## Try it

You need Node.js 22 or newer and a Cloudflare account. macOS and Linux are supported.

```sh
npm install -g vizoalica
vizoalica env add prod    # deploy a new backend for "prod", or connect one you already have
vizoalica console
```

`env add` asks one question at a time and explains each. Deploying creates a real backend in your Cloudflare account; you sign in to Cloudflare in your browser, and there is no secret to copy. Then add your website in the console and ask your assistant: `vizoalica mcp install --client claude-code`. Already have a backend, yours or a teammate's? Answer no to deploying and give its address, your role, and your access key. [Read the quick start](/get-started) or [see the console first](/tour), or explore the [live demo site](https://example.vizoalica.dev), which demonstrates every feature.

## Built in the open

Vizoalica is [open source under the MIT license](https://github.com/ehud-am/vizoalica/blob/main/LICENSE). Read how it handles data in the [privacy defaults](/operations/privacy), what it costs to run in the [cost model](/operations/cost-model), and what changed in the [release notes](/releases/v0.21.0).

## Help shape it

Vizoalica gets better when the people who run it say what would make it more useful. You do not need to write code.

<div class="promo-steps">
  <div><strong>Share an idea</strong>What is missing, or could be simpler? <a href="https://github.com/ehud-am/vizoalica/discussions/categories/ideas">Start a discussion</a></div>
  <div><strong>Report a problem</strong>Something broke or was confusing. <a href="https://github.com/ehud-am/vizoalica/issues/new/choose">Open an issue</a></div>
  <div><strong>Build with us</strong>Small tasks, docs fixes, and bigger features. <a href="/community">See how to get involved</a></div>
</div>
