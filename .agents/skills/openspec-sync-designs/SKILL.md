---
name: openspec-sync-designs
description: Sync all of a change's durable design deltas into openspec/designs/ before archiving. Use when asked to sync designs or prepare design sync for archive, including changes with multiple designs/**/*.md documents. OpenSpec's spec sync and archive do not merge designs.
compatibility: Requires OpenSpec CLI 2.3.x and filesystem access.
metadata:
  author: rui
  version: "3.0"
---

Merge design deltas into durable documents, then verify every destination before the change moves.
This is an agent-driven merge: OpenSpec discovers files but does not parse or merge design content.

## 1. Resolve the change and paths

Use the change named by the user or unambiguously established in the conversation. Otherwise run
`openspec list --json` and ask the user to select; do not guess between changes.

Run `openspec status --change <name> --json`. Resolve:

- Change-local files from `changeRoot` and `artifactPaths.design.existingOutputPaths`.
- The proposal from `artifactPaths.proposal.existingOutputPaths`.
- Durable destinations from `planningHome.root`, under its `openspec/designs/` tree.

**Verification gate:** when the schema defines a `verify` artifact, `verify.md` in `changeRoot` must
hold exactly one column-1 `Decision: PASS` or `Decision: PASS WITH WARNINGS` line. Otherwise stop
before any write and report that the change returns to verification.

Read every reported design file, not just the first. Read the proposal's **Design Documents** inventory.
A missing design set is an error, not a no-op.

## 2. Check full coverage before editing

OpenSpec marks a glob artifact complete after one matching file exists. Status `done` is not evidence
that all planned documents exist or that their content is finished.

Compare the complete actual file set with the proposal inventory, then read all routing sections:

- Every listed document must exist and every actual document must be listed. Resolve unfinished
  placeholders and broken links between change-local design documents.
- Each inventoried destination must have exactly one nonempty `## Durable Design: <target>` section
  in its owning document. No undeclared targets or duplicate target ownership, even if deltas agree.
- Each document without destinations must explicitly say `No durable design impact.` and contain no
  durable delta sections. Missing sections without this marker are an error.
- Resolve target paths against `planningHome.root`. Reject targets that escape its `openspec/designs/`
  tree, including through symlinks. Compare normalized destinations to catch duplicate aliases.
- Read every existing destination and identify all ADDED/MODIFIED/REMOVED/REPLACED operations before
  any writes. Each `#### Section: <heading text>` key of a MODIFIED or REMOVED entry must match exactly
  one heading in the destination, and each ADDED `Placement:` anchor exactly one heading. A REPLACED
  subsection must be the only one for its target. Resolve ambiguous or unmatched keys and conflicting
  operations first. A new destination requires ADDED or REPLACED content; do not silently treat
  MODIFIED against a missing destination as creation.
- An entry body that gives edit instructions ("change X to Y", "add this line") instead of the
  section's content is an error: send it back to the design phase rather than interpreting it.

If any check fails, report source files and mismatches and stop before editing. When every document is
explicitly no-impact, report a successful no-op with the checked source list. Do not archive yourself.

## 3. Merge each owned destination

`## CONTEXT` explains the chosen approach and rationale. Read it to inform the merge, but never copy it
or the `## Durable Design:` routing heading into the durable document.

Use only the operations present:

- **ADDED:** insert the heading at the level and after the anchor its `Placement:` line names, then the
  body. If already present and equivalent, leave it unchanged; reconcile a matching heading/key to the
  intended content without duplicating it.
- **MODIFIED:** replace everything under the matched heading, down to the next heading of the same or
  higher level, with the entry body. Keep the heading itself. If already in the intended state, leave
  it unchanged.
- **REMOVED:** delete the named section and its subsections, preserving its siblings. Already absent is
  a no-op.
- **REPLACED:** write the fenced document as the whole destination, without the fence.

Entry bodies write their own headings at `#####` and deeper. Shift them so the shallowest one sits one
level below the section heading. Never copy `#### Section:` keys or `Placement:` lines into the
destination.

For Markdown, merge by headings. For OpenAPI, JSON Schema, or other structured formats, merge by natural
keys (for example, path + operation + schema), not Markdown headings. Preserve valid syntax and use
available format validation. Create missing destinations from ADDED content, following neighboring
conventions. Keep each diagram in the format the delta uses (Mermaid or `.drawio.svg`, per the
`technical-diagrams` skill); copy a delta's `.drawio.svg` files into the `diagrams/` folder beside the
destination document (for example `openspec/designs/api/diagrams/`) and keep its links working. A new
destination document also gets a row in `openspec/designs/README.md`; create that index when it is
missing. Merged content follows the `design-docs` skill's template and writing rules.

Merge synchronously while `changeRoot` still exists. If an error occurs after some writes, report the
partial results and stop; do not claim success or proceed to archive. A rerun should recognize already
applied operations and safely finish the remaining changes.

## 4. Verify and report

Re-read every destination and compare it with all intended operations. Confirm unrelated content was
preserved, structured files remain valid, and a second application would introduce no further changes.
Search each destination for leaked routing text: `## Durable Design:`, `### ADDED`, `### MODIFIED`,
`### REMOVED`, `### REPLACED`, `#### Section:`, `Placement:` and `No durable design impact.`. Any hit is
a failure. Run the `design-docs` lint on each destination with `--baseline HEAD` (the pre-merge
version, when the merge is not committed yet); new errors are a failure. Report a destination over about 4,000 words as a warning that it needs
a split by topic. If any mismatch remains, report it as a failure and block archive.

Report one row per source/destination with `synced`, `already synced`, `no-impact`, or `failed`, plus a
brief description of changed sections/keys. Include no-impact source documents even in mixed changes.
On complete success, the caller (normally `openspec-archive-change`, through the project's
`super-sdd-sync-designs` lifecycle action) continues with spec sync and the move. On any failure it must stop the archive. This skill never moves
the change.
