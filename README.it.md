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

Crea otto viste ortografiche a partire da un file GLB. Mantieni un sistema di controllo modificabile per le animazioni, verifica dove si posiziona un oggetto in ciascuna immagine e invia le immagini riviste al tuo gioco.

![Otto viste dell'esempio di modello 3D](docs/turnaround.png)

## Installazione

Utilizza Node.js 22.12 o versioni successive e npm su Windows, macOS o Linux. Installa direttamente la [versione GitHub](https://github.com/charter-worlds/glb-to-2p5d/releases/tag/v1.0.3).

```sh
npm install --global https://github.com/charter-worlds/glb-to-2p5d/releases/download/v1.0.3/glb-to-2p5d-1.0.3.tgz
glb-to-2p5d --version
```

## Crea la tua prima immagine

Scegli un file GLB autonomo con texture PNG o JPEG incorporate. Esamina prima il modello, quindi crea un nuovo pacchetto.

```sh
glb-to-2p5d inspect model.glb
glb-to-2p5d bake model.glb --out sprites
```

Apri `sprites/review.png` per controllare la silhouette. Utilizza `sprites/lit.png` nel tuo gioco. Il file manifest registra i tempi, i punti di attacco previsti e gli hash. Le immagini di albedo, normali, maschera e profondità condividono la stessa griglia.

## Segui un attacco in movimento

Prova il [modello interattivo](https://charter-worlds.github.io/glb-to-2p5d/poses/) oppure estrai l’[esempio](https://charter-worlds.github.io/glb-to-2p5d/case.tar.gz) ed esegui questi comandi all’interno della directory dell’esempio.

```sh
glb-to-2p5d bake case.glb --plan case-plan.json --keep-rig --out editable
glb-to-2p5d review editable --out preview
glb-to-2p5d deliver editable --out game
glb-to-2p5d verify game --runtime
```

Apri `preview` → `index.html`. Segui la maniglia mentre il coperchio si apre. Cambia le angolazioni della telecamera, scorri le immagini e salva una posa per Sprite Motion. Il [manuale](https://charter-worlds.github.io/glb-to-2p5d/handbook/) spiega come riportare un posizionamento nel sistema di controllo. La [guida offline](docs/guide.md) tratta le curve di movimento, le correzioni dipinte a mano, le librerie e Godot.

## Modello di minaccia

Utilizza risorse locali affidabili. La conversione legge i file forniti e scrive in una nuova directory. Funziona offline, senza telemetria, credenziali o autorizzazioni elevate. Scene di grandi dimensioni possono esaurire la memoria. L’opzione `--keep-rig` copia l’intero file GLB nel pacchetto. Mantieni i pacchetti modificabili e le librerie di lavoro privati. Utilizza `deliver` per i file di gioco.

## Supporto

L’attuale serie 1.x è mantenuta sotto la [licenza MIT](LICENSE). I diritti sugli asset rimangono ai rispettivi proprietari. Consulta la [politica di sicurezza](SECURITY.md) e il [registro delle modifiche](CHANGELOG.md).

Creato da <a href="https://mcp-tool-shop.github.io/">MCP Tool Shop</a>
