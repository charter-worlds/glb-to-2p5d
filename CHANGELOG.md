# Changelog

## [1.0.2] - 2026-12-30

### Added

- Organize GLB clips and existing packs by asset, motion and take. Generate a recipe, build a portable library, reuse unchanged bakes and verify the result.
- Search tags and review states offline. Pin two takes, compare their timing and step through all eight directions. Tie each approval or rejection to the exact pack revision.
- Export animated PNG references and a Sprite Motion v3 project from a clip with `bake --sprite-motion`.
- Try the library on the handbook site or with the bundled cargo case. Chrome tests cover file access, downloads, timing and mobile layout.

### Compatibility

- Existing one-pack commands and the Godot reader remain supported. New manifests include the converter version in the tool metadata. Older version 1 packs can be imported directly.

## [1.0.1] - 2026-12-30

### Fixed

- Choosing a tile size such as 100 or 101 now rounds the automatic pivot to the nearest pixel edge. Explicit pivots still have to be integers. Plans that already worked keep their previous coordinates.
- The manual npm workflow checks for the local tarball matching its requested tag before invoking npm.

### Documentation and verification

- Added a searchable handbook, a cargo case example with a downloadable sprite pack and a Godot walkthrough.
- Added a regression test covering all 497 tile sizes from 16 through 512 and a CI coverage report.

## [1.0.0] - 2026-12-30

### Added

- Inspect self-contained GLB scenes and bake eight orthographic directions with a fixed pivot and physical scale.
- Sample named or indexed clips, including skeletal motion and morph targets. Project attachment points from named nodes.
- Export straight-alpha albedo, normal, mask, depth and lit PNG sheets with a shared depth range, timing, hashes and a direction strip.
- Load the lit sheet into Godot 4 and check a small animated cargo case offline.
