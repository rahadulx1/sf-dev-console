# SF Dev Console: Technical Documentation

Describes version 0.1.0: `main` at commit `5dd61f5`, plus the uncommitted retry fix for anonymous Apex and record update/delete.

## 1. Overview

SF Dev Console is a local graphical interface for Salesforce developer work. It runs on the developer's machine, either as a web app in a browser or as an Electron desktop app for macOS and Windows.

The Salesforce CLI (`sf`) owns authentication. The application has no database, no cloud backend and no user accounts of its own.

```mermaid
flowchart LR
  UI["React client<br/>(browser or Electron window)"] -- "HTTP /api" --> API["Fastify server<br/>127.0.0.1"]
  API -- "spawn sf ... --json" --> CLI["Salesforce CLI"]
  API -- "REST, Tooling, SOAP" --> ORG["Salesforce org"]
  CLI --> ORG
  CLI --- AUTH[("CLI auth store")]
  API --- FS[("~/.sf-dev-console<br/>state, cache, workspace")]
```

The server reaches an org in two ways:

- **CLI path.** It runs an `sf` command. This works for every operation but costs a Node startup each time (several seconds).
- **Fast path.** It calls the org's APIs directly with a token obtained from the CLI. Most reads use this, and fall back to the CLI if it cannot answer.

## 2. Technology stack

| Layer | Technology |
|---|---|
| Language | TypeScript 5.9 (strict) across client, server and desktop |
| Runtime | Node.js 20 or newer |
| Client | React 19, Vite 7, plain CSS with design tokens |
| Code editor | CodeMirror 6 |
| Icons | lucide-react |
| Server | Fastify 5 with `@fastify/cors` and `@fastify/static` |
| XML parsing | fast-xml-parser |
| Process spawning | cross-spawn (resolves `sf.cmd` on Windows) |
| Desktop | Electron 39, electron-builder 26 |
| Tests | Node's built-in test runner, run through `tsx` |
| CI/CD | GitHub Actions (release on `v*` tags) |

There is no state-management, routing, UI-component or data-fetching library. These are small local modules in `client/src/lib` and `client/src/ui`.

The repository uses npm workspaces:

| Workspace | Package | Contents |
|---|---|---|
| `client/` | `@sf-console/web` | React single-page app |
| `server/` | `@sf-console/server` | Fastify API (ES modules) |
| `desktop/` | not a workspace | Electron main, preload and updater (CommonJS) |

## 3. Features

The UI has 18 pages. A status-bar menu opens a navigation drawer, and `⌘K` / `Ctrl+K` opens a command palette for pages, org switching and common actions.

### Workspace and organization

| Page | What it does |
|---|---|
| Setup screen | Shown until the CLI and at least one authorized org are found |
| Overview | Active org summary, shortcuts, recent operations and retrievals, **Open Salesforce**, org authorization, desktop update check |
| Org information | Username, org ID, instance URL, API version, alias, connection status |
| Org limits | Usage bars for every limit the org reports |
| Installed packages | Searchable list with namespace and version |

Org authorization runs `sf org login web` for Production/Developer or Sandbox, with optional alias, browser, default org and default Dev Hub.

### Development tools

| Page | What it does |
|---|---|
| Code editor | Browse, create, edit, rename, delete and deploy Apex classes, triggers, Visualforce pages and components, LWC and Aura bundles |
| Anonymous Apex | Runs a script and shows the debug log. `⌘↵` / `Ctrl+Enter` executes |
| Apex tests | Run local tests, all tests or named classes, with optional coverage |
| Debug logs | Latest 200 logs, filterable and paginated, with a full log viewer |

Editor details:

- Tabbed multi-file editing, find and replace, word wrap, font size 10 to 24, zen mode, and a log panel for deploy results.
- Managed-package components are hidden.
- **Save & deploy** writes the file and deploys the whole component to the org.
- Optional bundle files can be added (CSS for LWC; controller, helper, renderer, style, design, docs and SVG for Aura).
- Rename deploys a copy under the new name, then deletes the original. References elsewhere in the org are not updated.
- Rename and delete require a typed confirmation phrase.
- **Backup** retrieves the component as a ZIP.

### Data and schema

| Page | What it does |
|---|---|
| Objects | Object catalog, field describe, record counts for up to 25 objects, CSV export |
| SOQL query | Object and field completion, `Tab` after `SELECT` expands all fields, Tooling API toggle, pagination, Excel (TSV) copy, CSV export, deletion of selected rows |
| Record inspector | Load a record by object and ID, then edit updateable fields with typed inputs |

