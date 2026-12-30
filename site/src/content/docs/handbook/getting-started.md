---
title: Bake the example
description: Install the CLI and reproduce all 64 cells from the sample GLB.
sidebar:
  order: 1
---

## Install the GitHub package

Use Node.js 22.12 or newer with npm on Windows, macOS or Linux. The command downloads a versioned archive from [GitHub Releases](https://github.com/charter-worlds/glb-to-2p5d/releases/tag/v1.0.3). You need a connection to install dependencies. Conversion itself runs locally.

```sh
npm install --global https://github.com/charter-worlds/glb-to-2p5d/releases/download/v1.0.3/glb-to-2p5d-1.0.3.tgz
glb-to-2p5d --version
```

Expect `1.0.3`. To verify the download first, save the tarball and `SHA256SUMS.txt` from the same release. Compare the tarball's SHA-256 with its entry. Use `Get-FileHash` on Windows or `shasum -a 256` on macOS. You can install the verified local file with `npm install --global ./glb-to-2p5d-1.0.3.tgz`.

## Run the case

[Download case.tar.gz](/glb-to-2p5d/case.tar.gz) into an empty folder. The included reference pack is named `pack`. Keep it for comparison.

```sh
tar -xzf case.tar.gz
cd example
glb-to-2p5d inspect case.glb
glb-to-2p5d bake case.glb --out my-pack --plan case-plan.json
```

Find the one-second clip named `Unlatch` in the inspection result. In the bake result, check that `directions` and `frames` both equal 8. Open `my-pack/review.png` and compare the latch, the label and the case proportions with the [reference image](/glb-to-2p5d/example/pack/review.png).

The full sheet is 768 × 768 pixels. The review shows only the first pose. Open `my-pack/lit.png` to see the lid move down each column. If you bake again, choose another destination.

## Work from source

From a checkout of the [v1.0.3 source](https://github.com/charter-worlds/glb-to-2p5d/tree/v1.0.3), run the following commands.

```sh
npm ci
npm run demo
npm run verify
```

The demo prints a fresh directory under `out/`. Substitute `node src/cli.js` for the installed command when testing local changes. Run `npm ci` in both the project root and `site/` before building the handbook with `npm --prefix site run build`.
