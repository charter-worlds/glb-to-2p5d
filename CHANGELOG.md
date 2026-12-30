# Changelog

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
