# Whiteboard — Master Plan (what it is, what is done, what is left, in order)

> **This is the one document to open when you sit down to work.** It says what the product is, where every piece lives in the code, what is already built, and exactly what to build next, step by step.
> Day-to-day tick boxes live in [`PROGRESS.md`](../PROGRESS.md) (update it after every feature). Deeper background: [`PRODUCT_SPEC.md`](PRODUCT_SPEC.md) (what and why), [`EXECUTION_PLAN.md`](EXECUTION_PLAN.md) (team and schedule), [`PHASE_A_PLAN.md`](PHASE_A_PLAN.md) (the original 5-part plan for the MVP).
> Last updated: **2026-12-03**.

---

## 1. What this project is

**Whiteboard** is an internal **visual project-management app for a creative team** (a design / video / agency studio). It runs entirely on the office network. Nothing is hosted in the cloud and nothing costs money per month.

**The problem it solves:** a manager has a client job. They need to put the brief and reference files in one place, hand work to staff and freelancers, see who is doing what, get the work back, give precise feedback ("this logo is too tight, here"), ask for changes, compare version 1 with version 2, and finally approve it. Today that happens across chat, email and shared folders, and things get lost.

**The core loop (this is what "done" means for the MVP):**

```
Manager creates a project (brief, files, deadline)
   -> adds an artist -> creates a task and assigns it
      -> artist is notified, works, asks questions in comments
         -> artist uploads a deliverable (version 1) and submits it for review
            -> manager reviews: drops pins on the image, chooses "Request changes" or "Approve"
               -> artist fixes, uploads version 2, resubmits
                  -> manager compares v1 / v2 and approves -> task done, everything recorded
```

**Who uses it**

