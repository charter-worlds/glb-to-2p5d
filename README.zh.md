<p align="center">
  <a href="README.ja.md">日本語</a> | <a href="README.md">English</a> | <a href="README.es.md">Español</a> | <a href="README.fr.md">Français</a> | <a href="README.hi.md">हिन्दी</a> | <a href="README.it.md">Italiano</a> | <a href="README.pt-BR.md">Português (BR)</a>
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

将一个动画 GLB 烘焙成八个正交视角的精灵图。每个帧都保持相同的比例和中心点，因此角色的脚部在相机旋转时会保持固定。

![示例箱子的八个视图](docs/turnaround.png)

## 安装

在 Windows、macOS 或 Linux 上使用 Node.js 22.12 或更高版本和 npm。直接安装 [GitHub 发布版](https://github.com/charter-worlds/glb-to-2p5d/releases/tag/v1.0.2)。

```sh
npm install --global https://github.com/charter-worlds/glb-to-2p5d/releases/download/v1.0.2/glb-to-2p5d-1.0.2.tgz
glb-to-2p5d --version
```

## 烘焙您的第一个图集

选择一个包含嵌入式 PNG 或 JPEG 纹理的自包含 GLB 文件。首先检查模型，然后编写一个新的图集。

```sh
glb-to-2p5d inspect model.glb
glb-to-2p5d bake model.glb --out sprites
```

打开 `sprites/review.png` 以检查轮廓。在您的游戏中，使用 `sprites/lit.png`。清单记录了时间、投影的连接点和哈希值。漫反射、法线、遮罩和深度图集共享相同的网格。

要获取完整的示例，请从源代码检出后运行以下命令。演示程序会打印其预览的路径。

```sh
npm ci
npm run demo
npm run verify
```

[手册](https://charter-worlds.github.io/glb-to-2p5d/handbook/) 介绍了动画、帧和 Godot 的使用方法。[离线指南](docs/guide.md) 包含图集格式和材质限制。

## 威胁模型

使用受信任的本地资源。转换器读取模型和可选的图集，然后在其旁边写入一个新的目录和临时文件。它会拒绝现有的目标目录。转换过程在离线状态下进行，不涉及遥测、凭据或提升的权限。大型场景可能会耗尽内存。文件检查不提供沙盒环境。

## 支持

当前的 1.x 系列在 [MIT 许可](LICENSE) 下维护。资产权利归其所有者所有。请参阅 [安全策略](SECURITY.md) 和 [更改日志](CHANGELOG.md)。

由 <a href="https://mcp-tool-shop.github.io/">MCP Tool Shop</a> 构建
