# Hosting Apex GP on the web

The production build serves the game and phone controller as static HTTPS pages. For manual Netlify deployment, upload the built dist folder. For a repository deployment from the package root, netlify.toml configures the build. Phone pairing and network requirements are in [the phone guide](../phone/README.md#netlify-phone-controller).

Facts about the build that matter for hosting (checked 2026-12-05):

| | |
|---|---|
| Size of `dist/` | ~1.1 MB on disk; the browser downloads **~290 KB** gzipped (JS 284 KB, CSS 2 KB) |
| Paths | All relative (`base: './'` in `vite.config.ts`), so it works at a domain root or in a subfolder (e.g. `user.github.io/apex-gp/`) |
| Assets | None to fetch. Textures, the car model, the track meshes and the engine sound are generated in the browser at load. |
| File names | JS and CSS names carry a content hash (`index-C3F8wZlL.js`); `index.html` does not |
| Engine sound | AudioWorklet loaded from a `blob:` URL. Needs HTTPS, which every host below provides |
| Saved settings | `localStorage` (graphics preset, assists, last weekend settings), per site, nothing on a server |
| Requirements | WebGL 2 and a keyboard or gamepad. Without WebGL 2 the page explains what to do |

## 1. Build

```powershell
npm ci
```

```powershell
npm run check
```

`npm run check` runs typecheck, lint, unit tests and the production build. The result is in `dist/`.
Upload the **contents** of `dist/` (so `index.html` is at the top level), not the folder itself.

To try the production build locally first:

```powershell
npm run preview
```

It serves `dist/` at http://localhost:4173.

## 2. Choosing a host

All four are free for a project this size (check each one's current limits before you rely on them).

| Host | Best for | Notes |
|---|---|---|
| **Cloudflare Pages** | Your own site, fastest worldwide | Deploys from a Git repo or by uploading `dist/`. Global CDN, Brotli compression, HTTPS and custom domains included |
| **Netlify** | Your own site, simplest | Drag-and-drop `dist/` in the web UI, or deploy from Git. Brotli, HTTPS, custom domains |
| **GitHub Pages** | If the code is already on GitHub | Serves a branch or a GitHub Actions artifact. Gzip only; you can't set your own cache headers |
| **itch.io** | Reaching players, a game page with comments and devlogs | Upload a `.zip` of `dist/`'s contents and mark it "playable in browser". The game runs in an iframe on itch's page; see the notes below |

**Recommendation:** Cloudflare Pages or Netlify for the game's own address, and optionally an itch.io
page as well to find players. The same `dist/` works on all of them.

## 3. Step by step

### Netlify (no Git needed)
1. Run `npm run check`.
2. On app.netlify.com: *Add new site → Deploy manually*, then drag the **contents** of `dist/` onto the page.
3. Netlify gives you an `https://<name>.netlify.app` address. Rename it under *Site settings*, or add a domain.
4. For each new version, drag the new `dist/` onto *Deploys* on the same site.

### Cloudflare Pages
- **From Git:** connect the repo, build command `npm run build`, output directory `dist`, and set the
  Node version to the one you use locally (environment variable `NODE_VERSION`).
- **Without Git:** *Create → Pages → Upload assets*, then upload the contents of `dist/`.

### GitHub Pages
Use a GitHub Actions workflow that runs `npm ci && npm run build` and publishes `dist/` with
`actions/upload-pages-artifact` and `actions/deploy-pages` (Settings → Pages → Source: GitHub Actions).
The relative paths mean no change is needed for a project site under `/<repo>/`.

### itch.io
1. Zip the **contents** of `dist/` (`index.html` must be at the top level of the zip).
   Leave out empty folders (e.g. `assets/cars/`). On 2026-12-05 a zip whose only `assets` entry was an empty `assets/cars/` folder lost every file in `assets/` on itch (404s, page shown as plain text). A zip with a plain `assets/` entry and no empty folders worked.
2. Create a project, Kind of project: *HTML*. Upload the zip and tick *This file will be played in the browser*.
3. Viewport: 1280×720 or larger, and tick *Fullscreen button*. Most players should use fullscreen.
4. Notes on the iframe:
   - Players must click the game once before the keyboard works. That is the browser's focus rule, not a bug.
   - The gamepad may not work inside itch's cross-origin iframe in some browsers. **Not tested yet**:
     check it on the itch page before you advertise gamepad support there.

## 4. Caching and compression

- **Compression:** all four hosts compress JS/CSS automatically (gzip or Brotli). Nothing to do.
- **Caching:** the JS and CSS file names change whenever their content changes, so they can be cached
  forever. `index.html` must always be re-checked, or players keep loading an old version.
  - Netlify: add a `_headers` file to `public/` (Vite copies it into `dist/`):
    ```
    /assets/*
      Cache-Control: public, max-age=31536000, immutable
    /index.html
      Cache-Control: no-cache
    ```
  - Cloudflare Pages reads the same `_headers` format.
  - GitHub Pages and itch.io use their own fixed caching. Usually fine; after a release, a player may
    need one reload to get the new version.
- **Security headers:** none are required. If you add a Content-Security-Policy, it must allow
  `blob:` for workers/worklets (the engine sound) and `'self'` for scripts, or the game runs silent.

## 5. Before each release: checklist

1. `npm run check` is green.
2. `npm run preview`, then play a short Grand Prix (3 laps, 19 opponents) and look at the browser console: no errors.
3. **First visit:** open the site in a private window. The automatic graphics check runs once (Medium, or Low with a short notice if the computer is slow).
4. **Weak machine:** on an integrated-GPU laptop (the reference is an AMD Radeon 860M), Medium should run at about 60 FPS and Low above it (`docs/perf/`).
5. **Other browsers:** so far everything has been tested only in Chromium (Edge). Before going public, play once in **Firefox** and **Safari** (Mac). Things to watch: frame rate, engine sound, gamepad.
6. After uploading, open the live address in a private window and check that the new version loaded (an old cached `index.html` is the usual problem).

## 6. Known limits for a public release

- **Keyboard or gamepad only.** There are no touch controls, so phones and tablets can open the page but cannot drive. Consider a "best on a computer with a keyboard or gamepad" note on the page.
- **Graphics memory:** opponents' livery textures use about 200 MB of GPU memory in a 20-car race. That can be too much for weak devices. Planned fix: paint opponents at lower resolution (needs a look check first).
- **Race start:** all opponents' liveries are painted when the race starts. A short pause there is possible, not measured yet.
- **Labels:** the HUD still says "DEVELOPMENT BUILD" and "AGP-26 CAR MODEL v0.1 · work in progress". Decide whether to keep them for a public version.
- **Developer URL options** stay in the hosted build and are harmless: `?mode=practice`, `?quality=low|medium|high`, `?lod=0`, `?spec=…` (single preset settings), `?simulate=nowebgl`. They only change the visitor's own session.
