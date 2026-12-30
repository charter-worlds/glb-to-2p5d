<p align="center">
  <a href="README.md">English</a> | <a href="README.zh.md">中文</a> | <a href="README.es.md">Español</a> | <a href="README.fr.md">Français</a> | <a href="README.hi.md">हिन्दी</a> | <a href="README.it.md">Italiano</a> | <a href="README.pt-BR.md">Português (BR)</a>
</p>

# glb-to-2p5d

アニメーション化されたGLBファイルを、固定されたスケールと共有のピボットを使用して、8つの等角投影スプライト方向の画像に変換します。Windows、macOS、およびLinuxで、Node.js 22.12以降とnpmを使用してオフラインで実行できます。

## クイックスタート

ソースコードをチェックアウトし、デモを実行して、移動する貨物コンテナとそのスプライトシートを作成します。

```sh
npm ci
npm run demo
node src/cli.js inspect model.glb
node src/cli.js bake model.glb --out sprites --plan examples/actor.json
npm run verify
```

埋め込まれたPNGまたはJPEGテクスチャを持つ、自己完結型のGLBファイルを使用します。デフォルトの静止ポーズの計画は省略します。[ガイド](docs/guide.md)には、アニメーション、ソケット、マテリアルの制限、Godot、およびCharter Worldsについて説明されています。インストール可能なパッケージについては、[リリース](https://github.com/charter-worlds/glb-to-2p5d/releases)を参照してください。

## 脅威モデル

信頼できるローカルアセットを使用します。CLIは、モデルとオプションの計画を読み取り、新しい出力ディレクトリと一時的なステージングファイルをその横に書き込みます。既存のパックを上書きすることはありません。変換には、ネットワーク、アカウント、テレメトリ、認証情報、または管理者権限は必要ありません。大規模なシーンでは、メモリが不足する可能性があります。ファイルチェックは、サンドボックスを提供しません。

## サポート

現在の1.xシリーズは、MITライセンスの下でメンテナンスされています。[セキュリティ](SECURITY.md)と[変更履歴](CHANGELOG.md)を参照してください。アセットの権利は、それぞれの所有者に帰属します。
