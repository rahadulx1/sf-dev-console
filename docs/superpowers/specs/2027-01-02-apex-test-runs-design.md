# Apex test runs panel

**Why:** a test run already going in the org was invisible, so new runs failed without explanation.

**What:** the Apex tests page lists the org's test runs (`ApexTestRunResult`, Tooling API), including
runs started elsewhere, with class and method progress. It refreshes every 5 s while a run is queued
or running and every 30 s otherwise, only while the page is open and visible. Run tests stays
enabled, with a warning while a run is active. Polling is not recorded in Recent operations.

**Approaches:** reading the org's run records (chosen) against tracking only runs started from this
app, which would miss runs started anywhere else.

**Not included:** cancelling a run, listing the failed tests.
