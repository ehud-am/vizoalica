---
title: 'Status and maintenance'
description: 'How often Vizoalica is released, what stability to expect from a 0.x version, how updates work, and where to get help.'
---

# Status and maintenance

Vizoalica is an open-source (MIT) hobby project, maintained in the open on [GitHub](https://github.com/ehud-am/vizoalica). It has no company behind it, no paid edition, and no service-level agreement.

- **Version.** It is a 0.x release. Commands, options, and the console can still change between versions, and the [changelog](/releases/v0.21.3) lists every change. Anything that breaks existing use is called out there.
- **Releases.** Patch and minor versions ship as changes are ready, with no fixed schedule. Each release is published to [npm](https://www.npmjs.com/package/vizoalica) and as a [GitHub Release](https://github.com/ehud-am/vizoalica/releases).
- **Updating.** `npm update -g vizoalica`, then `vizoalica deploy --update --all` for every backend. A release says when a backend update is needed. Your data and secrets are kept. See [database and Worker versions](/operations/schema-versions).
- **Security.** Dependencies and code are scanned on every change, and advisories are fixed in the next release. Report a vulnerability as described in [SECURITY.md](https://github.com/ehud-am/vizoalica/blob/main/SECURITY.md).
- **Support.** There is no guaranteed response time. Ask in [Discussions](https://github.com/ehud-am/vizoalica/discussions), or [open an issue](https://github.com/ehud-am/vizoalica/issues/new/choose). [SUPPORT.md](https://github.com/ehud-am/vizoalica/blob/main/SUPPORT.md) says where each kind of question goes.
- **Your data.** It stays in your own Cloudflare account, so it is yours whatever happens to the project.