Record deletion is limited to 50 rows per request, requires the phrase `DELETE <n> RECORDS FROM <Object>`, and reports success or failure per record.

### Metadata

| Page | What it does |
|---|---|
| Metadata browser | Lazy-loaded types and components, fuzzy search, wildcard selection, presets (Apex, Frontend, Objects, Automation, Security), `package.xml` preview, retrieval as ZIP, upload of an existing `package.xml`, export of one specific Flow version |
| Saved selections | Named component sets stored on the device |
| Retrieval history | Job status, errors and ZIP download |

### Deployment

**Deploy & validate** works on a local Salesforce project (a folder containing `sfdx-project.json`). It offers preview, validate only, deploy, status check, cancel and quick deploy. The Deploy button submits immediately, with no confirmation step.

**Org-to-org deploy** is a five-step wizard:

1. Choose different source and target orgs.
2. Select source metadata.
3. Compare. Components are marked new, changed, identical, target-only or unknown, with line diffs, filters, CSV export and a dependency scan.
4. Choose validate or deploy, the test level, and preview the manifests.
5. Execute and follow progress, with cancel and quick deploy.

Target-only components are deleted only if selected explicitly. A history panel lists past runs.

### Utilities

**Operation history** shows the last 100 API calls. **Capabilities** is a built-in catalog of features.

## 4. Server design

### 4.1 Layout

```text
server/src/
  server.ts               startup, error handler, activity log, static files, token warm-up
  cli/CliRunner.ts        runs sf: concurrency pool, cache, timeouts, cancellation
  sf/auth.ts              obtains and holds org tokens, reads local org files
  sf/api.ts               REST, Tooling and SOAP client
  sf/runtime.ts           fast path with CLI fallback (readFast)
  sf/cache.ts             stale-while-revalidate cache with disk persistence
  sf/editorSource.ts      component source through the Tooling API
  state/store.ts          state.json persistence
  routes/                 orgs, metadata, retrievals, data, apex, deploy, orgDeploy, editor, shared
  orgDeployCompare.ts     grouping, hashing, comparison, dependency scan, deploy scope
  metadataNormalizer.ts   canonicalizes XML before comparison
  manifest.ts             package.xml builder
  diff.ts                 line diff (up to 2,000 lines per side)
```

### 4.2 CLI runner

- Runs `sf <args> --json` with `shell: false`.
- At most 4 concurrent processes (`SF_CONSOLE_MAX_CLI`).
- Identical cacheable reads share one in-flight process.
- Default timeout 120 s; long operations set their own, up to 30 minutes.
- Read requests are cancelled when the client disconnects, which kills the child process.
- Disables CLI telemetry, auto-update and version checks.
- Tolerates non-JSON text printed before the JSON result.

### 4.3 Fast path

`AuthProvider` runs `sf org display --target-org <org> --verbose` with `SF_TEMP_SHOW_SECRETS=true` to obtain an access token. The token is held in memory only, for 25 minutes, and re-acquired once after a 401.

`SfApi` then calls:

| API | Used for |
|---|---|
| REST | Query, describe, limits, record read/update/delete, composite batch for record counts |
| Tooling | Debug logs, installed packages, Flow versions, component source |
| Metadata SOAP | `listMetadata`, `describeMetadata` |
| Apex SOAP | `executeAnonymous` with debug log |

`readFast(direct, viaCli)` decides who answers. An error the org itself returned (such as malformed SOQL) goes straight to the user. Missing token, transport errors, 403, 429 and 5xx fall back to the CLI. Set `SF_CONSOLE_NO_FAST_PATH=1` to force the CLI. `GET /api/system/status` reports how many reads each path served.

Anonymous Apex, record update and record delete use `runOnce` instead, because they must not execute twice. The CLI takes over only when the direct call certainly did not run: no token, or a rejected session. A lost connection, timeout or gateway error is reported to the user, who checks the org before running again. A refusal from the org (any 4xx, including 403 and 429) is reported in the org's own words.

Retrievals, deployments and Apex tests always use the CLI.

### 4.4 Caching

| Data | Fresh for | Then served stale for | Persisted |
|---|---|---|---|
| Org list | 15 s | 5 min | no |
| Limits | 15 s | 1 min | no |
| Installed packages | 2 min | 10 min | yes |
| Metadata types | 5 min | 24 h | yes |
| Metadata components | 2 min | 10 min | yes |
| Objects and describes | 5 min | 24 h | yes |

