<p align="center">
  <a href="README.ja.md">日本語</a> | <a href="README.zh.md">中文</a> | <a href="README.es.md">Español</a> | <a href="README.fr.md">Français</a> | <a href="README.hi.md">हिन्दी</a> | <a href="README.it.md">Italiano</a> | <a href="README.md">English</a>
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

Asse um modelo GLB animado em oito direções ortográficas de sprite. Cada quadro mantém a mesma escala e ponto de referência, para que os pés de um personagem permaneçam fixos enquanto a câmera gira.

![Oito vistas do exemplo de caixa de carga](docs/turnaround.png)

## Instalação

Use o Node.js 22.12 ou versão mais recente e o npm no Windows, macOS ou Linux. Instale a [versão GitHub](https://github.com/charter-worlds/glb-to-2p5d/releases/tag/v1.0.2) diretamente.

```sh
npm install --global https://github.com/charter-worlds/glb-to-2p5d/releases/download/v1.0.2/glb-to-2p5d-1.0.2.tgz
glb-to-2p5d --version
```

## Asse sua primeira folha

Escolha um GLB autocontido com texturas PNG ou JPEG incorporadas. Inspecione o modelo primeiro e, em seguida, crie um novo pacote.

```sh
glb-to-2p5d inspect model.glb
glb-to-2p5d bake model.glb --out sprites
```

Abra `sprites/review.png` para verificar a silhueta. Use `sprites/lit.png` no seu jogo. O manifesto registra os tempos, os pontos de fixação projetados e os hashes. As folhas de albedo, normal, máscara e profundidade compartilham a mesma grade.

Para um exemplo completo, execute os seguintes comandos a partir de uma cópia da fonte. A demonstração imprime o caminho para sua pré-visualização.

```sh
npm ci
npm run demo
npm run verify
```

O [manual](https://charter-worlds.github.io/glb-to-2p5d/handbook/) explica a animação, a criação de quadros e o Godot. O [guia offline](docs/guide.md) inclui o formato do plano e os limites dos materiais.

## Modelo de ameaças

Use ativos locais confiáveis. O conversor lê o modelo e o plano opcional e, em seguida, grava um novo diretório e arquivos temporários ao lado dele. Ele recusa um destino existente. A conversão é executada offline, sem telemetria, credenciais ou permissões elevadas. Cenas grandes podem esgotar a memória. As verificações de arquivos não fornecem um ambiente de execução isolado.

## Suporte

A série 1.x atual é mantida sob a [licença MIT](LICENSE). Os direitos dos ativos permanecem com seus proprietários. Consulte a [política de segurança](SECURITY.md) e o [registro de alterações](CHANGELOG.md).

Criado por <a href="https://mcp-tool-shop.github.io/">MCP Tool Shop</a>
