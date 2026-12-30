# Release verification

Version 1.0.3 · 30 December 2026

| Check | Result |
| --- | --- |
| Shipcheck audit | 26 checked, 11 documented exclusions, zero unchecked. Hard gates A–D passed. |
| Package | The installable tarball includes the CLI, Godot reader, example, offline guide, license and localized READMEs. |
| Tests | 88 passed locally with Godot and browser checks enabled. The CI matrix also runs the portable suite on Windows, macOS and Linux. |
| Rig | Moved packs, independent track clocks, exact keys, Armature rotation curves, nonuniform bone scale and stale Sprite Motion placements exercised. |
| Delivery | Copied layer hashes, approval changes, omitted masters, damaged files, extra files and socket registration in the Godot 4 reader checked. |
| Viewer | Chrome opened offline projects, compared takes, checked mobile width and downloaded a pose with the expected skeleton. |
| Dependencies | Both npm trees audited clean. Dependabot covers Actions and both manifests. |
| Website | Nine handbook pages, Pagefind, the case, two continuous takes, the pose viewer and the interactive library. All localized README links and commands checked. |

See [the gate record](SHIP_GATE.md), [CI](https://github.com/charter-worlds/glb-to-2p5d/actions/workflows/ci.yml) and the [source line coverage report](https://charter-worlds.github.io/glb-to-2p5d/coverage/). The GitHub archive is the supported install path. The separate registry workflow requires manual enrollment.