Stale entries are returned immediately while a refresh runs in the background. Persisted entries live in `cache/`, are capped at 4 MB each and are pruned after 7 days.

### 4.5 Storage

Root: `~/.sf-dev-console/` (override with `SF_CONSOLE_HOME`). The desktop app uses `data/` inside Electron's user-data folder (on macOS, `~/Library/Application Support/SF Dev Console/data`).

```text
state.json        selected org, retrievals, saved sets, activities, org-deploy history
cache/            persisted read cache (contains org metadata)
workspace/
  sfdx-project.json
  manifest/       generated and uploaded package.xml files
  retrieve/       retrieval ZIPs
  org-deploy/     comparison and deploy scopes
  editor/         local copies of edited components, per org
```

State is held in memory and written 250 ms after a change, using a temporary file and rename.

The browser also keeps preferences and drafts in `localStorage`: theme, selected org, metadata selection, SOQL and Apex drafts, editor settings, and deployment paths.

## 5. Client design

- **Entry.** `App.tsx` checks system status and orgs, then renders either the setup screen or the shell.
- **Routing.** Hash routes such as `#/objects/Account` (`lib/router.ts`).
- **Code splitting.** One lazy chunk per page, prefetched on hover and during idle time (`app/routes.tsx`).
- **Data.** `useResource` (`lib/resource.ts`) de-duplicates requests, shows cached data while refreshing, and aborts when no component is listening.
- **Org switching.** Clears every org-scoped cache entry.
- **Jobs.** The job strip polls running retrievals every 3 s and Deploy-page jobs every 5 s.
- **Theme.** Dark by default, with a light option. The choice is remembered.

## 6. Key flows

### Metadata retrieval

1. `POST /api/retrievals` writes a `package.xml` and records a `running` job.
2. It returns HTTP 202 and runs `sf project retrieve start` in the background.
3. The client polls until the job is `success` or `failed`, then offers the ZIP.

### Editor open and save

1. Open uses the local copy if one exists. Otherwise the server fetches source from the Tooling API, falling back to a CLI retrieve.
2. Files are written in Metadata API layout under `workspace/editor/<org>/<type>/<name>/`.
3. Save writes the file and runs `sf project deploy start --metadata-dir ... --wait 10`.

### Org-to-org compare and deploy

1. The same manifest is retrieved from both orgs. If Custom Fields are selected, all Profiles and Permission Sets are added for field-level security.
2. Files are grouped into components, XML is normalized, and SHA-256 hashes are compared.
3. The last 3 comparisons are kept in memory. They are lost on restart.
4. Deploy copies only the selected components into a new folder with its own `package.xml` and, if needed, `destructiveChangesPost.xml`.
5. A sandbox validation is meant to use `deploy start --dry-run`; other validations use `deploy validate`, which upgrades `NoTestRun` to `RunLocalTests`. See the sandbox detection issue in section 10.

## 7. HTTP API

All routes are under `/api`. Errors return `{ error, details? }`; CLI failures use HTTP 502.

| Method and path | Purpose |
|---|---|
| `GET /system/status` | CLI and Node versions, storage path, fast-path statistics |
| `GET /orgs` | List authorized orgs |
| `POST /orgs/select` | Set the active org |
| `POST /orgs/authorize` | Web login |
| `GET /orgs/:org/info` | Org details |
| `POST /orgs/:org/open` | Return a login URL for the org |
| `GET /orgs/:org/limits`, `/packages` | Limits, installed packages |
| `GET /orgs/:org/logs`, `/logs/:id` | Debug log list and body |
| `GET /orgs/:org/flows` | Flow versions |
| `GET /orgs/:org/metadata/types`, `/metadata/:type` | Metadata types and components |
| `POST /manifests/preview`, `/manifests/upload` | Build or validate `package.xml` |
| `GET, POST /retrievals` | List or start retrievals |
| `POST /retrievals/preview`, `/retrievals/from-manifest` | Preview, retrieve from upload |
| `GET /retrievals/:id/download` | Download ZIP |
| `GET, POST /saved-sets`, `DELETE /saved-sets/:id` | Saved selections |
| `GET /activities` | Operation history |
| `POST /query` | SOQL |
| `POST /data/record`, `/data/record/update` | Read or update a record |
| `POST /data/records/delete` | Delete records |
| `POST /data/record-counts` | Count records |
| `GET /orgs/:org/objects`, `/objects/:name` | Object list and describe |
| `POST /apex/execute`, `/tests` | Anonymous Apex, Apex tests |
| `POST /deploy/preview`, `/validate`, `/start`, `/quick`, `/cancel` (all under `/deploy/`) | Project deployment |
| `GET /deploy/:org/:id` | Deployment report |
| `POST /org-deploy/compare`, `/preview`, `/deploy` (all under `/org-deploy/`) | Org-to-org |
| `GET /org-deploy/:id/diff` | Component diff |
| `GET /org-deploy/history`, `PATCH /org-deploy/history/:localId` | History |
| `POST /orgs/:org/editor/open`, `/create`, `/files`, `/rename`, `/delete` (all under `/editor/`) | Editor operations |
| `GET, PUT /orgs/:org/editor/file` | Read or save a file |
| `GET /orgs/:org/editor/file-kinds` | Addable bundle files |

