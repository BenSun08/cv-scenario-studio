# CV Scenario Studio

Explore how bus doors, indicators and the buzzer respond to passenger requests. The offline demos use illustrative data and never connect to a vehicle.

| Version | Where to start |
| --- | --- |
| **M1 · v0.1.0 · Chinese UI** | [Download and run](#download-v010) · [Presenter guide / 双语演示指南](deliverables/m1/README.txt) · [Release notes](CHANGELOG.md) |
| **Customer Demo A1 · English / 中文 · 已确认的展示基准** | [Try the offline prototype / 体验原型](prototype/customer-demo-a/README.md) · [新版需求与验收](docs/product/customer-demo/PRD.md#按任务选读) |
| **Order export PoC · 独立技术验证** | [Open the offline editor / 打开工程师原型](deliverables/Export-PoC/Engineer.html) · [操作、样例与验证范围](prototype/export-poc/README.md) |
| **Studio · Design approved · 设计已确认** | [产品设计与当前阶段](docs/product/studio/PRD.md) · [10 份离线草图](docs/product/studio/sketches/index.html) · [技术设计](docs/superpowers/specs/2026-12-24-studio-design.md) · [架构评审与验证基线](docs/qa/2026-12-24-studio-review.md) |

## Download v0.1.0

[Offline ZIP](https://github.com/BenSun08/cv-scenario-studio/releases/download/v0.1.0/CV-Scenario-Studio-M1.zip) · [SHA-256](https://github.com/BenSun08/cv-scenario-studio/releases/download/v0.1.0/CV-Scenario-Studio-M1.zip.sha256)

1. Download both named files from Assets. The automatic source archives require a development build.
2. In PowerShell, compare `Get-FileHash .\CV-Scenario-Studio-M1.zip -Algorithm SHA256` with the first field of the checksum file. Stop if they differ.
3. Use **Extract All**, disconnect and open `CV-Scenario-Studio.html` in Edge or Chrome. You only need the browser.

### Try M1 in one minute

Start with Order A and three closed doors. Choose **Order C → 轮椅 → 下车**. Selection alone has no output. Open **2 门** to stop the 1.5 s buzzer and clear the driver alert. Close it to restore the alert and restart the buzzer. Other installed doors leave these outputs unchanged.

M1 has three selectable orders, four layouts and one active request. Use the door switches to operate doors. Rotate the silver/blue model, zoom or switch to Side and Top without resetting the session. Both flat views work without WebGL. For resets, sound and event history see the [presenter guide](deliverables/m1/README.txt).

## Run the project

The npm development server and packaged ZIP target M1. For A1, use the [prototype source and build instructions](prototype/customer-demo-a/README.md#原型维护).

Prefer Node 24.14+ (24.x) with npm 11. For existing Node 20 environments, use 20.19+ (20.x) with npm 10 and the reviewed lockfile. The default in [`.nvmrc`](.nvmrc) is 24. [Node 20 is end-of-life](https://nodejs.org/en/about/eol). Vite requires at least 20.19.0 on that line, and the test suite pins Vitest 4 for compatibility.

```sh
npm ci
npm run dev
```

Open the printed loopback URL. The initial install usually requires network access. For a standalone build run `npm run build` and open `dist/index.html`. To create the ZIP and checksum in `deliverables/`, run `npm run package:offline` followed by `npm run verify:package`.

## Visual verification

Run `npm test` for M1 behavior or `npm run verify` for the full M1 suite with Chrome and WebGL 2. The [verification guide](docs/contributing.md#verification) maps each artifact to its checks, including the separate A1 checks.

The original M1 verification used Node 24.14.0 and npm 11.21.1. [Recorded macOS Chrome evidence](docs/qa/m1-delivery-verification.md) applies to the tested archive. **Windows Edge and Chrome rehearsal, physical audio checks and product owner acceptance remain pending.** Save observations in a copy of the [rehearsal form](deliverables/m1/REHEARSAL.md) with the tested hash.

## Contributing

[Agent instructions](AGENTS.md) · [Studio design and contracts](docs/contributing.md#studio-design-and-contracts) · [Verification by artifact](docs/contributing.md#verification) · [M1 code map](docs/contributing.md#m1-code-and-contracts) · [M1 task status](docs/superpowers/tasks/m1-tasks.md) · [Deferred work](docs/backlog/next-version.md)

## License

[MIT](LICENSE) © 2026 BenSun08. The offline HTML embeds third-party notices. See [dependencies and licensing](docs/contributing.md#setup-and-dependencies) and [vehicle asset provenance](src/assets/vehicle/README.md).
