# Contributor instructions

## Scope and authority

- Read the current checkout, working tree, and relevant files before relying on chat history.
- The normative contract is `docs/superpowers/specs/2026-08-31-cv-scenario-studio-product-architecture-design.md`, revision 2026-12-15. Follow `docs/superpowers/plans/2026-08-31-cv-scenario-studio-m1-customer-demo.md` at the same revision.
- Use the current user authorization for scope, delegation, Git and stopping conditions. A previous session's grant does not carry over. Resume from `docs/superpowers/tasks/m1-tasks.md` after checking the actual checkout.
- Update README.md to describe actual implemented behavior, commands, verification, and pending work. Grow this file with useful lasting rules as implementation advances; do not document imagined infrastructure.
- Keep unrelated edits intact. Distinguish local commits and integration from remote publication, main, tags and releases. Require explicit authority for each.

## Current implementation boundary

- The approved `dd33461` 3D presentation is part of M1. Preserve the silver/blue geometry, camera controls and three-column design. Use registered, embedded Side and Top images for all four layouts independently of WebGL. See ADR-002.
- New application code belongs in `src/`. Add folders and abstractions when they have an implemented responsibility.
- Preserve the retained prototype HTML/README files, scripts, tests, selected artwork, provenance, and QA records: they are still referenced by the build chain and tests. The user-authorized cleanup removed duplicate exports/archives and rejected artwork; do not restore those generated or unused files by default. Historical test passes do not establish revised M1 correctness.
- Keep generated DOCX/ZIP exports and Python/macOS caches out of Git. Check `git ls-files -ci --exclude-standard` after changing ignore rules; it must be empty. `.gitignore` does not untrack previously committed files.
- The project uses the MIT license in LICENSE. Keep package metadata consistent with it and check bundled notices on dependency changes. The Fiber license copy under `docs/licenses/` is version-specific.
- M1 is Customer Demo only: no authoring, backend, persistence, vehicle integration, or general rule engine.

## Development and verification

- Use Node 24.14+ within major 24 and npm 11. Use `npm ci` with the committed/reviewed lockfile. For deliberate dependency changes, update package.json and package-lock.json together and verify compatibility.
- Never repair or change ownership of the user's npm cache. If needed, use a task-owned temporary cache via `npm_config_cache`.
- Run `npm run typecheck` and `npm run build` for source/tooling changes. Build failures must propagate a nonzero exit code.
- `npm test` runs only M1 tests under `tests/config`, `tests/runtime`, `tests/adapters`, and `tests/presentation`. Keep direct-file browser verification separate from Vitest. The historical `e2e/visual-prototype.cjs` applies only to `dd33461`. Do not report an empty suite as passing behavior tests.
- Keep historical Node tests separate via `npm run test:prototype`. Run `npm run test:package` separately after `npm run package:offline`. Keep the generated ZIP, checksum and extracted copy out of Git. Do not alter a rehearsal template to record a result for an older digest.
- `npm run verify` runs the full local suite. Keep acceptance tests on the verified extraction, monitor failed requests as well as successful loads, and separate isolated negative fixtures. A browser run cannot stand in for the Windows rehearsal or product decision.
- Add meaningful failing tests before implementing the next configuration/runtime behavior. Keep expected output fixtures independent from production maps.
- Inspect the final status and diff, including newly created files; run `git diff --check`. Report checks actually run and any remaining limitations.

## M1 invariants

- Preserve selection versus activation. Use the revised specification for twelve explicit bindings, eighteen legal activations, four selectable layouts and one active request.
- Apply REQ-23 and REQ-24. Use only the installed doors for `solo-2`, `solo-3`, `artic-3` and `artic-4`. Keep layout and order separate. Only Door 2 affects the shared example outputs. Check 36 layout/door combinations and 648 runtime activations against independent expectations.
- Keep Stroller directions distinct from the deferred stroller ON/OFF and self-service door controls. See `docs/decisions/001-vehicle-layouts-and-market-controls.md`. Keep 3D and 2D on a shared display state. A WebGL failure must not reset the session.
- The reducer and projections must remain pure. Clocks, timers, audio, and browser effects belong in narrow adapters.
- The customer build must run from an extracted single HTML without external assets or a server. Preserve the root-before-script order and local/embedded assets. Verify the exact archive by hash and fresh extraction. Report browser automation, target Windows rehearsal and owner acceptance independently.