| Person | Account type | What they can do |
|---|---|---|
| Owner | `owner` | Everything. Sets up the Host, manages admins, backups, Host settings |
| Admin | `admin` | Sees all projects, manages members and freelancers |
| Staff | `member` | Creates projects (becomes that project's manager), works on projects they are on |
| Freelancer | `guest` | Sees only projects they were added to. Access ends automatically on an end date |
| Client | — | Not a user. Clients receive exported files; they never log in |

**How it runs (the "Host" idea).** One always-on office PC is the **Host**. It runs the server, the database (SQLite) and stores all files. Every other PC runs the same desktop app as a **client** and connects to the Host over the office network. Backups go to a separate drive. Details: `docs/adr/0001-local-desktop-host.md`.

**Tech stack (already chosen and in use)**

| Layer | Choice |
|---|---|
| Desktop shell | Tauri (Windows installer `.msi`) |
| UI | React 19 + Vite + Tailwind 4, react-router, TanStack Query, TipTap (rich text), pdf.js |
| Server (the Host) | Node + Fastify 5, SQLite (better-sqlite3) + Drizzle ORM, `sharp` for thumbnails |
| Shared code | `packages/core` (Zod schemas = the API contract), `packages/db`, `packages/ui`, `packages/editor` |
| Tests | Vitest + Testing Library + MSW (unit/UI), temp-SQLite API tests, Playwright (end-to-end) |
| Tooling | pnpm + Turborepo, ESLint, Prettier, GitHub Actions CI |

**Product phases**

| Phase | Goal | Status |
|---|---|---|
| **A — MVP** | The manager and artist workflow above, shipped as an installer | Code done; clean-PC and three-PC tests and the `v0.1.0` tag open |
| B — Visual boards | A free-form canvas per project (moodboards, notes, images, task cards), live collaboration | Built, with small gaps; LAN test open |
| C — v2 | Calendar, dashboard, search, export, Windows-service Host, encrypted LAN, more card types | Built; Host hardening not fully tested |
| D — v3 | Timeline/Gantt, dependencies, recurring tasks, time tracking, sketch/map/audio cards, optional email | Only calendar export (`.ics`) built |

---

## 2. Where things live (so you always know where to put new code)

```
D:\WhiteBoard
  PROGRESS.md                  tick boxes, changelog, "Resume here"
  docs/                        this plan, the spec, execution plan, ADRs
  packages/
    core/src/                  THE CONTRACT: Zod schemas + types, one file per area
                               (auth, members, files, projects, backups, host ...)
    db/src/schema.ts           ALL tables (Drizzle). db/migrations/ = generated SQL (never hand-edit)
    ui/src/                    design system: Button, Card, Field, Input, Modal, Select, Spinner, FileUploader
    editor/src/                rich-text (TipTap) components
    canvas/src/                board canvas engine (viewport, selection, move, resize)
  apps/
    server/src/                the Host
      routes/<area>.ts         one Fastify plugin per area (+ <area>.test.ts beside it)
      plugins/auth.ts          authenticate + requireRole (permission middleware)
      auth/ files/ backups/ projects/ jobs/   area helpers
      scheduler.ts + jobs/     in-process job runner with catch-up after downtime
      app.ts                   registers every route plugin;  index.ts = process entry
    web/src/                   the React app
      routes.tsx               the route table (add a page here)
      pages/<area>/            screens;  components/ = shared pieces;  lib/api.ts = API client
      test/                    render helper, MSW server
    web/e2e/                   Playwright specs (run in order: smoke.spec.ts, then smoke2-*.spec.ts ...)
    desktop/                   Tauri shell (src-tauri), sidecar build, Windows service scripts
```

**Rules that keep it tidy**
1. **Contract first:** a new endpoint starts as Zod schemas in `packages/core`.
2. **One migration per change:** edit `packages/db/src/schema.ts`, run `pnpm --filter @whiteboard/db db:generate --name <name>`.
3. **Every route goes behind `authenticate` + `requireRole`** and, for project data, the checks in `apps/server/src/projects/access.ts`. A non-member gets **404**, not 403, so ids cannot be probed.
4. **Every new API path prefix must be added to the dev proxy** in `apps/web/vite.config.ts`.
5. **Every feature ends with:** tests for success, validation, and each role; `PROGRESS.md` ticked and a changelog row added.
6. **Before every push:** `pnpm format`, then `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test` (and `pnpm --filter @whiteboard/web e2e` when a screen changed). Use `npx --yes pnpm@12.18.0 ...` on this PC.
7. **Branching:** branch from `develop` (`feat/phase-a-<topic>`), PR into `develop`, never push to `main`/`develop` directly.

---

## 3. What is DONE (as of 2026-12-03)

All of this is merged into `develop`. Details, tests and per-step gaps are in `PROGRESS.md`.

| Area | What exists |
|---|---|
| **Phase A** Parts 1-3 | Setup and sign-in, roles, invites, members, offboarding, guest expiry, files pipeline, previews, backups, projects |
| **Phase A** Part 4 | Tasks (list, kanban, drawer), My tasks, review queue, comments and @mentions, history, notifications, live updates |
| **Step T** | Tauri app with Host / Client mode, server sidecar, tray, Host discovery, restore button, signed file links |
| **Phase A** Part 5 | Deliverables and versions, reviews, version compare, pins, deadline alerts, Windows notifications, autostart, release workflow, automated acceptance test |
| **Phase B** | Canvas engine, boards and nesting, live editing, note / picture / file / link / column / line / task / to-do cards, undo and redo, right-click menus |
| **Phase C** | Search, calendar and saved views, project dashboard, export, custom statuses, settings, board templates, heading / colour / comment / table / document cards, incremental backups, project covers, encrypted LAN, Windows service, client updates from the Host |
| **Phase D** | Calendar export (`.ics`) |

---

## 4. What is LEFT

### Code

Brought up to date on 2026-12-10. Phases A to D, the Milanote-style interface (step 5) and the owner's decisions of 2026-12-07 are built and merged. Dropped by the owner: map card, audio card, SMTP email.

| Item | Notes |
|---|---|
| Host upgrade | The installer stops the Windows service before replacing the app, and starts it again (built 2026-12-10; to try on a real PC) |
| Content Security Policy | On for the desktop window (built 2026-12-10) |
| Optional extras | The "Not done" notes in `PROGRESS.md` (box selection, line styles, board background, emoji picker, UI size, languages, ...). To choose after the team has used the app |

### Testing and release

1. Install the `.msi` on a clean PC; find the Host and sign in from a second PC.
2. Install the Windows service; reboot with nobody logged in; uninstall.
3. Try a one-click client update and a restore on real PCs.
4. Run the acceptance scenario (`PRODUCT_SPEC.md` section 13) on 3 PCs.
5. Connect Google Drive with the owner's real Google account (service account key, shared folders); play a video card inside the desktop window.
6. Tag **`v0.1.0`**, install on the real Host, confirm daily backups for a week, restore once onto a spare PC.

The owner decided on 2026-11-27 that the three-PC run, the tag and the real-Host install wait until the code is complete.

**Deliberately never built (local app, no paid services):** plans and billing, client portal and public links, mobile app, web clipper, Slack integration. Google Drive storage is built (service account); it is tested with a real account once the code is complete.

---

## 5. Decisions still needed from the owner

| # | Question | Needed by | Default if not answered |
|---|---|---|---|
| 1 | Which PC is the Host, and which drive holds backups? (an always-on PC + an external drive/NAS) | Step T | Use the developer PC; backups beside the data (not safe, only for testing) |
| 2 | Max upload size | Part 5 | 2 GB (changeable in Settings > Host) |
| 3 | Re-inviting a removed person's e-mail address | Before release | Add "restore member" later |
| 4 | Product logo, colours, font | Before release | Current neutral theme |
| 5 | Review rule: may a manager approve a task they created and also worked on? | Settled in 5.2 | Nobody approves their own submitted work |

## 6. Risks to watch

| Risk | Why it matters | Handled by |
|---|---|---|
| Native modules (`better-sqlite3`, `sharp`) inside the installer | Could block the whole release | Step T spike before Part 5 |
| Data loss if the Host PC dies | The only copy of everything | Daily backups (done), stale warning (done), restore tested (done in tests), real restore drill in 5.10 |
| WebSocket reconnect losing work | Comments or drags lost during a Host restart | 4.7 resync + draft saving in 5.6 |
| Permission mistakes (someone sees a project they should not) | Freelancers must never see other projects | A test per role per route; 404 for non-members; matrix test extended every step |
| Much code built before any real use | Late feedback, bugs found on real PCs only | Run the release tests early |

---

## 7. How to resume (3 steps)

1. Open this file and `PROGRESS.md` ("Resume here").
2. Branch from an up-to-date `develop`.
3. Tell Claude which item to start. It will explain what it builds, wait for your approval, then build, test and update `PROGRESS.md`; commit, push and PR only when you say so.
