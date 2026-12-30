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

将 GLB 烘焙成八个正交视图。保留一个可编辑的骨骼，用于动画制作，检查道具在每个视图中的位置，并将审核后的图表发送到您的游戏中。

![示例箱子的八个视图](docs/turnaround.png)

## 安装

在 Windows、macOS 或 Linux 上使用 Node.js 22.12 或更高版本和 npm。直接安装 [GitHub 发布版](https://github.com/charter-worlds/glb-to-2p5d/releases/tag/v1.0.3)。

```sh
npm install --global https://github.com/charter-worlds/glb-to-2p5d/releases/download/v1.0.3/glb-to-2p5d-1.0.3.tgz
glb-to-2p5d --version
```

## 烘焙您的第一个图表

选择一个包含嵌入式 PNG 或 JPEG 纹理的自包含 GLB。首先检查模型，然后编写一个新的包。

```sh
glb-to-2p5d inspect model.glb
glb-to-2p5d bake model.glb --out sprites
```

打开 `sprites/review.png` 以检查轮廓。在您的游戏中，使用 `sprites/lit.png`。清单记录了时间、投影的连接点和哈希值。漫反射、法线、遮罩和深度图表共享相同的网格。

## 跟随移动的连接点

尝试 [交互式示例](https://charter-worlds.github.io/glb-to-2p5d/poses/)，或解压 [示例](https://charter-worlds.github.io/glb-to-2p5d/case.tar.gz)，并在示例目录中运行这些命令。

```sh
glb-to-2p5d bake case.glb --plan case-plan.json --keep-rig --out editable
glb-to-2p5d review editable --out preview
glb-to-2p5d deliver editable --out game
glb-to-2p5d verify game --runtime
```

打开 `preview` → `index.html`。跟随手柄，观察盖子的打开过程。更改相机，逐个查看图表，并保存一个姿势用于 Sprite Motion。 [手册](https://charter-worlds.github.io/glb-to-2p5d/handbook/) 解释了如何将一个位置带回到骨骼中。 [离线指南](docs/guide.md) 涵盖了运动曲线、手绘校正、库和 Godot。

## 威胁模型

使用受信任的本地资源。转换会读取提供的文件并写入到一个新的目录中。它在离线状态下运行，不使用遥测数据、凭据或需要更高的权限。大型场景可能会耗尽内存。 `--keep-rig` 选项会将完整的 GLB 复制到包中。保留可编辑的包和工作库，并将其保密。对于游戏文件，使用 `deliver`。

## 支持

当前的 1.x 系列在 [MIT 许可](LICENSE) 下维护。资产权利归其所有者所有。请参阅 [安全策略](SECURITY.md) 和 [更改日志](CHANGELOG.md)。

由 <a href="https://mcp-tool-shop.github.io/">MCP Tool Shop</a> 构建
