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

GLBファイルを8つの正投影図に変換します。アニメーション作業用に編集可能なリグを保持し、各フレームでプロップがどこに配置されるかを確認し、レビュー済みのフレームをゲームに送信します。

![サンプルカーゴケースの8つのビュー](docs/turnaround.png)

## インストール

Windows、macOS、またはLinuxで、Node.js 22.12以降とnpmを使用します。[GitHubリリース](https://github.com/charter-worlds/glb-to-2p5d/releases/tag/v1.0.3)を直接インストールします。

```sh
npm install --global https://github.com/charter-worlds/glb-to-2p5d/releases/download/v1.0.3/glb-to-2p5d-1.0.3.tgz
glb-to-2p5d --version
```

## 最初のフレームを作成

PNGまたはJPEGテクスチャが埋め込まれた、独立したGLBファイルを選択します。まずモデルを調べてから、新しいパックを作成します。

```sh
glb-to-2p5d inspect model.glb
glb-to-2p5d bake model.glb --out sprites
```

`sprites/review.png`を開いてシルエットを確認します。ゲームで`sprites/lit.png`を使用します。マニフェストには、タイミング、投影されたアタッチメントポイント、ハッシュが記録されます。アルベド、ノーマル、マスク、深度のフレームは同じグリッドを共有します。

## 移動するアタッチメントを追跡

[インタラクティブなケース](https://charter-worlds.github.io/glb-to-2p5d/poses/)を試すか、[サンプル](https://charter-worlds.github.io/glb-to-2p5d/case.tar.gz)を解凍し、サンプルディレクトリ内で次のコマンドを実行します。

```sh
glb-to-2p5d bake case.glb --plan case-plan.json --keep-rig --out editable
glb-to-2p5d review editable --out preview
glb-to-2p5d deliver editable --out game
glb-to-2p5d verify game --runtime
```

`preview` → `index.html`を開きます。蓋が開くときの取っ手の動きを確認します。カメラを変更し、フレームを順番に確認し、Sprite Motion用にポーズを保存します。[ハンドブック](https://charter-worlds.github.io/glb-to-2p5d/handbook/)には、配置をリグに戻す方法が説明されています。[オフラインガイド](docs/guide.md)には、モーションカーブ、手描きの修正、ライブラリ、Godotについて説明されています。

## 脅威モデル

信頼できるローカルアセットを使用します。変換では、提供されたファイルを読み取り、新しいディレクトリに書き込みます。テレメトリ、認証情報、または管理者権限なしでオフラインで実行されます。大規模なシーンでは、メモリが不足する可能性があります。`--keep-rig`オプションを使用すると、完全なGLBがパックにコピーされます。編集可能なパックと作業ライブラリは非公開にしてください。ゲームファイルには`deliver`を使用します。

## サポート

現在の1.xシリーズは、[MITライセンス](LICENSE)に基づいて維持されます。アセットの権利は、それぞれの所有者に帰属します。[セキュリティポリシー](SECURITY.md)と[変更履歴](CHANGELOG.md)を参照してください。

Built by <a href="https://mcp-tool-shop.github.io/">MCP Tool Shop</a>
