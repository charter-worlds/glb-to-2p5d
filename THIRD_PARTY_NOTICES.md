# Third-Party Notices

`glb-to-2p5d` itself is licensed under the MIT License (see `LICENSE`). Visual and brand assets are licensed under CC BY 4.0 (see `ART.md`).

This package and its documentation site depend on third-party open-source packages whose licenses require attribution or redistribution notices, including **LGPL-3.0-or-later** (`libvips` prebuilds via `sharp`) and **MPL-2.0** (`lightningcss` in `site/`).

## Runtime Dependencies (`package-lock.json`)

### LGPL-3.0-or-later / Dual-Licensed Native & WebAssembly Prebuilds (`sharp` / `libvips`)

The `sharp` image processing library installs platform-specific prebuilt `libvips` binaries licensed under **LGPL-3.0-or-later** (or dual-licensed with Apache-2.0 / MIT). In accordance with LGPL-3.0 Section 4, users may replace or relink these dynamically loaded libraries, and corresponding source code is published upstream by the `sharp` and `libvips` projects (<https://github.com/lovell/sharp>, <https://github.com/libvips/libvips>):

| Package | Version | SPDX License |
| --- | --- | --- |
| `@img/sharp-libvips-darwin-arm64` | 1.3.5 | `LGPL-3.0-or-later` |
| `@img/sharp-libvips-darwin-x64` | 1.3.5 | `LGPL-3.0-or-later` |
| `@img/sharp-libvips-linux-arm` | 1.3.5 | `LGPL-3.0-or-later` |
| `@img/sharp-libvips-linux-arm64` | 1.3.5 | `LGPL-3.0-or-later` |
| `@img/sharp-libvips-linux-ppc64` | 1.3.5 | `LGPL-3.0-or-later` |
| `@img/sharp-libvips-linux-riscv64` | 1.3.5 | `LGPL-3.0-or-later` |
| `@img/sharp-libvips-linux-s390x` | 1.3.5 | `LGPL-3.0-or-later` |
| `@img/sharp-libvips-linux-x64` | 1.3.5 | `LGPL-3.0-or-later` |
| `@img/sharp-libvips-linuxmusl-arm64` | 1.3.5 | `LGPL-3.0-or-later` |
| `@img/sharp-libvips-linuxmusl-x64` | 1.3.5 | `LGPL-3.0-or-later` |
| `@img/sharp-wasm32` | 0.35.6 | `Apache-2.0 AND LGPL-3.0-or-later AND MIT` |
| `@img/sharp-win32-arm64` | 0.35.6 | `Apache-2.0 AND LGPL-3.0-or-later` |
| `@img/sharp-win32-ia32` | 0.35.6 | `Apache-2.0 AND LGPL-3.0-or-later` |
| `@img/sharp-win32-x64` | 0.35.6 | `Apache-2.0 AND LGPL-3.0-or-later` |

### Permissive Runtime Dependencies

| Package | Version | SPDX License |
| --- | --- | --- |
| `sharp` (and `@img/sharp-*` Apache-2.0 loaders) | 0.35.6 | `Apache-2.0` |
| `three` | 0.188.0 | `MIT` |
| `@emnapi/runtime` | 1.11.3 | `MIT` |
| `@img/colour` | 1.1.0 | `MIT` |
| `detect-libc` | 2.1.2 | `Apache-2.0` |
| `semver` | 7.8.6 | `ISC` |
| `tslib` | 2.9.1 | `0BSD` |

## Documentation Site Build Dependencies (`site/package-lock.json`)

The Astro/Starlight documentation site (`site/`, `private: true`, not published to npm) uses `sharp` (same `LGPL-3.0-or-later` `libvips` prebuilds above) and `lightningcss` (**MPL-2.0**, upstream <https://github.com/parcel-bundler/lightningcss>):

| Package | Version | SPDX License |
| --- | --- | --- |
| `lightningcss` | 1.33.0 | `MPL-2.0` |
| `lightningcss-android-arm64` | 1.33.0 | `MPL-2.0` |
| `lightningcss-darwin-arm64` | 1.33.0 | `MPL-2.0` |
| `lightningcss-darwin-x64` | 1.33.0 | `MPL-2.0` |
| `lightningcss-freebsd-x64` | 1.33.0 | `MPL-2.0` |
| `lightningcss-linux-arm-gnueabihf` | 1.33.0 | `MPL-2.0` |
| `lightningcss-linux-arm64-gnu` | 1.33.0 | `MPL-2.0` |
| `lightningcss-linux-arm64-musl` | 1.33.0 | `MPL-2.0` |
| `lightningcss-linux-x64-gnu` | 1.33.0 | `MPL-2.0` |
| `lightningcss-linux-x64-musl` | 1.33.0 | `MPL-2.0` |
| `lightningcss-win32-arm64-msvc` | 1.33.0 | `MPL-2.0` |
| `lightningcss-win32-x64-msvc` | 1.33.0 | `MPL-2.0` |
