# Release verification

Version 1.0.0, checked on Robot, 30 December 2026.

- Shipcheck audit counted 23 checks, 14 documented exclusions and zero unchecked items. Hard gates A through D passed.
- Separate checks passed for security documentation, published files, secrets, declared Node engines, dependency scanning, package contents and version.
- Nine Node tests passed with Godot 4.7 configured. The optional native test checks the sprite sheet, registration, scale and animation selection.
- The supported release artifact is the GitHub tarball. The manual npm release workflow requires trusted publishing enrollment. It does not prove registry publication.

See [the gate record](SHIP_GATE.md) for scope.
