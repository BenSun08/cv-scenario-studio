# CV Scenario Studio

Check the checkout, `git status -sb` and relevant files first. Preserve unrelated work and confidential data. Use synthetic public examples. Reviews and previews are read-only unless edits are requested. Follow the current user's scope, delegation and stopping instructions. Each commit, push, merge, tag, release, deployment or discard requires explicit authorization.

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
