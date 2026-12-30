<p align="center">
  <a href="README.ja.md">日本語</a> | <a href="README.zh.md">中文</a> | <a href="README.es.md">Español</a> | <a href="README.fr.md">Français</a> | <a href="README.hi.md">हिन्दी</a> | <a href="README.it.md">Italiano</a> | <a href="README.md">English</a>
</p>

# glb-to-2p5d

Asse um modelo GLB animado e converta-o em oito direções de sprites ortográficas com escala fixa e um ponto de referência compartilhado. Funciona offline no Windows, macOS e Linux com Node.js 22.12 ou versão mais recente e npm.

## Início rápido

A partir de uma cópia da fonte, execute a demonstração para criar um contêiner em movimento e suas folhas de sprites.

```sh
npm ci
npm run demo
node src/cli.js inspect model.glb
node src/cli.js bake model.glb --out sprites --plan examples/actor.json
npm run verify
```

Use um GLB autocontido com texturas PNG ou JPEG incorporadas. Omita o plano para a pose padrão. O [guia](docs/guide.md) aborda animação, sockets, limites de materiais, Godot e Charter Worlds. Consulte [lançamentos](https://github.com/charter-worlds/glb-to-2p5d/releases) para obter pacotes instaláveis.

## Modelo de ameaças

Use recursos locais confiáveis. A CLI lê seu modelo e o plano opcional e grava apenas um novo diretório de saída e arquivos de preparação temporários ao lado dele. Nunca sobrescreve um pacote existente. Não são necessárias redes, contas, telemetria, credenciais ou permissões elevadas para a conversão. Cenas grandes podem esgotar a memória. As verificações de arquivos não fornecem um ambiente de execução isolado.

## Suporte

A série atual 1.x é mantida sob a licença MIT. Consulte [segurança](SECURITY.md) e o [registro de alterações](CHANGELOG.md). Os direitos dos recursos permanecem com seus proprietários.
