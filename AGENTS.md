# CV Scenario Studio

Check the checkout, `git status -sb` and relevant files first. Preserve unrelated work and confidential data. Use synthetic public examples. Reviews and previews are read-only unless edits are requested. Follow the current user's scope, delegation and stopping instructions.

## Milestone authorization

An explicit request to deliver a named milestone authorizes repeated in-scope implementation, tests, commits, feature-branch pushes, PRs, controlled remote builds, CI fixes, reviews and verified PR merges into `main` until handoff or revocation. Respect narrower instructions. Outside that grant, get explicit approval before committing, pushing, merging or delivering. Keep pre-existing edits out of commits unless authorized.

- Continue eligible work when a dependency is blocked. Escalate material product or architecture changes, new costs and owner decisions. Get explicit permission before discarding work or taking destructive actions. Stop at the milestone boundary.
- Merge only through a PR with current passing checks, resolved review findings and all repository protections satisfied. Missing checks never count as success. Never bypass or weaken protections, tests or acceptance criteria. Follow the [CI rollout](docs/planning/plan.md#持续集成与合并).
- Prepare internal packages autonomously. Automate tagging, release, deployment or distribution only for explicitly authorized operations, artifacts and destinations after applicable [release gates](docs/planning/plan.md#发布评审). Keep internal files out of public artifacts. Customer delivery needs its own authorization.

## Milestone metrics

For every authorized milestone, [record the nine metrics](docs/qa/milestone-metrics.md) automatically, without waiting for a reminder. In the primary checkout run `npm run metrics -- start M<N>` once at authorization. Resume the existing record across sessions and PRs. Capture evidence, exclusions and gaps as work proceeds.

| Metric | Count |
| --- | --- |
| Autonomous Completion | Fully evidenced parent tasks over all planned parents. Separate conditional completions. |
| Human Interventions | Requests for owner input, including unanswered requests. |
| Unnecessary Approvals | Requests for human approval with no decision value, a subset of interventions. |
| Unnecessary Stops | Voluntary stops while authorized work could continue. |
| Recovery Failures | Failed resumptions over genuine new-session attempts. |
| Regression | Distinct confirmed regressions introduced, including those fixed. |
| False Completion | Distinct parents claimed complete before meeting acceptance, including later corrections. |
| Rework | Distinct parents requiring correction after owner acceptance, with details. |
| Usage | Elapsed time including waits, available token, CI and cost data with sources. |

At technical handoff, after integration verification and before cleanup or the final reply, run `npm run metrics -- finish M<N>`. Check the snapshot and comparison, report their paths and gaps. Use zero only for observed absence. Keep unknowns, unsampled recovery and pending acceptance distinct. On owner acceptance or subsequent rework, record a dated follow-up and run `npm run metrics -- compare` without changing the original snapshot. Keep all actual records in ignored `deliverables/internal/`, out of Git, CI uploads and packages.

## Branches and worktrees

- Start each milestone PR from current `origin/main`. Before merging, verify the reviewed head is unchanged. GitHub may automatically delete the remote branch on merge. Keep a local copy until verification is complete.
- At handoff, fetch and verify each PR merged into `main`. For a squash merge, compare the reviewed head's tree with its merge result when the branch was up to date. Fast-forward a clean local `main` and verify its commit matches live remote `main`. Preserve and report any divergence or local changes.
- Remove only explicitly authorized, unchanged branches and temporary worktrees after verifying integration. Check for other open PRs, later commits, uncommitted and ignored files, including evidence and internal packages. Preserve unique work and report anything left behind.

## Read by task

Choose the artifact first. See the [documentation index](docs/README.md) for scope and version boundaries. Read only the matching task and its linked contracts, then expand to dependencies or conflicting evidence as needed.

- **Studio M2–M8** — start with [status and task IDs](docs/planning/todo.md#当前状态). Check the parent, prerequisites, group check and [latest evidence](docs/planning/todo.md#执行记录). The [execution plan](docs/planning/plan.md#里程碑与交接) defines scope and exit criteria. Baseline approval alone grants no implementation authority.
- **Studio design or exported player** — choose one [module and contract](docs/architecture/README.md#按业务模块查找设计与验收). Use the [Studio PRD](docs/product/studio/PRD.md#文档边界) for authoring, the [customer PRD](docs/product/customer-demo/PRD.md#按任务选读) for playback and the [glossary](docs/glossary.md) for terms. Sketches and prototypes illustrate behavior.
- **M1 / v0.1.0** — [code and contracts](docs/contributing.md#m1-code-and-contracts) maps the released app to its English specification. Its [task status](docs/archive/m1/tasks.md#当前状态), branch notes and “M2 discovery” refer to the original release.
- **A1 prototype** — [try the offline file](prototype/customer-demo-a/README.md) or [locate source and checks](prototype/customer-demo-a/README.md#原型维护). Keep prototype work separate from M1.
- **Order export experiment** — see the [standalone editor and export checks](prototype/export-poc/README.md). The experiment has its own outputs and leaves A1 and M1 intact.
- **Install** — use the [supported Node/npm pair](README.md#run-the-project) and `npm ci`. For cache issues or dependency changes see [setup](docs/contributing.md#setup-and-dependencies). Never change ownership of the user's npm cache.
- **Assets, packaging or QA** — see [verification by artifact](docs/contributing.md#verification). Preserve historical prototypes, licenses and evidence.

## Finish

- Source or tooling changes require `npm run typecheck` and `npm run build`. Add failing config/runtime cases first. Run `npm test` for M1 behavior and the [checks for the affected artifact](docs/contributing.md#verification).
- When implementing a Studio task, follow the [completion criteria](docs/planning/plan.md#通用完成条件) and record progress in [the tracker](docs/planning/todo.md#执行记录). Keep [README](README.md) aligned with shipped behavior, commands and pending checks. For [docs changes](docs/contributing.md#documentation-changes), verify links and coverage. Keep this file limited to durable cross-task rules and routes.
- Inspect status, new files and the final diff. Run `git diff --check`. Report actual checks and limitations. Separate local work, remote publication, browser checks, Windows rehearsal and owner acceptance.
