<p align="center">
  <a href="README.md">English</a> | <a href="README.zh.md">中文</a> | <a href="README.es.md">Español</a> | <a href="README.fr.md">Français</a> | <a href="README.hi.md">हिन्दी</a> | <a href="README.it.md">Italiano</a> | <a href="README.pt-BR.md">Português (BR)</a>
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

アニメーション化されたGLBファイルを、8方向の等角投影スプライトに変換します。各フレームでスケールとピボットを同じにすることで、カメラが回転してもキャラクターの足が地面にしっかりと固定された状態を保ちます。

![例となるコンテナの8つのビュー](docs/turnaround.png)

## インストール

Windows、macOS、またはLinuxで、Node.js 22.12以降とnpmを使用します。直接、[GitHubリリース](https://github.com/charter-worlds/glb-to-2p5d/releases/tag/v1.0.1)をインストールします。

```sh
npm install --global https://github.com/charter-worlds/glb-to-2p5d/releases/download/v1.0.1/glb-to-2p5d-1.0.1.tgz
glb-to-2p5d --version
```

## 最初のスプライトシートを作成

PNGまたはJPEGテクスチャが埋め込まれた、独立したGLBファイルを選択します。まずモデルを調べてから、新しいパックを作成します。

```sh
glb-to-2p5d inspect model.glb
glb-to-2p5d bake model.glb --out sprites
```

`sprites/review.png`を開いてシルエットを確認します。ゲームで`sprites/lit.png`を使用します。マニフェストファイルには、タイミング、投影されたアタッチメントポイント、およびハッシュが記録されます。アルベド、ノーマル、マスク、および深度のスプライトシートは、同じグリッドを共有します。

完全な例については、ソースコードをチェックアウトした後、次のコマンドを実行します。デモでは、プレビューへのパスが出力されます。

```sh
npm ci
npm run demo
npm run verify
```

[ハンドブック](https://charter-worlds.github.io/glb-to-2p5d/handbook/)では、アニメーション、フレーム、およびGodotエンジンについて説明します。[オフラインガイド](docs/guide.md)には、プランの形式とマテリアルの制限が含まれています。

## 脅威モデル

信頼できるローカルアセットを使用します。コンバーターは、モデルとオプションのプランを読み込み、その横に新しいディレクトリと一時ファイルを作成します。既存の宛先は拒否されます。変換は、テレメトリ、認証情報、または特権なしでオフラインで実行されます。大規模なシーンでは、メモリが不足する可能性があります。ファイルチェックは、サンドボックスを提供しません。

## サポート

現在の1.xシリーズは、[MITライセンス](LICENSE)のもとでメンテナンスされています。アセットの権利は、それぞれの所有者に帰属します。[セキュリティポリシー](SECURITY.md)と[変更履歴](CHANGELOG.md)を参照してください。

<a href="https://mcp-tool-shop.github.io/">MCP Tool Shop</a>