## 8. Security model

**Protections in place**

- The server listens only on `127.0.0.1`.
- CORS allows only the Vite development origins.
- There is no general terminal or command endpoint. Each route maps to fixed CLI commands or API calls.
- Commands are spawned without a shell, and identifiers are validated by pattern.
- File paths are checked against traversal, and uploaded manifests may not contain `DOCTYPE` or entities.
- The Electron window uses context isolation and sandboxing, no Node integration, blocked permission requests and restricted navigation.
- Tokens are not written to the app's state or cache files.

**Limits to be aware of**

- The server does read access tokens, through `sf org display --verbose`.
- `POST /orgs/:org/open` normally returns a `frontdoor.jsp?sid=<token>` URL to the browser, so a token does reach the client on that action.
- The API has no authentication and does not check the `Host` header. Any local process can call it.
- `README.md`, `FEATURE_MATRIX.md` and some in-app text say verbose output is never requested and tokens never reach the browser. Those statements are out of date.
- Installers are unsigned. The updater verifies SHA-256 only when the release includes a checksum file, and the checksum comes from the same release.

Apex execution, record changes and deployments modify the org. The connected user's Salesforce permissions are the final access control.

## 9. Development, build and release

Requirements: Node.js 20+, Salesforce CLI, and at least one authorized org.

```bash
npm install
npm run dev          # client http://127.0.0.1:5173, API :4173
npm run typecheck
npm test             # server tests
npm run build        # server, client, desktop
npm start            # production build on http://127.0.0.1:4173
npm run dist:mac     # Apple Silicon DMG in release/
npm run dist:windows # x64 NSIS installer in release/
```

| Variable | Effect |
|---|---|
| `PORT` | Server port (default 4173) |
| `SF_CONSOLE_HOME` | Data directory |
| `SF_CONSOLE_MAX_CLI` | Concurrent CLI processes (default 4) |
| `SF_CONSOLE_NO_FAST_PATH` | `1` or `true` routes reads through the CLI |
| `SF_CONSOLE_LOG` | `off` disables request logging |

The Vite proxy targets port 4173, so changing `PORT` in development also needs a change in `client/vite.config.ts`.

**Desktop startup.** Electron adds common CLI locations to `PATH`, picks a free port, loads `server/dist/server.js` in its own process and opens a window on it. Only one instance runs at a time.

**Release.** Pushing a `v*` tag builds the macOS and Windows installers, generates checksums and publishes a GitHub Release. The in-app updater reads the latest release from `rahadulx0/sf-dev-console`.

**Tests.** 55 tests cover the CLI runner, state store, manifest builder, XML normalizer, diff, comparison logic, and the Apex, record write and org-deploy routes. They use stand-ins rather than a real org. There are no client tests.

## 10. Known issues and limitations

These come from reading the code. They have not been reproduced against a live org for this document.

**Org-to-org deploy**

- Metadata API retrieval puts custom fields inside the object file, so selected fields are compared and deployed as whole objects (`server/src/orgDeployCompare.ts`, `groupMetadataFiles`).
- Because no row is typed `CustomField` in that case, the rule that forces Profiles and Permission Sets into the deploy does not apply.
- Every component present in the source is preselected, including all retrieved Profiles and Permission Sets. Review the selection before deploying.
- Sandbox detection reads `isSandbox` from `sf org display`, which an earlier review found the command does not return. Sandboxes are then treated as production for validation.
- History status updates only while the result step stays open.
- The dependency scan covers Apex class references and custom field names only.

**Other**

- The editor reuses its local copy without checking the org. Refresh a component before editing if others may have changed it.
- A retrieval interrupted by a restart stays `running`.
- Retrieval records and their files are never pruned.
- `fast-xml-parser` is listed only in `server/package.json`, not in the root dependencies. Check that packaged installers include it.
