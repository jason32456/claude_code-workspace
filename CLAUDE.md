# CLAUDE.md — Agent Workspace Guide

This repository is a collection of standalone browser or CLI app projects. Almost
all of them live inside `showcase/`, an arcade-style launcher that is hostable on
its own. A project that needs a backend gets its own root-level folder and its own
deployment instead — see [Projects that deploy separately](#projects-that-deploy-separately).
Read this file before making any changes.

## Repository structure

```
claude_code-workspace/
├── CLAUDE.md              ← you are here
├── README.md              ← human-facing index of all projects
├── vercel.json            ← redirects / to /showcase/
├── showcase/              ← DEPLOY 1 — the arcade, self-contained by design
│   ├── README.md
│   ├── index.html         ← arcade launcher
│   ├── style.css
│   ├── main.js
│   ├── data/projects.js   ← single source of truth for the grid
│   ├── js/                ← card / grid / modal modules
│   ├── screenshots/       ← screenshots of the showcase itself
│   └── apps/
│       └── <project-name>/
│           ├── README.md          ← project-specific docs (required)
│           ├── screenshots/       ← project screenshots (required)
│           └── ...                ← all project source files
└── capsa/                 ← DEPLOY 2 — needs a backend, so it stands alone
    ├── vercel.json        ← its own function config
    ├── api/               ← serverless functions (only work at a project root)
    └── ...                ← game source
```

**The showcase must stay hostable on its own.** Everything it references lives
under `showcase/`, and every path in `data/projects.js` is relative to that folder.
Never point the showcase at anything above it (no `../`), and never add a build
step it needs before it can be served. The one permitted exception is an absolute
`https://` URL in `launchHref`, used to link out to a separately deployed project.

## Projects that deploy separately

Most projects are static and belong under `showcase/apps/`. A project belongs in
its **own root-level folder** instead when it needs any of:

- a serverless function (Vercel only picks up an `api/` folder at a *project root*)
- a database, cache or other stateful store
- environment variables or secrets
- a server process of any kind

Putting such a project under `showcase/apps/` would force the showcase to stop
being a plain static site, so it gets its own Vercel project instead. `capsa/` is
the worked example.

### Layout for a separately deployed project

```
<project-name>/            ← Vercel Root Directory for its own project
├── vercel.json            ← its own config; the root one does not apply
├── api/                   ← serverless functions
├── README.md              ← must document Root Directory + required env vars
└── ...                    ← source
```

Rules:

1. **Screenshots still live at `showcase/apps/<project-name>/screenshots/`**, so
   the launcher can read them without pointing above its own folder. Put a short
   `README.md` beside them saying where the source actually is.
2. **Register it in `showcase/data/projects.js` as usual**, but instead of a
   relative `launchHref`, add a URL constant near the top of the file and spread
   it in conditionally:
   ```js
   const CAPSA_URL = ''; // paste the deployment URL here
   ...
   ...(CAPSA_URL ? { launchHref: CAPSA_URL } : {}),
   ```
   While the constant is empty the card renders gallery-only, so an unset URL can
   never produce a broken Launch button.
3. **The project README must state its Vercel Root Directory** and every
   environment variable it needs, plus a way to verify the deploy (a health
   endpoint is ideal).
4. **Never add a `package.json` at the repository root.** It changes how Vercel
   treats every project here. Keep manifests inside the project folder that needs
   them.
5. **Say so in the root `README.md`** deployments table.

### Current deployments

| Vercel project | Root Directory | Notes |
|---|---|---|
| showcase | `showcase` (or repo root, which redirects to `/showcase/`) | static, no functions |
| evens | `showcase/apps/evens` | static, its own URL for the Evens app; also served inside the showcase |
| heard | `showcase/apps/heard` | static, its own URL for the Heard app; also served inside the showcase |
| hatful | `showcase/apps/hatful` | static, its own URL for the Hatful app; also served inside the showcase |
| billet | `showcase/apps/billet` | static, its own URL for the Billet app; also served inside the showcase. **Not created yet**: the connector lacked permission, so create it in the dashboard (Framework Other, no build) |
| adret | `showcase/apps/adret` | static, its own URL for the Adret app; also served inside the showcase. **Not created yet**: the connector got 403, so create it in the dashboard (Framework Other, no build) |
| limner | `showcase/apps/limner` | static, its own URL for the Limner app; also served inside the showcase. **Not created yet**: the connector got 403, so create it in the dashboard (Framework Other, no build) |
| capsa | `capsa` | needs `KV_REST_API_URL` + `KV_REST_API_TOKEN` (Upstash Redis); optional `CAPSA_PLAYER_PASSWORD` / `CAPSA_ADMIN_PASSWORD` seed the sign-in |

## Rules for adding a new project

1. **One folder per project, under `showcase/apps/`** — unless it needs a backend,
   in which case see [Projects that deploy separately](#projects-that-deploy-separately).
   Never mix source files from two projects in the same directory.
2. **Always create a `README.md`** inside the project folder covering: what it does,
   how to run it, key parameters, and any dependencies.
3. **Take screenshots and embed them.** Once the project runs, capture at least one
   screenshot (two is better — e.g. an early state and a settled/interesting state)
   and embed them near the top of the project `README.md`. Store images in
   `showcase/apps/<project-name>/screenshots/`. Use the Playwright-based approach
   documented below.
4. **Register it in the showcase.** Append an entry to `showcase/data/projects.js`
   (see the file header for the shape). Static apps get `launchHref:
   'apps/<slug>/'`; anything needing its own runtime simply omits `launchHref` and
   renders as a gallery-only card.
5. **Update the root `README.md`** by adding a row to the Projects table (name,
   description, stack, status).
6. **Choose the right stack for the project.** Any stack is fair game — vanilla
   HTML/CSS/JS, React, Vue, Svelte, Node CLI, Python, etc. Use whatever fits the PRD
   best. Vanilla JS with ES modules served by `python -m http.server` is a reasonable
   default for simple browser projects, but don't default to it when a framework or
   build tool would be clearly better.
7. **Self-contained.** Each project must run from its own folder. No shared
   `node_modules`, and no CDN dependencies — vendor libraries locally (see
   `apps/crossy-road/vendor/three.module.js`) so every app works offline and stays
   launchable from the showcase.
8. **If the project needs a build to be viewable in a browser**, commit the built
   output (as `apps/apex-riders/dist/` does) and point `launchHref` at it. Otherwise
   the card silently loses its Launch button when the site is deployed.
9. **Follow the design workflow below.** It is not optional polish; a project is
   not done until it has been through it.

## Design workflow (required for every project with a UI)

Four project skills live in `.claude/skills/` and are part of building anything
here. Load them with the Skill tool (or read the SKILL.md files directly if the
tool is unavailable, e.g. in a subagent):

| Skill | When | What it gives you |
|---|---|---|
| `frontend-design` | Before writing any CSS | Ground the look in the subject; a token plan; the calibration list of generated-design defaults to avoid |
| `impeccable` | Throughout | Modes (Persuade / Operate / Read / Experience), the look-fix-look loop, critique / audit / polish / harden checklists |
| `motion` | Whenever anything animates | Purposeful, compositor-only, interruptible motion; reduced-motion handling |
| `web-design-guidelines` | Before committing | `references/checklist.md`: keyboard, forms, copy, layout, a11y, robustness |

The steps, in order:

1. **Mode and subject.** In the PRD, name the surface's mode and the subject's
   world the design will draw from (materials, tools, vernacular).
2. **Design plan in the PRD.** 4–6 named hex colours, typefaces and their roles,
   an ASCII wireframe, and the one bold element the page spends its boldness on.
   Check it against the calibration list in `frontend-design` and say what you
   revised. No cream + terracotta, no identical-card kit, no middle-dot meta
   strings, no all-caps eyebrows, unless the brief asks.
3. **Fonts vendored locally.** Pick a typeface deliberately (not the system stack
   by default). Get it with `npm pack @fontsource-variable/<family>` in the
   scratchpad and copy the `latin` woff2 plus its OFL licence into the project's
   `vendor/`. No CDN.
4. **Build**, then **look**: screenshot desktop 1440×900, phone 390×844, light
   and dark. Fix everything one look shows before looking again.
5. **Critique** (`impeccable` critique checklist) and fix the top issues.
6. **Audit** against `web-design-guidelines/references/checklist.md` and fix
   every finding. Run the project's headless checks again afterwards.
7. **Record it.** A short "Design" section in the project README: the direction,
   the bold element, the typeface, and how colour and motion are used.

`showcase/apps/billet/` is the worked example: a rent splitter drawn as an
architect's sheet whose result is a floor plan.

## Taking screenshots (browser projects)

Start the server, then use Playwright via Node to capture:

```bash
# Start server in background
cd showcase/apps/<project-name> && python3 -m http.server 8080 &

# Capture screenshots
node - << 'EOF'
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
const browser = await chromium.launch({ args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewportSize({ width: 1440, height: 900 });
await page.goto('http://localhost:8080/', { waitUntil: 'networkidle' });
await page.waitForTimeout(2000);
await page.screenshot({ path: 'screenshots/early.png' });
await page.waitForTimeout(4000);
await page.screenshot({ path: 'screenshots/settled.png' });
await browser.close();
EOF
```

WebGL projects need `--use-gl=swiftshader --enable-unsafe-swiftshader` in the
launch args. Keep the capture script in the project as `scripts/screens.mjs`, and
include a dark-mode shot (`colorScheme: 'dark'` on the context) and a phone shot
(390×844) alongside the desktop ones, since step 4 of the design workflow needs
them anyway. From a project folder, `createRequire(import.meta.url)('playwright')`
with `NODE_PATH=$(npm root -g)` finds the preinstalled Playwright.

Embed them in the project `README.md` as a side-by-side table right below the intro
paragraph:

```markdown
| Early state | Settled state |
|:---:|:---:|
| ![Early](screenshots/early.png) | ![Settled](screenshots/settled.png) |
```

## Running projects locally

The whole collection, launcher included:

```bash
cd showcase
python -m http.server 8080
# open http://localhost:8080
```

A single project:

```bash
cd showcase/apps/<project-name>
python -m http.server 8080
```

A separately deployed project runs from its own root-level folder instead:

```bash
cd capsa
python -m http.server 8080
```

That serves the static half only. Anything under `api/` needs `vercel dev` (or a
real deployment) — write these projects so they degrade gracefully when the API
is absent, rather than breaking.

ES modules require an HTTP server — `file://` URLs will not work.

## Current projects

`showcase/data/projects.js` is the authoritative list — 85 projects. All but one
live under `showcase/apps/`, and most are static sites launchable straight from
the showcase. The exceptions:

| Folder | Stack | How to run |
|--------|-------|------------|
| `capsa` (repo root) | Vanilla JS + Vercel Functions + Upstash Redis | `cd capsa && python -m http.server 8080` for solo; online rooms need its own Vercel project — see `capsa/README.md` |
| `apps/finance-dashboard` | Next.js 14 + TypeScript + Prisma + Auth.js | `npm install && npm run db:push && npm run dev` |
| `apps/pit-backtester` | Python + pandas + click | `pip install -e . && python -m pit_backtester.cli` |
| `apps/apex-riders` | Three.js + TypeScript + Vite | `npm install && npm run dev` (or `npm run build` to refresh the checked-in `dist/`) |

## Conventions

- **Branch names** follow `claude/<feature>-<id>` — develop on the branch specified at session start.
- **Merge to `main` with `--no-ff` when done.** After work is complete and pushed,
  merge your feature branch into `main` and push `main`:
  ```bash
  git checkout main && git merge --no-ff <your-branch> && git push origin main
  ```
  `--no-ff` keeps each piece of work as an identifiable merge commit on `main`
  rather than melting it into the branch history.
- **After pushing `main`, confirm the deploy actually landed.** Pushing is not
  the same as shipping: check that the Vercel project built the new commit and
  that it went to **production**, not to a preview. A build listed against the
  feature branch is a preview and does not update the live site. Every static
  app is live inside the `arcade` Vercel project
  (`https://arcade-sigma-hazel.vercel.app/apps/<slug>/`); check that one's
  production build for your merge commit. The Vercel connector in agent sessions
  cannot create new projects (403), so a standalone per-app project has to be
  created by the owner in the dashboard; say so rather than retrying.
- **Commit often** with short, descriptive messages.
- **No secrets** — never commit `.env` files or API keys.
- Code comments only where the *why* is non-obvious. No docblocks, no task references.
