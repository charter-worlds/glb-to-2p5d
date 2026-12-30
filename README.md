<p align="center">
  <a href="README.md">English</a> | <a href="README.ja.md">日本語</a> | <a href="README.zh.md">中文</a> | <a href="README.es.md">Español</a> | <a href="README.fr.md">Français</a> | <a href="README.hi.md">हिन्दी</a> | <a href="README.it.md">Italiano</a> | <a href="README.pt-BR.md">Português (BR)</a>
</p>

# glb-to-2p5d

Bake an animated GLB into eight orthographic sprite directions with fixed scale and a shared pivot. Runs offline on Windows, macOS and Linux with Node.js 22.12 or newer and npm.

## Quick start

From a source checkout, run the demo to create a moving cargo case and its sprite sheets.

```sh
npm ci
npm run demo
node src/cli.js inspect model.glb
node src/cli.js bake model.glb --out sprites --plan examples/actor.json
npm run verify
```

Use a self-contained GLB with embedded PNG or JPEG textures. Omit the plan for the default standing pose. The [guide](docs/guide.md) covers animation, sockets, material limits, Godot and Charter Worlds. See [releases](https://github.com/charter-worlds/glb-to-2p5d/releases) for installable packages.

## Threat model

Use trusted local assets. The CLI reads your model and optional plan, and writes only a fresh output directory and temporary staging files beside it. It never overwrites an existing pack. No network, accounts, telemetry, credentials or elevated permissions are needed for conversion. Large scenes can exhaust memory. File checks do not provide a sandbox.

## Support

The current 1.x series is maintained under the MIT license. See [security](SECURITY.md) and the [changelog](CHANGELOG.md). Asset rights stay with their owners.
