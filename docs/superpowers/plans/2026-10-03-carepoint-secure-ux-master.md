# CarePoint V4 Secure UX Simplification — Master Plan

Baseline: `CarePoint-V4@71017fd54d853e5c9176694f3d84c576f42d019b`

## Goal
Implement the four confirmed UX simplification opportunities in V4 while preserving backend authorization, consent, capability, proxy-authority and lifecycle semantics.

## Execution order
1. Bootstrap V4 CI and documentation.
2. Clinical Summary API Foundation.
3. Parallel:
   - Other Provider Capability Workspace
   - Doctor Patient Summary
   - Patient Health Overview
   - Transport Job Operations
4. Integrated regression.
5. Verification-before-completion.

## Global constraints
- Work only in `CarePoint-V4`.
- `CarePoint-New` remains reference-only.
- No new backend endpoint unless a verified contract gap exists.
- Preserve `RESTRICTED`, `EMPTY`, `READY`, `ACTION_REQUIRED`.
- Break Glass remains read-only.
- Scheduled Transport and Emergency remain separate state machines.
- TDD: RED → verify RED → minimal GREEN → suite → refactor → commit.
- Preserve EN/AR/FR/ES for new visible copy.

## Branch model
- `main`: stable V4
- `v4/development`: integration
- feature branches per workstream

## Final quality gate
- root Node build
- mobile_core analyze/tests
- four Flutter app analyzes
- four Flutter Web builds
- Patient Health Summary smoke
- Doctor Snapshot smoke
- Provider Capabilities smoke
- Transport Advanced Lifecycle smoke
- SELF/DEPENDENT regression
- Doctor allow/deny treatment relationship
- Other Provider capability/consent restrictions
- Ground/Air Transport and equipment PASS/FAIL
- lifecycle skip still rejected server-side
