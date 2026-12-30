# Working on glb-to-2p5d

- Use Node.js 22.12 or newer and a clean checkout. Run `npm ci`, then `npm run verify`.
- Use `npm run demo` for a self-contained asset and a fresh output directory. Do not commit generated packs or local models.
- Preserve the eight view columns, row-major timing, straight alpha and shared scale. Add a regression test in `test/` for changes to rendering or manifest fields.
- To test the Godot 4 reader, set `GODOT_BIN` to the console executable before starting the tests.
- For the docs, install dependencies in both directories with `npm ci` and `npm ci --prefix site`. Run `npm run build --prefix site` and `node site/scripts/check.mjs`. Keep `docs/guide.md` usable offline.
- Release packages are distributed as GitHub assets. The npm registry workflow is a separate, manual action.
