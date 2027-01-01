# Deploy Dependencies Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In Org-to-org deploy, list what the selection needs that is missing or different in the destination, and deploy the ticked items with it.

**Architecture:** The server walks `MetadataComponentDependency` in the source org (plus the existing source scan), retrieves the candidates from both orgs and compares each one. "Add and continue" re-runs the existing compare with the added members, so diff, preview and deploy stay on one path.

**Tech Stack:** Fastify, `sf data query --use-tooling-api`, Vue 3, node:test, Playwright with the fake `sf`.

**Spec:** docs/superpowers/specs/2027-01-01-deploy-dependencies-design.md

## Global Constraints

- No new arbitrary command endpoint; org names through `safeOrg`, types through `safeType`.
- Nothing is added to a deployment without being listed and ticked. `missing` starts ticked; `different` starts unticked and is labelled "Different". Identical items are not listed.
- Deletions stay explicit; destructive keys are never dependency roots.
- A check that failed or was cut short says so. It never shows as "no dependencies".
- Apex test classes are never chosen for the user. Tests never touch a real org.

## Review Focus

1. The dependency query fails (beta API unavailable, no permission): the panel says the check did not run, and still lists what the source scan found. (Task 3)
2. The destination cannot be retrieved: nothing is called missing or different; the panel says the destination could not be read. (Task 3)
3. A component name containing `'` or `\`: the query is escaped, not broken. (Task 1)
4. Two classes that reference each other: the walk ends and each is listed once. (Task 1)
5. The selection changes while a check is running: the old list is not shown. (Task 5)

## Unverified against a real org

These follow Salesforce behaviour from memory, and the fake `sf` encodes the same assumption, so tests cannot catch a mistake. Check each against a disposable org before release:

- `RefMetadataComponentName` for custom fields, objects and validation rules lacks the object and `__c`.
- The `problem` texts in Task 6.
- A metadata-format `.object` file holding only some fields deploys with `CustomField` members in `package.xml`.

---

### Task 1: Walk the dependency index

**Files:** Create `server/src/dependencies/graph.ts`; test `server/src/dependencies/graph.test.ts`.

**Interfaces — Produces:**
```ts
export interface MemberRef { type: string; fullName: string }
export interface Found extends MemberRef { neededBy: string[] }            // "LightningComponentBundle:accountCard"
export interface Unavailable { type: string; name: string; reason: 'managed package' | 'unsupported type' | 'name not resolved' }
export function findReferences(cli: Pick<CliRunner,'execute'>, org: string, roots: MemberRef[]):
  Promise<{ found: Found[]; unavailable: Unavailable[]; truncated: boolean }>   // throws if a query fails
```
Queries: `data query --use-tooling-api --query <soql> --target-org <org>`, selecting `MetadataComponentId, MetadataComponentName, MetadataComponentType, RefMetadataComponentId, RefMetadataComponentName, RefMetadataComponentNamespace, RefMetadataComponentType`. First level filters by `MetadataComponentType = '<t>' AND MetadataComponentName IN (...)`; deeper levels by `MetadataComponentId IN (<ids>)`, so short names never have to be matched back. Batches of 100; a 2000-row answer splits the batch, and a single-item 2000-row answer sets `truncated`. `StandardEntity` is dropped silently. IDs become full names through the Tooling objects `CustomField` (`Account.Tier__c`, custom objects `Invoice__c.Total__c`), `CustomObject` (`Invoice__c`) and `ValidationRule` (`Account.Rule`); other types use the name as returned.

- [ ] **Step 1: Failing tests**, each with a `cli` stub that answers by query text:
  - `follows references of references`: LWC `accountCard` → ApexClass `AccountHelper` → CustomField id; asserts `found` is `AccountHelper` (neededBy `['LightningComponentBundle:accountCard']`) and `Account.Tier__c` (neededBy `['ApexClass:AccountHelper']`).
  - `ends on a cycle and lists each once`: `A`↔`B`, root `A`; `found` has only `B`.
  - `escapes quotes and backslashes`: root name `Bob's\Layout`; the recorded query contains `'Bob\'s\\Layout'`.
  - `reports managed and unresolvable items instead of listing them`.
  - `splits a full batch and flags a full single item`: asserts `truncated === true`.
- [ ] **Step 2:** `npm test -w @sf-console/server` — expected: FAIL, module not found.
- [ ] **Step 3:** Implement. A `visited` set of `type:fullName` and ids stops cycles; roots are never in `found`.
- [ ] **Step 4:** `npm test -w @sf-console/server` — expected: PASS.
- [ ] **Step 5:** Commit `feat: walk a component's dependencies`.

