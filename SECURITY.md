# Security policy

The latest 1.x release is supported. Use [private vulnerability reporting](https://github.com/charter-worlds/glb-to-2p5d/security/advisories/new) for a confidential report. Include the release, runtime, expected result and a minimal rights-cleared reproduction. We aim to acknowledge reports within seven days.

This is an offline conversion utility for trusted models. No telemetry or network access is needed. Run as a regular user. Files are decoded in process with Three.js and Sharp. The limits on input length, texture dimensions and output size do not bound the cost of every possible scene. Review untrusted files separately. Avoid output directories that other users can change while a bake is in progress.

Library recipes may read multiple local models and packs. The builder accepts relative paths beneath the recipe directory and copies only known pack files. Verify a library before opening its HTML. Use a trusted source for the checksums. A party that can replace the library can also replace its checksums. Review notes, tags and source metadata travel with the output. Copying a project path writes to the clipboard only when requested.

The manifest records model metadata and hashes. Review it and your asset licenses before distribution. The `--keep-rig` option copies the entire input GLB. Imported rig packs retain that copy. Pose reviews contain the drawings and projected joint data, and probes with `--pins` include mesh geometry. Keep these files in your working area. Use `deliver` to create a separate runtime folder. Socket names and library asset IDs remain visible in that folder. Verify the folder with `verify --runtime` and retain the receipt separately.
