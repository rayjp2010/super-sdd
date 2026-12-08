# Verification

Date: <YYYY-MM-DD>
Base branch: <branch this change merges into>
Implementation range: <BASE>..<HEAD>

## Structural Validation

| Command | Result | Evidence |
|---|---|---|
| openspec validate <change-id> --type change --strict --json | <pass/fail> | <fresh output summary> |

<!-- Add an openspec schema validate super-sdd --verbose row only when the change edits openspec/schemas/. -->

Design coverage: <pass, N documents and M targets; or fail, then one line per mismatch>

## Task Completion

<Completed/total, and the Follow-ups from tasks.md.>

## Validation Evidence

| Command or check | Result | Evidence or not-applicable rationale |
|---|---|---|
| <every command promised in tasks> | <pass/fail/n/a> | <fresh output summary> |

## Sync Readiness

| Kind | Source document | Durable destination | State |
|---|---|---|---|
| spec / design | <change-local path> | <target, or none> | will-sync / already-manually-synced / not-applicable |

## Deviations, Risks, And Lessons

<Brief findings and follow-ups, including blocking status; or None with rationale.>

Warnings: <None, or each item someone must act on after merge: sign-off, real-environment check, owned decision>

Decision: <PASS / PASS WITH WARNINGS / FAIL>
