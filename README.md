# super-sdd

A custom OpenSpec workflow with adaptive design documents, durable design sync, and evidence gates.
Version 2.3.0.16: revision 16, checked against OpenSpec CLI 2.3.0 and compatible with 2.3.x.

![The super-sdd workflow from proposal.md to archive, with the design coverage check and the durable stores each archive step writes](diagrams/readme-workflow.drawio.svg)

Dashed lines without a label show where the design coverage check runs; dashed `writes` lines show
the durable tree each archive step updates.

`openspec-continue-change` creates the next artifact; `openspec-propose` prepares implementation
prerequisites. The design artifact is a set of files rather than a fixed document list, which is why
the coverage check hangs off four points: OpenSpec marks `designs/**/*.md` done as soon as one
matching file exists, so it can never tell you the set is complete. The check is agent-enforced, not
CLI validation, and it stops the next phase on missing or unlisted files, unfinished content, broken
design links, or conflicting destinations.

Apply reads every design file and tracks tasks.md. The schema owns every workflow rule. The only
thing `openspec/config.yaml` adds is two OpenSpec lifecycle actions, which hook super-sdd into the
built-in skills at points the schema cannot reach:

- `super-sdd-verify` on `change.apply.completed`: when apply reaches `all_done`, write verify.md.
- `super-sdd-sync-designs` on `change.archive.before`: `openspec-archive-change` runs
  `openspec-sync-designs` before it syncs specs and moves the change.

Both run in `auto` mode, so the agent acts without asking. The sync skill also runs on its own when
explicitly requested.

Two rules the arrows understate. The sync skill refuses to write unless verify.md holds a passing
`Decision:` line, and you never archive after a failed or incomplete sync, because OpenSpec's own
archive does not merge designs.

## Install

Prerequisites: OpenSpec CLI 2.3.x (lifecycle actions arrived in 2.3.0), plus the Superpowers skills for brainstorming, writing plans,
subagent-driven development, and verification. Those four are binding, so the relevant phase stops if
its skill is unavailable. Companion skills support TDD, worktrees, review, and debugging.

The schema and the sync skill also depend on two documentation skills, which super-sdd ships and
installs:

- `design-docs`: the per-kind template, writing rules, and `ste-lint` that the design phase and the
  sync skill apply to every durable document.
- `technical-diagrams`: Mermaid only for sequence, ER, and state diagrams; an editable `.drawio.svg`
  in a `diagrams/` folder beside the document for every flowchart, architecture, topology, and
  dependency map.

Their scripts need Node 20 or newer and git. The OpenSpec npm package itself needs Node 22.20 or
newer; the standalone OpenSpec binary needs no Node.

```toml
[tools]
"github:rayjp2010/super-sdd" = "2.3.0.16"
"npm:@fission-ai/openspec" = "2.3.0"
```

```bash
mise install
openspec init --scope project --tools claude   # OpenSpec's own setup; skip if the project has openspec/
super-sdd install
```

Since OpenSpec 2.1, `openspec init --tools <id>` installs OpenSpec's own skills globally unless you
pass `--scope project`. Either scope works: super-sdd's three skills always go into the project,
because they belong to its copy of the schema, and `openspec update` leaves them alone.

Setting OpenSpec up is OpenSpec's business, so `super-sdd install` does not pin the CLI, run `init`,
or generate skills. It installs super-sdd into a project that already has `openspec/`, and stops with
a message if that directory is missing. It warns, without blocking, when the CLI it finds is outside
the series this revision targets.

That leaves the project holding:

```
your-project/
  openspec/config.yaml                     replaced when untouched since openspec init, else merged with --force
  openspec/schemas/super-sdd/              schema.yaml and the five templates
  .agents/skills/openspec-sync-designs/    the project's one copy of the sync skill
  .agents/skills/design-docs/              design writing templates, rules, and ste-lint
  .agents/skills/technical-diagrams/       diagram rules and the draw.io render-and-lint script
  .claude/skills/<each skill above>        symlinks, when the project has a .claude directory
```

The mirror is keyed on `.claude` existing rather than `.claude/skills`, since a Claude project can
predate that subdirectory. A config.yaml carrying real project settings is never replaced. With
`--force`, the installer sets `schema: super-sdd` in it, appends the `lifecycle` block when the file
has none, and deletes the `operations.archive.guidance` entry that revision 15 and earlier used,
keeping every other line and comment. A file that already has its own `lifecycle` block without the
super-sdd actions is left alone, with a message to merge them by hand. The merge edits text rather
than parsing YAML, so it handles block-style mappings and lists only. On anything else, such as flow
style (`lifecycle: {...}`), it leaves the file alone and asks you to merge by hand. Nothing else is
overwritten without `--force`, which is also how you re-run the installer after `mise up`. The installer checks every destination before
its first write, so a refusal leaves the project unchanged. Without mise, run `bin/super-sdd install` from
a clone.

