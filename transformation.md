# SF Dev Console to the InoviOps Stack: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the SF Dev Console interface on the stack and look of the InoviOps `dev` web app, with every current feature still working.

**Architecture:** Build the Vue app in `client-next/` beside the React app. One browser test suite, driven by a fake `sf` command, runs against both. The React app is deleted only when the Vue app passes the same tests.

**Tech stack:** Vue 3.5.48, Vue Router 5.7.7, Pinia 4.1.1, PrimeVue 4.5.5, @primeuix/themes 2.0.3, Tailwind CSS 4.3.5, Vite 8.4.6, TypeScript 6.0.3, vue-tsc 3.4.5, monaco-editor 0.58.0, @lucide/vue 1.93.0, @fontsource-variable/inter 6.0.1, Playwright 1.66.1.

**Spec:** this file. The reference app is `apps/web` on the `dev` branch of InoviOps.

## What "same as InoviOps" means here

| Area | Now | After |
| --- | --- | --- |
| UI framework | React 19 | Vue 3, `<script setup lang="ts">` |
| Components | Own primitives | PrimeVue 4 |
| Styling | Five CSS files | Tailwind 4 plus InoviOps brand tokens |
| Routing and state | Own hash router, React context | Vue Router (hash mode), Pinia |
| File diffs | Custom diff view | Monaco diff editor |
| Code editor | CodeMirror | **CodeMirror, unchanged** |
| Server | Fastify | **Fastify, unchanged** |
| Storage | JSON files | **JSON files, unchanged** |
| Desktop | Electron | **Electron, unchanged** |

InoviOps `dev` has no API and no server. NestJS, PostgreSQL and RabbitMQ are plans for a hosted, multi-tenant product, so they are left out. The app keeps its own name and icon; it takes InoviOps' colours, font and layout, not its logo.

## Global constraints

- `npm run dev`, `npm run build`, `npm start`, `npm run dist:mac` and `npm run dist:windows` work after every task.
- The HTTP API does not change. No route, parameter or response shape.
- URLs stay the same: `#/<page>/<params>` with the same page keys.
- Stored browser values stay readable: `sf-theme` and `sf-org` (plain strings), `sf-selections` (JSON).
- `~/.sf-dev-console/state.json` does not change.
- Dark and light themes both stay. Dark is the default with nothing stored.
- The server stays on `127.0.0.1`. No arbitrary command endpoint is added.
- Dependency versions are exact, as listed above. PrimeVue stays on 4.x: version 5 needs a paid licence.
- The repo stays on npm workspaces.
- Node 24 for building and CI.

## Review focus

1. A user with saved selections and a light theme upgrades: both are still there (Task 3).
2. Leaving a page while `sf` is still running cancels the request and kills the child process (Task 4).
3. Switching org never shows the previous org's data, even if its request finishes late (Task 4).
4. Deploy, record deletion and anonymous Apex keep every confirmation they have today, and a double click sends one request (Tasks 7, 9, 11).
5. A bookmarked or unknown `#/` address opens the right page or the overview, not a blank screen (Task 5).

## Files

```
client-next/
  src/main.ts, App.vue
  src/styles/      tokens.css, base.css, primevue-theme.ts
  src/router/      index.ts
  src/stores/      org.ts, jobs.ts, theme.ts
  src/composables/ useResource.ts, useDebounced.ts, useHotkey.ts
  src/lib/         api.ts, format.ts, fuzzy.ts, types.ts   (copied)
  src/layouts/     AppShell.vue, OrgSwitcher.vue, CommandPalette.vue, JobStrip.vue
  src/components/  shared pieces
  src/modules/     one folder per page
e2e/
  fake-sf/         sf, sf.cmd, fixtures/
  *.spec.ts, playwright.config.ts
```

Copy unchanged: `types.ts`, `lib/api.ts`, `lib/format.ts`, `lib/fuzzy.ts`, and `features/editor/{searchPanel,editorTheme,language,logs}.ts`.