### Task 2: Compare one member, including those inside a file

**Files:** Create `server/src/dependencies/members.ts`; test `server/src/dependencies/members.test.ts`.

**Interfaces — Produces:**
```ts
/** Normalized content of one member in a retrieved metadata-format folder, or undefined if absent. */
export function memberContent(root: string, ref: MemberRef, typeDirMap: Record<string,string>): Promise<string | undefined>
export const CONTAINED: Record<string, { tag: string; file: (fullName: string) => string; name: (fullName: string) => string }>
```
`CONTAINED` covers `CustomField`→`fields`, `ValidationRule`→`validationRules`, `RecordType`→`recordTypes`, `ListView`→`listViews`, `WebLink`→`webLinks`, `CompactLayout`→`compactLayouts`, `FieldSet`→`fieldSets`, `BusinessProcess`→`businessProcesses` (all in `objects/<Object>.object`) and `CustomLabel`→`labels` (in `labels/CustomLabels.labels`). Other types use `groupMetadataFiles` and `normalizeMetadataContent`. Paths go through `stripUnpackagedWrapper`.

- [ ] **Step 1: Failing tests** on temp folders: `finds a field inside its object file`; `a field absent from an existing object is undefined`; `reads a whole bundle` (both files of an lwc contribute); `ignores formatting differences`.
- [ ] **Step 2:** run server tests — FAIL. **Step 3:** implement. **Step 4:** PASS. **Step 5:** commit `feat: read one metadata member from a retrieval`.

### Task 3: The dependencies route

**Files:** Modify `server/src/routes/orgDeploy.ts` (store `selections` on `StoredComparison`); test `server/src/routes/orgDeploy.test.ts`.

**Interfaces — Produces:** `POST /api/org-deploy/:id/dependencies`, body `{ keys: string[] }`, answers
```ts
{ checked: boolean; problem?: string; truncated: boolean;
  dependencies: { type: string; fullName: string; status: 'missing' | 'different'; neededBy: string[] }[];
  unavailable: Unavailable[] }
```
Roots: members of the ticked rows, plus nested members from the stored selections. Candidates: `findReferences` merged with `scanDependencies` over the ticked rows, minus anything already deployed by the ticked rows. Both orgs are retrieved with one `buildManifest` of the candidates; each is classed by `memberContent` (source only → `missing`, unequal → `different`, equal → dropped, not in source → `unavailable` "name not resolved").

- [ ] **Step 1: Failing tests:** `lists missing and different, drops identical`; `says the check did not run and keeps scanned classes when the query fails` (`checked:false`, `problem` set, the imported class still listed); `claims nothing when the destination cannot be read` (`checked:false`, `dependencies: []`, `problem` names the org); `rejects an unknown comparison`.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** PASS. **Step 5:** commit `feat: list a deployment's missing and different dependencies`.

### Task 4: Deploy a single field without claiming its whole object

**Files:** Modify `server/src/orgDeployCompare.ts`, `server/src/routes/orgDeploy.ts`; test `server/src/orgDeployCompare.test.ts`.

