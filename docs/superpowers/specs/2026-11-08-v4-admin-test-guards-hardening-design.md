# Admin Master Data Test Guard Hardening — Design

**Date:** 2026-11-08

## Intent

Close two concrete nonblocking test gaps identified in independent reviews, without changing application behavior.

1. The existing real `missingMasterDataLabelLocales` unit suite covers nullish/blank values but not non-string values such as zero, false or objects. Its current implementation properly rejects them; a characterization test should keep that behavior covered.
2. The new Save feedback source guard checks that `await request(` precedes `await load(t.saved)` but would also pass with the mutation token absent because `indexOf` returns `-1`. Require both tokens to exist before asserting order.

## Approaches

1. **Selected: a small test-only patch.** Extend the existing real helper tests and strengthen the source guard. The tests remain focused, deterministic and dependency-free.
2. Alter production helper code or Save handlers solely to make tests RED. Rejected: behavior is already correct and changing production would introduce risk without a user requirement.
3. Build a new generalized source parser or mutation-test framework. Rejected as over-engineering.

## Constraints and verification

- Only two test files, no source/product logic. No new dependencies, `.env`, tooling changes, or runtime upgrades.
- The new unit characterization is expected to pass on the current helper: this is **not** a production-code RED→GREEN change. The source guard also should remain green, but an absent mutation token must now fail. Do not manufacture a failed production test or misreport TDD.
- Run focused test commands on the Node18 VPS, note their scope. Full Next/React/Flutter UAT remains NOT_RUN.
- Operate only on linked candidate worktree through VPS SSH Gateway node `vps-limited`, commit as NetCTC, no push/merge/deploy, preserve protected/dirty paths and V3/services.
