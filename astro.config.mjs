import { defineConfig } from 'astro/config';

// On GitHub Pages a project site is served from https://<user>.github.io/<repo>/,
// so every asset URL needs that subpath as its base. Override BASE_PATH to host
// the site at a domain root instead (e.g. BASE_PATH=/).
const base = process.env.BASE_PATH ?? '/calude-website-portfolio-/';

export default defineConfig({
  site: 'https://akshaiganesh.github.io',
  base,
  devToolbar: { enabled: false },
});
