# Deploying dependencies with an org-to-org deployment

## Intent

When a selected component needs something the destination org lacks, or has in a different
version, name it and ask to deploy it in the same deployment. The aim (assumed) is that
deployments stop failing, or running against outdated code, because of a piece left behind.

## Behaviour (approved)

1. The user picks components in Org-to-org deploy and continues to Settings.
2. The app checks what the selection needs, including what those items need in turn.
3. It lists each dependency that is **missing** from the destination or **different** there,
   with its type and what needs it.
4. "Add and continue" includes the ticked items in the same comparison and deployment.
5. Items that cannot be added (managed package, standard) are shown as warnings.
6. If validation still fails on a missing component, offer to add it and retry.

Identical components are not listed. Apex test classes are not chosen for the user.

Builder's call, shown to the user: missing items start ticked; different items start unticked
and are labelled "Different", because deploying them overwrites the destination's version.

## Non-goals

- A guarantee that every dependency is found.
- Deploying record data.
- The "Deploy & validate" page, which already deploys a whole source folder.

## Constraints

- No arbitrary command endpoint; org names and metadata types stay allow-list validated.
- Nothing is added to a deployment without being listed and ticked.
- Deletions stay explicit, as today.
- Tests use the fake `sf`; no real org.

## Approaches

| Approach | Trade-off |
|---|---|
| Salesforce's `MetadataComponentDependency` (Tooling API), plus the existing source scan | Covers most types. Beta, 2,000 rows per query, no reports. **Chosen.** |
| Source scanning only | Works without the beta API, but needs a rule per kind of reference and misses many. |
| Validate, read the errors, add, repeat | Accurate for missing items, but slow and blind to items that differ. Kept only as step 6. |

## Left to the plan

Query batching around the row limit, how added items are retrieved from both orgs, which error
texts step 6 recognises, and what to show when the dependency query fails (the check must say it
did not run, never that there are no dependencies).
