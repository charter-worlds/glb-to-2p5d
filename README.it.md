<p align="center">
  <a href="README.ja.md">日本語</a> | <a href="README.zh.md">中文</a> | <a href="README.es.md">Español</a> | <a href="README.fr.md">Français</a> | <a href="README.hi.md">हिन्दी</a> | <a href="README.md">English</a> | <a href="README.pt-BR.md">Português (BR)</a>
</p>

# glb-to-2p5d

Cuoci un modello GLB animato, trasformandolo in otto sprite ortografici con scala fissa e un punto di pivot condiviso. Funziona offline su Windows, macOS e Linux con Node.js 22.12 o versioni successive e npm.

## Guida rapida

Dopo aver effettuato il checkout del codice sorgente, esegui la demo per creare un modello di carico animato e le relative immagini sprite.

```sh
npm ci
npm run demo
node src/cli.js inspect model.glb
node src/cli.js bake model.glb --out sprites --plan examples/actor.json
npm run verify
```

Utilizza un modello GLB autonomo con texture PNG o JPEG incorporate. Ometti il piano per la posa statica predefinita. La [guida](docs/guide.md) tratta animazioni, socket, limiti dei materiali, Godot e Charter Worlds. Consulta le [versioni](https://github.com/charter-worlds/glb-to-2p5d/releases) per i pacchetti installabili.

## Modello di minaccia

Utilizza risorse locali affidabili. La CLI legge il modello e il piano opzionale, e scrive solo una nuova directory di output e file temporanei di staging accanto ad essa. Non sovrascrive mai un pacchetto esistente. Non sono necessarie connessioni di rete, account, telemetria, credenziali o autorizzazioni elevate per la conversione. Scene di grandi dimensioni possono esaurire la memoria. I controlli sui file non forniscono un ambiente isolato.

## Supporto

L'attuale serie 1.x è mantenuta sotto licenza MIT. Consulta la sezione [sicurezza](SECURITY.md) e il [registro delle modifiche](CHANGELOG.md). I diritti sulle risorse rimangono ai rispettivi proprietari.
