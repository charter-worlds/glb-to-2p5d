<p align="center">
  <a href="README.ja.md">日本語</a> | <a href="README.md">English</a> | <a href="README.es.md">Español</a> | <a href="README.fr.md">Français</a> | <a href="README.hi.md">हिन्दी</a> | <a href="README.it.md">Italiano</a> | <a href="README.pt-BR.md">Português (BR)</a>
</p>

# glb-to-2p5d

将一个动画 GLB 烘焙成八个正交方向的精灵图，具有固定的缩放比例和一个共享的中心点。可在 Windows、macOS 和 Linux 上离线运行，需要 Node.js 22.12 或更高版本以及 npm。

## 快速入门

从源代码检出后，运行演示程序以创建一个移动的货物箱及其精灵图。

```sh
npm ci
npm run demo
node src/cli.js inspect model.glb
node src/cli.js bake model.glb --out sprites --plan examples/actor.json
npm run verify
```

使用包含嵌入式 PNG 或 JPEG 纹理的自包含 GLB 文件。省略默认站立姿势的计划。该[指南](docs/guide.md)涵盖动画、插槽、材质限制、Godot 和 Charter Worlds。请参阅[发布](https://github.com/charter-worlds/glb-to-2p5d/releases)以获取可安装的软件包。

## 威胁模型

使用受信任的本地资源。命令行工具读取您的模型和可选计划，并仅写入一个新的输出目录以及其旁边的临时暂存文件。它绝不会覆盖现有的包。转换过程不需要网络、帐户、遥测数据、凭据或更高的权限。大型场景可能会耗尽内存。文件检查并不能提供沙盒环境。

## 支持

当前的 1.x 系列在 MIT 许可下维护。请参阅[安全](SECURITY.md)和[变更日志](CHANGELOG.md)。资产所有权归其所有者所有。
