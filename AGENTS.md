# CV Scenario Studio

Check the checkout, `git status -sb` and relevant files first. Preserve unrelated work and confidential data. Use synthetic public examples. Reviews and previews are read-only unless edits are requested. Follow the current user's scope, delegation and stopping instructions. Each commit, push, merge, tag, release, deployment or discard requires explicit authorization.

## Read by task

Read the matching section first. Follow links for dependencies, terminology or conflicting evidence.

- **M1 / v0.1.0** — [code and contracts](docs/contributing.md#m1-code-and-contracts) maps the released app to its English specification. Check [task status](docs/superpowers/tasks/m1-tasks.md) when resuming M1.
- **Next Customer Demo requirements** — choose one [PRD chapter](docs/product/customer-demo/PRD.md#按任务选读). Consult the [glossary](GLOSSARY.md) for terms and the interview for history. Requirements approval grants no implementation authority.
- **Studio and exported player design** — [workflows and offline sketches](docs/product/studio/PRD.md), [technical contracts](docs/superpowers/specs/2026-12-24-studio-design.md) and [review evidence](docs/qa/2026-12-24-studio-review.md). Keep comparison sketches separate from runtime specifications.
- **A1 prototype** — [try the offline file](prototype/customer-demo-a/README.md) or [locate source and checks](prototype/customer-demo-a/README.md#原型维护). Keep prototype work separate from M1.
- **Order export experiment** — see the [standalone editor and export checks](prototype/export-poc/README.md). The experiment has its own outputs and leaves A1 and M1 intact.
- **Install** — use the [supported Node/npm pair](README.md#run-the-project) and `npm ci`. For cache issues or dependency changes see [setup](docs/contributing.md#setup-and-dependencies). Never change ownership of the user's npm cache.
- **Assets, packaging or QA** — see [verification by artifact](docs/contributing.md#verification). Preserve historical prototypes, licenses and evidence.

## Finish

- Source or tooling changes require `npm run typecheck` and `npm run build`. Add failing config/runtime cases first. Run `npm test` for M1 behavior and the [checks for the affected artifact](docs/contributing.md#verification).
- Keep [README](README.md) aligned with shipped behavior, commands and pending checks. For [docs changes](docs/contributing.md#documentation-changes), verify links and coverage. Keep this file limited to durable cross-task rules and routes.
- Inspect status, new files and the final diff. Run `git diff --check`. Report actual checks and limitations. Separate local work, remote publication, browser checks, Windows rehearsal and owner acceptance.
