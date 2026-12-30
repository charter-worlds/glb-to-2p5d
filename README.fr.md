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

Créez huit vues orthographiques à partir d’un fichier GLB. Conservez un modèle modifiable pour les animations, vérifiez où un élément se trouve dans chaque image et envoyez les feuilles révisées à votre jeu.

![Huit vues de l’exemple de caisse](docs/turnaround.png)

## Installation

Utilisez Node.js 22.12 ou une version ultérieure et npm sous Windows, macOS ou Linux. Installez directement la [version GitHub](https://github.com/charter-worlds/glb-to-2p5d/releases/tag/v1.0.3).

```sh
npm install --global https://github.com/charter-worlds/glb-to-2p5d/releases/download/v1.0.3/glb-to-2p5d-1.0.3.tgz
glb-to-2p5d --version
```

## Créez votre première feuille

Choisissez un fichier GLB autonome avec des textures PNG ou JPEG intégrées. Inspectez d’abord le modèle, puis créez un nouveau paquet.

```sh
glb-to-2p5d inspect model.glb
glb-to-2p5d bake model.glb --out sprites
```

Ouvrez `sprites/review.png` pour vérifier la silhouette. Utilisez `sprites/lit.png` dans votre jeu. Le manifeste enregistre les temps, les points d’attache projetés et les hachages. Les feuilles d’albédo, de normales, de masque et de profondeur partagent la même grille.

## Suivez un point d’attache en mouvement

Essayez [l’exemple interactif](https://charter-worlds.github.io/glb-to-2p5d/poses/) ou décompressez [l’exemple](https://charter-worlds.github.io/glb-to-2p5d/case.tar.gz) et exécutez ces commandes dans le répertoire de l’exemple.

```sh
glb-to-2p5d bake case.glb --plan case-plan.json --keep-rig --out editable
glb-to-2p5d review editable --out preview
glb-to-2p5d deliver editable --out game
glb-to-2p5d verify game --runtime
```

Ouvrez `preview` → `index.html`. Suivez la poignée pendant que le couvercle s’ouvre. Changez de caméra, parcourez les images et enregistrez une pose pour Sprite Motion. Le [manuel](https://charter-worlds.github.io/glb-to-2p5d/handbook/) explique comment réintégrer un positionnement dans le modèle. Le [guide hors ligne](docs/guide.md) couvre les courbes de mouvement, les corrections peintes à la main, les bibliothèques et Godot.

## Modèle de menace

Utilisez des ressources locales de confiance. La conversion lit les fichiers fournis et écrit dans un nouveau répertoire. Elle s’exécute hors ligne, sans télémétrie, informations d’identification ou autorisations élevées. Les scènes volumineuses peuvent épuiser la mémoire. L’option `--keep-rig` copie le fichier GLB complet dans le paquet. Conservez les paquets modifiables et les bibliothèques de travail en privé. Utilisez `deliver` pour les fichiers de jeu.

## Assistance

La série 1.x actuelle est maintenue sous la [licence MIT](LICENSE). Les droits d’auteur des ressources restent la propriété de leurs détenteurs. Consultez la [politique de sécurité](SECURITY.md) et le [journal des modifications](CHANGELOG.md).

Créé par <a href="https://mcp-tool-shop.github.io/">MCP Tool Shop</a>
