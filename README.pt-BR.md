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

Asse um arquivo GLB em oito vistas ortográficas. Mantenha um esqueleto editável para trabalhos de animação, verifique onde um objeto é posicionado em cada desenho e envie as folhas revisadas para o seu jogo.

![Oito vistas do exemplo de caixa de carga](docs/turnaround.png)

## Instalação

Use o Node.js 22.12 ou versão mais recente e o npm no Windows, macOS ou Linux. Instale a [versão GitHub](https://github.com/charter-worlds/glb-to-2p5d/releases/tag/v1.0.3) diretamente.

```sh
npm install --global https://github.com/charter-worlds/glb-to-2p5d/releases/download/v1.0.3/glb-to-2p5d-1.0.3.tgz
glb-to-2p5d --version
```

## Asse a sua primeira folha

Escolha um arquivo GLB autocontido com texturas PNG ou JPEG incorporadas. Inspecione o modelo primeiro e, em seguida, crie um novo pacote.

```sh
glb-to-2p5d inspect model.glb
glb-to-2p5d bake model.glb --out sprites
```

Abra `sprites/review.png` para verificar a silhueta. Use `sprites/lit.png` no seu jogo. O manifesto registra os tempos, os pontos de fixação projetados e os hashes. As folhas de albedo, normal, máscara e profundidade compartilham a mesma grade.

## Acompanhe uma fixação em movimento

Experimente o [exemplo interativo](https://charter-worlds.github.io/glb-to-2p5d/poses/) ou descompacte o [exemplo](https://charter-worlds.github.io/glb-to-2p5d/case.tar.gz) e execute estes comandos dentro do diretório do exemplo.

```sh
glb-to-2p5d bake case.glb --plan case-plan.json --keep-rig --out editable
glb-to-2p5d review editable --out preview
glb-to-2p5d deliver editable --out game
glb-to-2p5d verify game --runtime
```

Abra `preview` → `index.html`. Acompanhe a alça enquanto a tampa se abre. Altere as câmeras, avance pelos desenhos e salve uma pose para o Sprite Motion. O [manual](https://charter-worlds.github.io/glb-to-2p5d/handbook/) explica como trazer um posicionamento de volta para o esqueleto. O [guia offline](docs/guide.md) aborda curvas de movimento, correções pintadas à mão, bibliotecas e Godot.

## Modelo de ameaças

Use ativos locais confiáveis. A conversão lê os arquivos fornecidos e grava em um novo diretório. Ele é executado offline, sem telemetria, credenciais ou permissões elevadas. Cenas grandes podem esgotar a memória. A opção `--keep-rig` copia o arquivo GLB completo para o pacote. Mantenha os pacotes editáveis e as bibliotecas de trabalho em privado. Use `deliver` para arquivos de jogo.

## Suporte

A série atual 1.x é mantida sob a [licença MIT](LICENSE). Os direitos dos ativos permanecem com seus proprietários. Consulte a [política de segurança](SECURITY.md) e o [registro de alterações](CHANGELOG.md).

Criado por <a href="https://mcp-tool-shop.github.io/">MCP Tool Shop</a>
