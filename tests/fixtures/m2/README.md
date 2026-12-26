# M2 experimental S2 fixtures

Only synthetic DEMO-ARCH-001 inputs. These format 2 files came from the offline editor’s Save action. They are compatibility inputs, with no release or customer status.

| File | Door 2 outside | Inside | Independent expectation | SHA-256 |
| --- | ---: | ---: | ---: | --- |
| demo-v2-5s.cvproj | 5 s | 7 s | 5 s | `c63d33cd07b423acc940efb5270fae1cb9e4f783b9baf25cb762424934f304f7` |
| demo-v2-3s.cvproj | 3 s | 7 s | 5 s | `9964a2cf66f84225ab12635ab6218291987d3f0584d5c34c7a45fb849fe21fc6` |

The M2 reader accepts two uncompressed canonical ZIP entries, `manifest.json` and `project.json`, up to 2 MiB total. It verifies the structure, sizes, SHA-256, capability set, references and engine/resource versions. Keep both files unchanged when evolving the schema. The [project tests](../../studio/project.test.ts) compare both full objects and bytes. They construct experimental format 1 in memory to test copy-only migration from seconds to milliseconds, failure recovery and refusal by the older reader.
