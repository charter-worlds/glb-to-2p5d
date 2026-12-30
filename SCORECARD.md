# Release verification

Version 1.0.1 · 30 December 2026

| Check | Result |
| --- | --- |
| Shipcheck audit | 26 checked, 11 documented exclusions, zero unchecked. Hard gates A–D passed. |
| Package | The installable tarball includes the CLI, Godot reader, example, offline guide, license and localized READMEs. |
| Registration | Regression tests cover default pivots for all 497 permitted tile sizes. Fractional overrides are rejected. |
| Dependencies | Both npm trees audited clean. Dependabot covers Actions and both manifests. |
| Website | Seven handbook pages, search, the interactive case and all eight directions verified. |

See [the gate record](SHIP_GATE.md), [CI](https://github.com/charter-worlds/glb-to-2p5d/actions/workflows/ci.yml) and the [source line coverage report](https://charter-worlds.github.io/glb-to-2p5d/coverage/). The GitHub archive is the supported install path. The separate registry workflow requires manual enrollment.
