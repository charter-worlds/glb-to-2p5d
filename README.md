<p align="center">
  <a href="README.md">English</a> | <a href="README.ja.md">日本語</a> | <a href="README.zh.md">中文</a> | <a href="README.es.md">Español</a> | <a href="README.fr.md">Français</a> | <a href="README.hi.md">हिन्दी</a> | <a href="README.it.md">Italiano</a> | <a href="README.pt-BR.md">Português (BR)</a>
</p>

<p align="center">
  <img src="docs/mark.svg" width="120" alt="">
</p>

# glb-to-2p5d

<p align="center">
  <a href="https://github.com/charter-worlds/glb-to-2p5d/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/charter-worlds/glb-to-2p5d/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://charter-worlds.github.io/glb-to-2p5d/coverage/"><img alt="Line coverage" src="https://charter-worlds.github.io/glb-to-2p5d/coverage.svg"></a>
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-2e766d"></a>
  <a href="https://charter-worlds.github.io/glb-to-2p5d/"><img alt="Website" src="https://img.shields.io/badge/website-Charter_Worlds-234756"></a>
</p>

Bake an animated GLB into eight orthographic sprite directions. Each frame keeps the same scale and pivot, so a character's feet stay planted as the camera turns.

![Eight views of the example cargo case](docs/turnaround.png)

## Install

Use Node.js 22.12 or newer and npm on Windows, macOS or Linux. Install the [GitHub release](https://github.com/charter-worlds/glb-to-2p5d/releases/tag/v1.0.2) directly.

```sh
npm install --global https://github.com/charter-worlds/glb-to-2p5d/releases/download/v1.0.2/glb-to-2p5d-1.0.2.tgz
glb-to-2p5d --version
```

## Bake your first sheet

Choose a self-contained GLB with embedded PNG or JPEG textures. Inspect the model first, then write a new pack.

```sh
glb-to-2p5d inspect model.glb
glb-to-2p5d bake model.glb --out sprites
```

Open `sprites/review.png` to check the silhouette. Use `sprites/lit.png` in your game. The manifest records timings, projected attachment points and hashes. Albedo, normal, mask and depth sheets share the same grid.

For a complete example, run the following commands from a source checkout. The demo prints the path to its preview.

```sh
npm ci
npm run demo
npm run verify
```

The [handbook](https://charter-worlds.github.io/glb-to-2p5d/handbook/) walks through animation, framing and Godot. The [offline guide](docs/guide.md) includes the plan format and material limits.

## Threat model

Use trusted local assets. The converter reads the model and optional plan, then writes a new directory and temporary files beside it. It refuses an existing destination. Conversion runs offline without telemetry, credentials or elevated permissions. Large scenes can exhaust memory. File checks do not provide a sandbox.

## Support

The current 1.x series is maintained under the [MIT license](LICENSE). Asset rights stay with their owners. See the [security policy](SECURITY.md) and [changelog](CHANGELOG.md).

Built by <a href="https://mcp-tool-shop.github.io/">MCP Tool Shop</a>
