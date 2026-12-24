---
title: 'Check an install'
description: 'Check from the command line that a Vizoalica backend is up and a website sends events, without opening the console.'
---

# Check an install

Four checks, each read-only. Replace `prod` with your environment name, and `<backend>` with its address, which `vizoalica env list` shows.

## 1. The backend is healthy

```sh
vizoalica deploy prod --status
```

It prints the backend's version, database schema and health. To check every environment you have on this computer, run `vizoalica env check`.

## 2. The Worker answers

```sh
curl -s https://<backend>/healthz
```

The reply contains `"ok":true`.

## 3. The script is served

```sh
curl -sI https://<backend>/vizoalica.js
```

The reply starts with `HTTP/2 200`. This is the file your script tag loads.

## 4. Your website sends events

Open a page that has the script tag, then choose **Check now** on the website's **Install** page in the console. Without the console, ask your assistant ("Is my website sending events?"): it calls `get_website_status` on the [MCP server](/operations/ai), which reports whether the website is set up and sending data.

If a check fails, see [troubleshooting](/operations/troubleshooting).
