# CV Scenario Studio

An offline customer demo for explaining how passenger requests and door states affect vehicle outputs. The target is a guided demonstration on a Windows laptop using Edge or Chrome.

## Current progress

**Step 1: project skeleton.** This is the first small part of Stage 1 in the [implementation plan](docs/superpowers/plans/2026-08-31-cv-scenario-studio-m1-customer-demo.md), revision 2026-09-08. Stage 1 is not complete.

Implemented in this step:

- A minimal React startup page with TypeScript.
- Vite development server and single-file production build.
- Strict type checking and a scoped Vitest configuration.
- Initial contributor instructions in [AGENTS.md](AGENTS.md).

There are no passenger controls, configuration validation, runtime transitions, timers, audio, or vehicle views yet. Existing files in `deliverables/` are historical prototypes and documentation, not builds of this new application.

## Run the project

Use Node.js **24.14 or newer within Node 24**, with npm 11. The `.nvmrc` file selects Node 24 for developers who use nvm; nvm is optional. Dependency installation requires internet access.

Open a terminal in this repository and run:

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. You should see **CV Scenario Studio** and **Project foundation**. Stop the development server with Ctrl+C.

`npm ci` installs the dependency versions recorded in `package-lock.json`. After the initial installation, you can normally start directly with `npm run dev`.

## Check and build

| Command | What it does |
| --- | --- |
| `npm run typecheck` | Checks TypeScript without generating files. |
| `npm test` | Runs only the future M1 config, runtime, adapter, and presentation suites. |
| `npm run test:prototype` | Runs the existing historical prototype tests separately. |
| `npm run build` | Checks types, then bundles the skeleton into `dist/index.html`. |
| `npm run preview` | Serves the production build locally after building. |

**There are currently zero M1 tests.** During this skeleton step, Vitest explicitly allows an empty suite and prints “No test files found.” A zero exit status here is only a runner setup check, not behavior coverage. Remove `passWithNoTests` when adding the first configuration tests.

The single-file build is the starting point for offline delivery. You can open `dist/index.html` directly in a browser. An extracted ZIP, resource-monitoring checks, and Windows Edge/Chrome acceptance belong to later stages and are not completed by this build.

### Step 1 verification — 2026-09-09

- `npm run build`: passed, including `tsc --noEmit`; generated one `dist/index.html` of approximately 192 KB with JavaScript and CSS embedded.
- `npm test`: runner started successfully and reported zero test files, as expected for this increment.
- `node --test tests/prototype-interactions.test.mjs tests/prototype-v4.test.mjs`: all 16 historical tests passed before implementation; those files were not changed.
- Local development page: title, startup content, and layout inspected in the Codex browser; no captured console errors or warnings.
- Direct `file://` browser verification: pending because the browser tool blocks local-file navigation. Static output inspection confirmed embedded scripts/styles and a module script that executes after document parsing. This does not replace a direct-file browser test.
- Dependency tree and lockfile versions matched; README links resolved; `git diff --check` passed.

The installation used a temporary npm cache. When registry connections reset, preferring IPv4 for the installation process allowed it to finish; no system network settings or user-cache ownership were changed.

## Understand the files, step by step

1. **`package.json`** names the tools and commands. **`package-lock.json`** records their exact resolved versions so another developer can reproduce the installation.
2. **`index.html`** provides the empty `root` element. The startup script appears after that element.
3. **`src/main.tsx`** finds `root` and asks React to render the startup page. It contains no simulation logic.
4. **`src/styles/app.css`** supplies the small amount of styling for this page, using local system fonts.
5. **`tsconfig.json`** catches type mistakes. **`vite.config.ts`** controls the development server and embeds the production JavaScript/CSS in one HTML file.
6. **`vitest.config.ts`** keeps future M1 tests separate from historical prototype and build-dependent packaging tests.

Conceptually: `index.html` → `src/main.tsx` → visible page. During a build, Vite gathers the page, React, and styles into `dist/index.html`.

Create domain, configuration, runtime, adapter, and component folders only when their first real files are implemented. Avoid empty placeholder modules.

## Next small increment

Continue Stage 1 with the domain/configuration contract: independent expected values, twelve explicit bindings, shared allowed directions, and package validation. Write the failing configuration tests first. Vehicle registration and startup/build validation remain Stage 1 work; runtime transitions belong to Stage 2.

After each agreed increment, update this README with what works, how to run it, what checks were performed, and what is still pending. Update AGENTS.md only when implementation introduces a useful lasting instruction.

## Source of truth

- [Normative English specification](docs/superpowers/specs/2026-08-31-cv-scenario-studio-product-architecture-design.md), revision 2026-09-08.
- [Implementation plan](docs/superpowers/plans/2026-08-31-cv-scenario-studio-m1-customer-demo.md), revision 2026-09-08.
- [Chinese specification translation](docs/superpowers/specs/2026-08-31-cv-scenario-studio-product-architecture-design-zh-CN.md).

The English specification governs M1 behavior. Older DOCX exports (retained in Git history) and prototype behavior can differ from this revision. In particular, do not copy v4's reversed Order C Driver Alert rule or its Normal-specific output exception.

Compatibility references: [Vite setup requirements](https://vite.dev/guide/), [Vitest requirements](https://vitest.dev/guide/), and official npm package metadata. The local toolchain was selected against Node 24.14.0 and npm 11.9.0; installed dependencies are pinned in the lockfile.

## Repository housekeeping

The user-authorized cleanup keeps the current English/Chinese Markdown specification, implementation plan, selected design/vehicle artwork, and historical QA records. Prototype v2/v3/v4 HTML and README files remain: the v3 build reads v2, the v4 build reads v3, and historical tests read v3/v4.

Removed from the current checkout:

- Five generated DOCX exports and two duplicate Markdown copies; authoritative documents remain under `docs/`.
- Three prototype ZIPs containing copies of the retained prototype folders. Open the retained HTML directly; the historical README extraction instructions apply when using an archived ZIP.
- Two rejected top-view images and the unused earlier design option. Selected artwork and provenance remain.
- Four tracked macOS `.DS_Store` files and one Python bytecode cache were removed from Git's index; local cache files may still exist.

This reduced tracked file content from about **23.91 MiB to 12.46 MiB (48%)**. Removed material is recoverable from commit `a7875d9`. Git history was not rewritten, so existing `.git` storage and full-history clone size do not shrink by that amount. `node_modules/` and `dist/` also remain local and are not part of these tracked-size totals.

`.gitignore` excludes dependencies, build/test output, macOS/Python caches, generated DOCX files under `docs/` and at the top of `deliverables/`, and ZIP archives at the top of `deliverables/`. Source files, selected assets, LICENSE, and the lockfile stay tracked. Git ignore rules do not automatically untrack previously committed files.

To check for that problem, run:

```sh
git ls-files -ci --exclude-standard
```

Expected: no output. To see the rule responsible for ignoring a particular path:

```sh
git check-ignore -v node_modules/react/package.json dist/index.html
```

## License

This project is licensed under the [MIT License](LICENSE), copyright 2026 BenSun08. Third-party dependencies retain their own licenses; generated vehicle artwork provenance is documented in [the asset notes](prototype/assets/v4-art-provenance.md).
