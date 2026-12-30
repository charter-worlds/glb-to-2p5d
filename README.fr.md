<p align="center">
  <a href="README.ja.md">日本語</a> | <a href="README.zh.md">中文</a> | <a href="README.es.md">Español</a> | <a href="README.md">English</a> | <a href="README.hi.md">हिन्दी</a> | <a href="README.it.md">Italiano</a> | <a href="README.pt-BR.md">Português (BR)</a>
</p>

# glb-to-2p5d

Créez une animation GLB et transformez-la en huit sprites orthographiques avec une échelle fixe et un point de pivot commun. Fonctionne hors ligne sur Windows, macOS et Linux avec Node.js 22.12 ou une version ultérieure et npm.

## Démarrage rapide

À partir d’une copie du code source, exécutez la démo pour créer un conteneur mobile et ses feuilles de sprites.

```sh
npm ci
npm run demo
node src/cli.js inspect model.glb
node src/cli.js bake model.glb --out sprites --plan examples/actor.json
npm run verify
```

Utilisez un fichier GLB autonome avec des textures PNG ou JPEG intégrées. Omettez le plan pour la pose par défaut. Le [guide](docs/guide.md) couvre l’animation, les sockets, les limites des matériaux, Godot et Charter Worlds. Consultez les [versions](https://github.com/charter-worlds/glb-to-2p5d/releases) pour les paquets installables.

## Modèle de menace

Utilisez des ressources locales fiables. L’interface en ligne de commande lit votre modèle et le plan facultatif, et écrit uniquement un nouveau répertoire de sortie et des fichiers de préparation temporaires à côté. Elle n’écrase jamais un paquet existant. Aucun réseau, compte, télémétrie, identifiant ou autorisation spéciale n’est requis pour la conversion. Les scènes volumineuses peuvent épuiser la mémoire. Les vérifications de fichiers ne fournissent pas de bac à sable.

## Assistance

La série actuelle 1.x est maintenue sous licence MIT. Consultez la section [sécurité](SECURITY.md) et le [journal des modifications](CHANGELOG.md). Les droits d’auteur des ressources restent la propriété de leurs détenteurs.
