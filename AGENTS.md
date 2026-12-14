# Contributor instructions

## Scope and authority

- Read the current checkout, working tree, and relevant files before relying on chat history.
- The normative contract is `docs/superpowers/specs/2026-08-31-cv-scenario-studio-product-architecture-design.md`, revision 2026-12-14. Follow `docs/superpowers/plans/2026-08-31-cv-scenario-studio-m1-customer-demo.md` at the same revision.
- Implement one small, user-authorized increment at a time. The full plan is not permission to complete all stages. Explain each increment in plain English and stop at its agreed boundary.
- Update README.md to describe actual implemented behavior, commands, verification, and pending work. Grow this file with useful lasting rules as implementation advances; do not document imagined infrastructure.
- Leave changes uncommitted for user review. Commit, push, and merge require explicit authorization.

## Current implementation boundary

- The Stage 1 skeleton hosts a separately authorized 3D visual prototype under `src/visual/`. Its sample controls and 2D diagram do not establish M1 configuration, runtime, adapters, registered Side/Top views or delivery acceptance.
- New application code belongs in `src/`. Add folders and abstractions when they have an implemented responsibility.
- Preserve the retained prototype HTML/README files, scripts, tests, selected artwork, provenance, and QA records: they are still referenced by the build chain and tests. The user-authorized cleanup removed duplicate exports/archives and rejected artwork; do not restore those generated or unused files by default. Historical test passes do not establish revised M1 correctness.
- Keep generated DOCX/ZIP exports and Python/macOS caches out of Git. Check `git ls-files -ci --exclude-standard` after changing ignore rules; it must be empty. `.gitignore` does not untrack previously committed files.
- The project uses the MIT license in LICENSE; keep package metadata consistent with it.
- M1 is Customer Demo only: no authoring, backend, persistence, vehicle integration, or general rule engine.

## Development and verification

- Use Node 24.14+ within major 24 and npm 11. Use `npm ci` with the committed/reviewed lockfile. For deliberate dependency changes, update package.json and package-lock.json together and verify compatibility.
- Never repair or change ownership of the user's npm cache. If needed, use a task-owned temporary cache via `npm_config_cache`.
- Run `npm run typecheck` and `npm run build` for source/tooling changes. Build failures must propagate a nonzero exit code.
- `npm test` runs only M1 tests under `tests/config`, `tests/runtime`, `tests/adapters`, and `tests/presentation`. Keep the direct-file browser check (`node e2e/visual-prototype.cjs` after a build, prerequisites in README) separate from Vitest. Do not report an empty suite as passing behavior tests.
- Keep historical Node tests separate via `npm run test:prototype`. Future packaging tests must also have a separate build-dependent command.
- Add meaningful failing tests before implementing the next configuration/runtime behavior. Keep expected output fixtures independent from production maps.
- Inspect the final status and diff, including newly created files; run `git diff --check`. Report checks actually run and any remaining limitations.

## Boundaries for upcoming increments

- Preserve selection versus activation. Use the revised specification for twelve explicit bindings, eighteen legal activations, four selectable layouts and one active request.
- Apply REQ-23 and REQ-24. Use only the installed doors for `solo-2`, `solo-3`, `artic-3` and `artic-4`. Keep layout and order separate. Only Door 2 affects the shared example outputs. Check 36 layout/door combinations and 648 runtime activations when those suites are implemented.
- Keep Stroller directions distinct from the deferred stroller ON/OFF and self-service door controls. See `docs/decisions/001-vehicle-layouts-and-market-controls.md`. Keep 3D and 2D on a shared display state. A WebGL failure must not reset the session.
- The future reducer and projections must remain pure. Clocks, timers, audio, and browser effects belong in narrow adapters.
- The customer build must eventually run from an extracted single HTML without external assets or a server. Preserve the root-before-script order and local/embedded assets. The current build alone is not offline ZIP or Windows acceptance evidence.
