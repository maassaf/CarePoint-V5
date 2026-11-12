# CarePoint V4 — ART-01 local transport report artifact filesystem safety

**Checkpoint:** 2026-11-12
**Branch:** fix/v4-report-artifact-symlink-20261112
**Base:** 3b420509460ed54af9a84437698e00f092745687
**Status:** LOCAL_REAL_FILESYSTEM_NEGATIVE_PASS; API BUILD/HTTP UAT PENDING.

## Risk fixed

The earlier non-production storage path at
`/tmp/carepoint-transport-reports` called writeFile/readFile/unlink
on predictable paths. An existing attacker-created root or leaf
symlink could redirect access. This is a conditional filesystem
hardening issue; no external exploit or live patient-data exposure
was demonstrated.

The corrected non-production path:

- Creates/opens the private root with O_DIRECTORY|O_NOFOLLOW;
  validates directory owner and mode 0700-or-stricter.
- Pins subsequent leaf operations to the opened directory inode
  with Linux `/proc/self/fd/<directory-fd>/<sha256-key>.csv`,
  preventing a root-symlink swap from redirecting a read/write/delete.
- Rejects any pre-existing leaf that is a symlink, hardlink
  (nlink>1), non-regular file, foreign-owned or group/world accessible.
- Reads with O_NOFOLLOW|O_NONBLOCK and validates the opened file
  descriptor before returning contents.
- Writes to unpredictable private O_CREAT|O_EXCL|O_NOFOLLOW
  temporary files, fsyncs and atomically renames inside the same
  pinned directory. Never overwrites a symlink target or external
  hardlinked sentinel.
- Deletes only a verified scoped directory entry; unlink itself
  does not follow leaf symlinks. Missing-file delete stays idempotent.
- Does not alter production GCP/OCI object-storage selection,
  object-key validation, or spreadsheet/CSV encoding policy.

The new private-directory descriptor implementation requires Linux
`/proc/self/fd`. Non-Linux non-production runtimes should be
explicitly evaluated before adoption; production cloud storage
paths are unaffected.

## RED/GREEN and real bounded filesystem evidence

- Before patch: **3/8 PASS**, 5/8 FAIL on malicious leaf/root
  symlinks, hardlinks, permissive root and no-follow source policy.
- After patch, and two new root-swap-after-open tests: **10/10 PASS**
  with Node 22.23.5 and actual file I/O in random isolated
  `mkdtemp` directories. External sentinel contents unchanged.
- Checks include normal CSV put/get/replace/delete, missing file
  behavior, unsafe keys, malicious root/leaf links, hardlinks,
  world-readable root and directory-fd swap races.
- TypeScript transpile syntax: **0 errors**; Git whitespace check:
  PASS. Transpilation is not a full TypeScript semantic typecheck.

## Boundaries

The test harness runs the actual transpiled service class with
the hardcoded artifact root substituted to an isolated private
test path; it does **not** modify real deployed artifact paths.
No Node API authenticated HTTP, cloud object storage integration
or production transport download/retention UAT took place. The
earlier phase16/19/21 legacy scripts require compiled application
artifacts or context that is not yet built on this standalone
feature worktree; their status is not production PASS.

No .env, secrets, real data, running V3, existing containers,
ports, protected Git branches or production report root modified.