---

### Task 1: Safety net for the React app

**Files:** Create `e2e/fake-sf/`, `e2e/playwright.config.ts`, `e2e/*.spec.ts`. Modify `server/src/server.ts`, root `package.json`.

**Produces:** `npm run e2e` (React) and `E2E_APP=next npm run e2e` (Vue). The server serves `process.env.SF_CONSOLE_WEB_DIST` if set, else `client/dist`.

- [ ] Write `fake-sf`: reads its arguments, prints the matching fixture as `--json` output, and appends each call to a log file. An unknown command exits 1 and names itself. Put it first on `PATH`; set `HOME` and `SF_CONSOLE_HOME` to temporary folders, and `SF_CONSOLE_NO_FAST_PATH=1`, so calls go to the fake command and not straight to Salesforce's APIs. The direct API path is therefore not covered by these tests; the server is unchanged, and `npm test` still runs.
- [ ] Add the `SF_CONSOLE_WEB_DIST` override.
- [ ] Write one spec per page, selecting by role and visible text, never by CSS class. Include at least:
  - `compare two orgs, review a diff, validate`: the log shows `--dry-run` or `deploy validate`, never a real deploy.
  - `deploy needs confirmation and runs once`
  - `delete records needs confirmation`
  - `leaving a page cancels the command`
  - `switching org shows no old data`
  - `reload keeps page, theme, org and selections`
- [ ] Run `npm test && npm run e2e`. Expected: all pass against React. A failure here is a wrong test, not a reason to change the app.
- [ ] Commit.

### Task 2: Vue scaffold

**Files:** Create `client-next/` (package `@sf-console/web-next`). Modify root `package.json` workspaces, `.github/workflows/release-desktop.yml` (Node 24).

- [ ] Set up Vite with `@vitejs/plugin-vue` and `@tailwindcss/vite`, alias `@` to `src`, port 5174, and the same `/api` proxy to `127.0.0.1:4173`.
- [ ] Copy the files listed above.
- [ ] Add a placeholder `App.vue` that reads `/api/system/status`.
- [ ] Make `E2E_APP=next npm run e2e` build this app and set `SF_CONSOLE_WEB_DIST` to `client-next/dist`.
- [ ] Verify: `npm run typecheck -w @sf-console/web-next`, `npm run build -w @sf-console/web-next` and `npm run build` pass; the React app still passes `npm run e2e`.
- [ ] Commit.

### Task 3: Theme and tokens

**Files:** Create `styles/tokens.css`, `styles/base.css`, `styles/primevue-theme.ts`, `stores/theme.ts`.

**Produces:** `useThemeStore(): { theme: 'dark' | 'light'; toggle(): void }`.

- [ ] Copy InoviOps `tokens.css`, `base.css` and `primevue-theme.ts`.
- [ ] Add a `[data-theme="dark"]` token block. InoviOps is light only, so derive dark values from its charcoal, purple and yellow, and set PrimeVue `darkModeSelector: '[data-theme="dark"]'`.
- [ ] Keep the pre-paint script in `index.html`, but default to `dark` to match what the store does.
- [ ] Test `theme store reads sf-theme and defaults to dark`.
- [ ] Check text contrast in both themes with `@axe-core/playwright`. Expected: no WCAG 2.2 AA contrast failures.
- [ ] Commit.

### Task 4: Data layer

**Files:** Create `composables/useResource.ts`, `stores/org.ts`, `stores/jobs.ts`.

**Consumes:** `api()` and `isAbort()` from `lib/api.ts`.

**Produces:**
- `useResource<T>(key: MaybeRefOrGetter<string | null>, fetcher: (signal: AbortSignal) => Promise<T>, options?: { ttl?: number })` returning refs `data, error, loading, pending, revalidating, updatedAt`, plus `refresh()` and `set(value: T)`.
- `invalidate(prefix: string)`, `clearResources(prefix: string)`, `orgKey(orgId, ...parts)`.
- `useOrgStore`: `org, orgId, orgs, selectOrg(next), selections, selectedCount`.
- `useJobsStore`: `jobs, trackDeploy, updateDeploy, dismissDeploy`.

