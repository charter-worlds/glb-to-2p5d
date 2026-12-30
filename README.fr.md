<p align="center">
  <a href="README.ja.md">日本語</a> | <a href="README.zh.md">中文</a> | <a href="README.es.md">Español</a> | <a href="README.md">English</a> | <a href="README.hi.md">हिन्दी</a> | <a href="README.it.md">Italiano</a> | <a href="README.pt-BR.md">Português (BR)</a>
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

Créez une animation GLB et décomposez-la en huit directions de sprites orthographiques. Chaque image conserve la même échelle et le même point de pivot, de sorte que les pieds d’un personnage restent fixes lorsque la caméra tourne.

![Huit vues de l’exemple de caisse](docs/turnaround.png)

## Installation

Utilisez Node.js 22.12 ou une version ultérieure et npm sur Windows, macOS ou Linux. Installez directement la [version GitHub](https://github.com/charter-worlds/glb-to-2p5d/releases/tag/v1.0.2).

```sh
npm install --global https://github.com/charter-worlds/glb-to-2p5d/releases/download/v1.0.2/glb-to-2p5d-1.0.2.tgz
glb-to-2p5d --version
```

## Créez votre première feuille

Choisissez un fichier GLB autonome avec des textures PNG ou JPEG intégrées. Inspectez d’abord le modèle, puis créez un nouveau paquet.

```sh
glb-to-2p5d inspect model.glb
glb-to-2p5d bake model.glb --out sprites
```

Ouvrez `sprites/review.png` pour vérifier la silhouette. Utilisez `sprites/lit.png` dans votre jeu. Le manifeste enregistre les temps, les points d’attache projetés et les hachages. Les feuilles d’albédo, de normales, de masque et de profondeur partagent la même grille.

Pour un exemple complet, exécutez les commandes suivantes à partir d’un dépôt source. La démonstration affiche le chemin d’accès à son aperçu.

```sh
npm ci
npm run demo
npm run verify
```

Le [manuel](https://charter-worlds.github.io/glb-to-2p5d/handbook/) explique l’animation, le cadrage et Godot. Le [guide hors ligne](docs/guide.md) comprend le format du plan et les limites des matériaux.

## Modèle de menace

Utilisez des ressources locales fiables. Le convertisseur lit le modèle et le plan facultatif, puis crée un nouveau répertoire et des fichiers temporaires à côté. Il refuse une destination existante. La conversion s’effectue hors ligne, sans télémétrie, informations d’identification ou autorisations élevées. Les scènes volumineuses peuvent épuiser la mémoire. Les vérifications de fichiers ne fournissent pas de bac à sable.

## Assistance

La série 1.x actuelle est maintenue sous la [licence MIT](LICENSE). Les droits d’auteur des ressources restent la propriété de leurs détenteurs. Consultez la [politique de sécurité](SECURITY.md) et le [journal des modifications](CHANGELOG.md).

Créé par <a href="https://mcp-tool-shop.github.io/">MCP Tool Shop</a>