Use the CLI-generated OpenSpec skills rather than copying their implementations from another project,
and run everything from the project root. Outside a project that pins the CLI, where mise may hold
openspec with no active version, use `mise exec npm:@fission-ai/openspec@2.3.0 -- openspec ...`
instead of changing global settings.

```bash
openspec schema validate super-sdd --verbose         # after installing
openspec templates --schema super-sdd
openspec new change <change-id> --schema super-sdd

openspec status --change <change-id> --json          # inspecting a change in flight
openspec instructions design --change <change-id> --json
openspec instructions apply --change <change-id> --json
openspec validate <change-id> --type change --strict --json
openspec lifecycle actions                           # the two super-sdd hooks
```

## Versioning

Releases are `<openspec-version>.<super-sdd-revision>`: the OpenSpec CLI version this workflow was
checked against, then the workflow's own revision. `2.3.0.16` is revision 16 checked against OpenSpec
2.3.0, and the next revision is 2.3.0.17. Checking against a newer OpenSpec release moves the first
three fields while the revision carries on, as 1.14.3.15 became 2.3.0.16. Shorter pins take the
newest release under that prefix, so `= "2.3.0"` follows revisions for that OpenSpec release and
`= "2.3"` follows the series.

`VERSION` is the source of truth: four numeric fields, last field equal to `version:` in
`openspec/schemas/super-sdd/schema.yaml`, tag equal to `v$(cat VERSION)`. The release workflow
refuses to publish otherwise, then attaches a `git archive` tarball to a GitHub release.

## Adaptive designs

The proposal's Design Documents table inventories change-local paths, purposes, and durable targets,
and that inventory is the coverage contract. Pick the smallest useful set. These are examples, not
presets:

| Change | Possible change-local documents |
|---|---|
| Small refactor or docs change | designs/overview.md |
| Web checkout change | designs/checkout-ui.md, designs/payment-api.md |
| Batch ingestion change | designs/ingestion.md, designs/recovery.md |
| Multiple applications | designs/web/session.md, designs/api/authorization.md |

Every document uses the same small template. `CONTEXT` holds change-local decisions and alternatives.
`Durable Design: openspec/designs/<target>` sections carry the ADDED/MODIFIED/REMOVED/REPLACED content
that sync merges before archive. One document may own several destinations, but a destination has exactly
one owner per change, so cross-reference related documents instead of repeating decisions, and update
the inventory when the split changes. A document with no durable destination keeps brief context plus
the explicit `No durable design impact.` line.

Each delta entry is keyed by the exact heading it touches, and a MODIFIED entry carries the section's
complete new text, never edit instructions. For example, to change a retry limit in
`## Retry policy`, write the whole new section:

```markdown
### MODIFIED

#### Section: Retry policy

The job retries a failed call 5 times, with exponential backoff from 2 seconds.
```

not `「3 回」を「5 回」にする`. Sync can then replace the section mechanically and check that the
key matched exactly one heading. REPLACED carries a whole new document in a fence, for rewrites.

The change lifecycle has three rules that the CLI cannot see:

- Work that only exists after merge (deploys, real-environment checks, other teams) goes under
  `## Follow-ups` in tasks.md, without checkboxes, so apply can reach `all_done`.
- To abandon a change, delete its change directory. Nothing syncs, so durable specs and designs stay
  as they were.
- Edit `openspec/specs/` and `openspec/designs/` only through a change. Put that rule in the
  project's AGENTS.md or CLAUDE.md as well; the schema is only read once a change exists.

Paths inside a change start from the CLI-reported `changeRoot`. Durable targets start from
`planningHome.root` and stay inside its `openspec/designs/` tree; archive paths start from
`planningHome.changesDir`. Use `artifactPaths.design.existingOutputPaths` for discovery, and read
every path in apply `contextFiles`.

## Upgrade existing projects

Bump the pin in `mise.toml`, then run `mise install && super-sdd install --force`. That replaces the
schema and the three skills together, and drops the old `templates/archive.md`. It also merges the
current lifecycle block into an edited `openspec/config.yaml`. Then run `openspec update` to refresh
OpenSpec's own skills, which carry the lifecycle handling. The revision number is informational and
does not pin older changes to an older copy of the schema.

From revision 15 (OpenSpec 1.14):

1. Upgrade the OpenSpec CLI to 2.3.x first. Older CLIs ignore `lifecycle`, so on them nothing would
   run design sync before archive.
2. `super-sdd install --force` replaces the `operations.archive.guidance` entry with the lifecycle
   block. Kept together, archive would run the sync twice.