Port `lib/resource.ts` as it is: the module cache and the 120 ms abort grace stay; only the React subscription becomes a Vue effect that unsubscribes on scope disposal.

- [ ] Tests: `shares one request between two subscribers`, `aborts 120 ms after the last subscriber leaves`, `serves cached data within ttl`, `switching org clears org: entries`, `a late response from the old org is ignored`, `finished job is dismissed after 20 s`.
- [ ] Run them. Expected: fail, then pass after implementing.
- [ ] Commit.

### Task 5: Shell and routing

**Files:** Create `router/index.ts`, `layouts/*`, `modules/setup/`, `components/` (page header, empty, loading, error, confirm dialog, virtual list).

**Produces:** route names equal to the current `PageKey` values; every page component is loaded lazily.

- [ ] Use `createWebHashHistory`. Unknown paths go to `overview`.
- [ ] Port the setup screen, navigation groups from `app/pages.ts`, org switcher, command palette (`⌘K` / `Ctrl+K`), job strip, status bar, and the stale-chunk reload from `ErrorBoundary.tsx`.
- [ ] Give unported pages a "Not ported yet" placeholder.
- [ ] Run the shell specs with `E2E_APP=next`. Expected: pass.
- [ ] Commit.

### Tasks 6 to 11: Port the pages

Do these for every page, one commit per page:

- [ ] Run its spec with `E2E_APP=next`. Expected: FAIL.
- [ ] Rebuild the page from the React source, state by state: loading, empty, error, success, confirmation.
- [ ] Run again. Expected: PASS.
- [ ] Compare both apps side by side for controls the spec missed. Add a test for each one found.

| Task | Pages | Watch for |
| --- | --- | --- |
| 6 Read-only | overview (with the desktop update center), org, limits, packages, capabilities, activities, history | `window.desktopUpdater` is absent in a browser |
| 7 Data and schema | objects, query, inspector | SOQL completion, Tab field expansion, Excel copy, typed record editing, delete confirmation |
| 8 Metadata | metadata, saved | Basket, presets, `package.xml` preview and upload, ZIP download, flow export |
| 9 Apex | apex, tests, logs | Anonymous Apex confirmation, coverage results |
| 10 Code editor | editor | Reuse the CodeMirror setup from `CodeEditor.tsx` in `CodeEditor.vue`. Unsaved changes must not be lost on tab or org switch |
| 11 Deployment | deploy, orgDeploy | Use InoviOps `MonacoDiff.vue`, fed with `sourceText` and `targetText` from `/api/org-deploy/:id/diff`. Target org is `original`, source is `modified`. Load Monaco only when a diff opens. Keep deletions, test levels and every confirmation |

### Task 12: Cut over

**Files:** Delete `client/`. Rename `client-next/` to `client/` (package `@sf-console/web`). Modify root `package.json`, `README.md`, `docs/TECHNICAL.md`.

- [ ] Check all specs pass with `E2E_APP=next`.
- [ ] Tag the last React version: `git tag react-final`.
- [ ] Swap the folders, set the dev port back to 5173, and remove `E2E_APP` and the React dependencies.
- [ ] Run `npm ci && npm run typecheck && npm test && npm run build && npm run e2e`. Expected: all pass.
- [ ] Run `npm run dist:mac`, install the DMG, and check with a disposable org: open, compare, view a diff (Monaco workers must load from the packaged app), validate.
- [ ] Build on Windows and repeat.
- [ ] Commit.

**Rollback:** until Task 12 the React app is untouched apart from the Task 1 override. Afterwards, revert the Task 12 commit or release from `react-final`.
