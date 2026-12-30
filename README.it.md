<p align="center">
  <a href="README.ja.md">日本語</a> | <a href="README.zh.md">中文</a> | <a href="README.es.md">Español</a> | <a href="README.fr.md">Français</a> | <a href="README.hi.md">हिन्दी</a> | <a href="README.md">English</a> | <a href="README.pt-BR.md">Português (BR)</a>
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

Crea un modello GLB animato e trasformalo in otto sprite con orientamenti ortografici diversi. Ogni fotogramma mantiene la stessa scala e lo stesso punto di rotazione, in modo che i piedi di un personaggio rimangano fermi mentre la telecamera ruota.

![Otto viste dell'esempio di modello 3D](docs/turnaround.png)

## Installazione

Utilizza Node.js 22.12 o versioni successive e npm su Windows, macOS o Linux. Installa direttamente la [versione GitHub](https://github.com/charter-worlds/glb-to-2p5d/releases/tag/v1.0.2).

```sh
npm install --global https://github.com/charter-worlds/glb-to-2p5d/releases/download/v1.0.2/glb-to-2p5d-1.0.2.tgz
glb-to-2p5d --version
```

## Crea la tua prima sequenza di immagini

Scegli un modello GLB autonomo con texture PNG o JPEG incorporate. Esamina prima il modello, quindi crea un nuovo pacchetto.

```sh
glb-to-2p5d inspect model.glb
glb-to-2p5d bake model.glb --out sprites
```

Apri `sprites/review.png` per controllare la silhouette. Utilizza `sprites/lit.png` nel tuo gioco. Il file manifest registra i tempi, i punti di ancoraggio proiettati e gli hash. Le sequenze di immagini di albedo, normali, maschera e profondità condividono la stessa griglia.

Per un esempio completo, esegui i seguenti comandi da una copia della sorgente. La demo stampa il percorso della sua anteprima.

```sh
npm ci
npm run demo
npm run verify
```

Il [manuale](https://charter-worlds.github.io/glb-to-2p5d/handbook/) illustra le animazioni, i fotogrammi e Godot. La [guida offline](docs/guide.md) include il formato del piano e i limiti dei materiali.

## Modello di minaccia

Utilizza risorse locali affidabili. Il convertitore legge il modello e il piano opzionale, quindi crea una nuova directory e file temporanei accanto ad esso. Rifiuta una destinazione esistente. La conversione viene eseguita offline, senza telemetria, credenziali o autorizzazioni elevate. Scene di grandi dimensioni possono esaurire la memoria. I controlli dei file non forniscono un ambiente isolato.

## Supporto

L'attuale serie 1.x è mantenuta sotto la [licenza MIT](LICENSE). I diritti sulle risorse rimangono ai rispettivi proprietari. Consulta la [politica di sicurezza](SECURITY.md) e il [registro delle modifiche](CHANGELOG.md).

Creato da <a href="https://mcp-tool-shop.github.io/">MCP Tool Shop</a>