**Interfaces — Produces:** `buildDeployScope(sourceDir, groups, selectedKeys, destDir, destructiveKeys?, selections?: Selection[])`. For an `objects/<X>` or `labels/...` group whose container was not itself requested, `package.xml` lists the requested contained members instead of the container. Preview and deploy pass the stored selections.

- [ ] **Step 1: Failing test** `lists the requested field, not the whole object`: selections `CustomField: Account.Tier__c`; asserts `package.xml` contains `<name>CustomField</name>` and `<members>Account.Tier__c</members>` and not `<name>CustomObject</name>`. Second test: an explicit `CustomObject: Account` selection keeps `CustomObject`.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** PASS. **Step 5:** commit `fix: deploy the selected object members by name`.

### Task 5: Ask at deployment time

**Files:** Create `client/src/modules/orgDeploy/DependencyPanel.vue`; modify `OrgDeployPage.vue`, `DeploySettingsStep.vue`, `client/src/lib/types.ts`, `e2e/fake-sf/fake.cjs`, `e2e/orgDeploy.spec.ts`.

**Interfaces — Consumes:** Task 3's route. **Produces:** `addMembers(refs: MemberRef[]): Promise<void>` in `OrgDeployPage.vue`: merges the refs into `selections`, re-runs compare, restores the previous ticks, ticks the rows holding the added refs, and returns to Settings.

Panel (in Settings, above Mode): runs on entering and whenever ticks change; "Checking dependencies…"; heading "Missing or different in <target> (N)"; one checkbox per item labelled `<type> <fullName>`, "Different" badge, "needed by …"; button "Add and continue"; warnings for `unavailable`, `problem`, `truncated`; "No missing or different dependencies found" only when `checked && !truncated`. Validate and deploy buttons are disabled while it runs.

The fake answers dependency queries and writes extra files only when the manifest asks (so current tests are unchanged): `accountCard` (LWC) needs `AccountHelper` (dev only) and `Account.Tier__c` (dev only).

- [ ] **Step 1: Failing e2e tests:** `asks for missing dependencies and deploys them together` (select `accountCard`, both items ticked, Add and continue, Run preview shows `AccountHelper` and `Tier__c`, validate once); `a different dependency starts unticked`; `says when the check could not run` (control `dependencyQueryFails`); `drops a list made for an earlier selection`; `nothing is deployed until asked` (no `project deploy` call after the check).
- [ ] **Step 2:** `npm run e2e -- orgDeploy` — FAIL. **Step 3:** implement, discarding answers whose ticked keys no longer match. **Step 4:** PASS; add the panel to `e2e/contrast.spec.ts` in both themes. **Step 5:** commit `feat: ask to deploy dependencies with an org-to-org deployment`.

### Task 6: Offer what a failed validation names

**Files:** Create `client/src/modules/orgDeploy/missing.ts`; test `client/test/missing.test.ts`; modify `ExecuteResultStep.vue`, fake `report`, `e2e/orgDeploy.spec.ts`, `README.md`, `docs/TECHNICAL.md`.

**Interfaces — Produces:** `missingFromFailures(failures: { problem?: string }[]): MemberRef[]`, de-duplicated. Patterns: `no <Type> named <Name> found` → that type; `Invalid type: <Name>` and `referenced as '<Name>'` (Apex action) → `ApexClass`; `No module named markup://c:<name>` → `LightningComponentBundle`. Anything else gives nothing.

- [ ] **Step 1: Failing unit test** with one line per pattern plus `Variable does not exist: x` → `[]`.
- [ ] **Step 2:** `npm test -w @sf-console/web` — FAIL. **Step 3:** implement; the result step shows "Add <names> and review", which calls `addMembers` and never submits by itself. **Step 4:** PASS, plus e2e `a failed validation offers the component it names`.
- [ ] **Step 5:** Document the feature and its limits; `npm run typecheck && npm test && npm run e2e` — all PASS; commit `feat: offer to add components a validation reports missing`.