3. `openspec update` moves the project to the OpenSpec 2.x skills-only layout (one copy in
   `.agents/skills/`, links in `.claude/skills/`) and adds the `openspec` router skill. Commit the
   result.
4. In each active change, rewrite design MODIFIED entries as `#### Section: <heading>` plus the full
   new section text. The sync skill now refuses edit-instruction bodies. Move checklist tasks that
   wait on merge or deployment to `## Follow-ups`, and delete any interim `Decision:` line from
   verify.md.

From revision 14 or earlier:

1. In `openspec/config.yaml`, delete the super-sdd rules from `context` and the whole
   `operations.apply` block; the schema now carries them. Delete the old `operations.archive.guidance`
   entries; the installer adds the lifecycle block. Keep only project facts in `context`.
2. Delete any prepared `archive.md` in active changes. Revision 15 has no archive artifact; the
   verify.md gate moved into the sync skill.
3. `super-sdd install --force` now also installs `design-docs` and `technical-diagrams`, and
   replaces any copy the project already has. If the project has edited its own copy, diff it
   against the shipped one first and carry the edits back afterward.

The sync skill no longer reads a legacy single `design.md`. Before upgrading, migrate each active
legacy change:

1. Resolve `changeRoot` through status JSON. Move its design.md to designs/overview.md inside that
   root, preserving all context and durable delta sections. Split it further only when useful.
2. Replace Durable Design Impact in the proposal with Design Documents, listing every local document
   and its destinations. Use `none` for an explicit no-impact document.
3. Update design links in tasks and other artifacts, then re-run coverage and verification.

Leave archived changes untouched; sync never runs on them.

## Maintaining the schema

Templates define document structure and schema instructions define workflow rules. Project `context`
is injected into artifact instructions, `rules` adds per-artifact guidance, `operations` supplies
advisory apply and archive guidance, and `lifecycle` attaches actions to workflow hooks. Keep
super-sdd's own rules in the schema, so an adopting project's `context` holds only its own facts. The schema has no shared-context field, so the shared rules
repeat in each artifact instruction. Unknown schema keys are silently stripped, so do not invent
fields for gates, and check rendered instructions as well as schema validation.

Four CLI behaviors shape the design, all checked against 2.3.0:

- `instructions archive` is a reserved operation command that returns operation inputs, never an
  artifact's instruction or template. So the schema has no archive artifact, and the
  `change.archive.before` lifecycle action is what runs the sync skill before archive.
- `operations.*.guidance` is advisory: the archive skill follows an entry only when it judges it
  applicable. A lifecycle action in `auto` mode is an instruction the skill must handle at a fixed
  point, which is why revision 16 moved design sync there.
- Apply's `all_done` response replaces the schema's apply instruction with a generic "review or
  verify" line. The `change.apply.completed` action asks for verify.md at that point, and the sync
  skill's verify.md gate still keeps an unverified change from archiving.
- OpenSpec entity-escapes `<word>` placeholders that look like instruction-envelope tags, such as
  `<artifact>` and `<path>`. Use names like `<file-path>` in templates and instructions.

See the official
[schema reference](https://openspec.dev/docs/schemas/schema-yaml),
[customization guide](https://openspec.dev/docs/customize-schemas), and
[configuration reference](https://openspec.dev/docs/configuration/config-yaml).

Preserve these contracts when simplifying:

- Specs use capability directories, body-level SHALL/MUST, and level-4 Scenario headings. MODIFIED
  includes the full requirement and every scenario. New capabilities need a meaningful Purpose.
- No-spec changes set `skip_specs: true`; retiring a capability sets `retire_capabilities: true`.
- Only task checklists use checkboxes. Unique task IDs and removal Reason/Migration metadata are
  workflow conventions, not custom-schema CLI checks.
- Verify retains scope and commit prechecks and evidence decisions. Files existing does not mean
  those gates passed, and verify and archive happen after implementation, not during planning.

On CLI upgrades, check supported schema fields, glob output discovery, generated apply and archive
instructions, and how the built-in apply and archive skills handle `lifecycle`. `openspec update`
refreshes generated skills but leaves this custom schema and the three shipped skills alone, so
revalidate the schema and all five templates afterward.

Every release raises `version:` in `schema.yaml` and the last field of `VERSION` together, including
a release that only touches the installer. Checking against a new OpenSpec release also moves the
OpenSpec pin in this repository's `mise.toml`, which must equal the first three fields of `VERSION`.
That file pins the tools for working on super-sdd (the CLI and the Node version the diagram script
needs) and is left out of the release tarball. Run `mise install`, then `bash test/install_test.sh`,
which checks both pairings along with the installer's behavior.
