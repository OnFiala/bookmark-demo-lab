# bookmark-demo-lab

Daily X-bookmark demos for ofops/Bruce Demo Lab pilot.

## Pilot demo: Focus Lab — Flash Focus

Inspiration: [Greg Isenberg prompt #9](https://x.com/gregisenberg/status/2095854071580156338) — a game people would actually play for ~5 minutes as a lead magnet.

**Fake product:** Focus Lab, a one-person operator toolkit.  
**Mechanic:** wait for the target flash, tap as fast as you can. Early tap or timeout = miss. 12 rounds, 3 lives, streak scoring.  
**Lead capture:** email form after game over (client-side `localStorage` only).  
**Share hook:** screenshot-ready score card + copyable score line.

No API keys. No paid APIs. No backend.

### Local

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`).

### Build (Pages / Workers output)

```bash
npm run build
```

Static files land in `dist/`. Preview that folder locally:

```bash
npm run preview
```

Optional deploy from a machine already logged into Cloudflare:

```bash
npm run deploy
```

(`wrangler deploy` after `vite build`. Owner must run `wrangler login` — this repo does not store credentials.)

### Cloudflare: per-branch / PR preview URLs

Config in this repo:

- `wrangler.toml` — Workers **static assets** from `./dist`, SPA `not_found_handling`
- `npm run build` → `dist` (also valid as a **Pages** build output)
- `public/_redirects` — Pages SPA fallback
- `public/_headers` — basic security headers for Pages

**Remaining Owner step:** connect this GitHub repo in the Cloudflare dashboard. The agent cannot finish that without the Owner’s Cloudflare account.

#### Option A — Workers git integration (recommended)

1. Open [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) → **Create** → **Import a repository**.
2. Authorize the **Cloudflare Workers & Pages** GitHub App on `OnFiala/bookmark-demo-lab`.
3. Project / Worker name must match `wrangler.toml`: `focus-lab`.
4. Build command: `npm run build`. Deploy command: `npx wrangler deploy` on `main`; leave non-production branches on `npx wrangler versions upload` so they get **preview URLs** instead of production.
5. Production branch: `main`.
6. Enable **non-production branch builds** under **Settings → Build → Branch control** so every PR/branch gets a preview ([build branches](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/), [GitHub integration / PR comments](https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/github-integration/)).

After that, each PR commit uploads a version. Cloudflare posts a PR comment with the preview URL. Production deploys only from `main`.

#### Option B — Pages preview deployments

1. Workers & Pages → **Create** → **Pages** → **Connect to Git**.
2. Select this repo.
3. Framework preset: Vite (or None).
4. Build command: `npm run build`. Output directory: `dist`.
5. Production branch: `main`.

Pages then gives:

- Production: `https://<project>.pages.dev` from `main`
- Unique preview per deploy: `https://<hash>.<project>.pages.dev`
- Branch alias: `https://<branch>.<project>.pages.dev` (slashes become hyphens, so `demo/focus-lab-reaction` → `demo-focus-lab-reaction.<project>.pages.dev`)

See [Pages preview deployments](https://developers.cloudflare.com/pages/configuration/preview-deployments/).

### Visual QA screenshots

After a playthrough, stills live under `artifacts/`:

- `artifacts/start-screen.png`
- `artifacts/mid-game.png`
- `artifacts/score-email-capture.png`
