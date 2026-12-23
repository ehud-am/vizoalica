<script setup lang="ts">
// Shown at the bottom of every page, including pages with a sidebar, where the theme's own footer is
// hidden. Keeps the links to the source and the npm package in one place.
import { withBase } from 'vitepress';
</script>

<template>
  <footer class="site-footer" aria-label="Site footer">
    <p>
      Released under the MIT License. Visitor data stays in your own Cloudflare account.
      <a :href="withBase('/community')">Ideas and contributions are welcome.</a>
    </p>
    <p>
      <a href="https://github.com/ehud-am/vizoalica">GitHub</a>
      <span aria-hidden="true"> · </span>
      <a href="https://www.npmjs.com/package/vizoalica">npm</a>
      <span aria-hidden="true"> · </span>
      <a :href="withBase('/releases/v0.21.1')">Changelog</a>
    </p>
  </footer>
</template>
