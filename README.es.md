<p align="center">
  <a href="README.ja.md">日本語</a> | <a href="README.zh.md">中文</a> | <a href="README.md">English</a> | <a href="README.fr.md">Français</a> | <a href="README.hi.md">हिन्दी</a> | <a href="README.it.md">Italiano</a> | <a href="README.pt-BR.md">Português (BR)</a>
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

Hornea un GLB animado en ocho direcciones de sprites ortográficas. Cada fotograma mantiene la misma escala y punto de pivote, por lo que los pies de un personaje permanecen fijos mientras la cámara gira.

![Ocho vistas del ejemplo de la caja de carga](docs/turnaround.png)

## Instalación

Utilice Node.js 22.12 o una versión más reciente y npm en Windows, macOS o Linux. Instale la [versión GitHub](https://github.com/charter-worlds/glb-to-2p5d/releases/tag/v1.0.1) directamente.

```sh
npm install --global https://github.com/charter-worlds/glb-to-2p5d/releases/download/v1.0.1/glb-to-2p5d-1.0.1.tgz
glb-to-2p5d --version
```

## Hornee su primera hoja

Elija un GLB autocontenido con texturas PNG o JPEG integradas. Inspeccione el modelo primero y luego cree un nuevo paquete.

```sh
glb-to-2p5d inspect model.glb
glb-to-2p5d bake model.glb --out sprites
```

Abra `sprites/review.png` para comprobar la silueta. Utilice `sprites/lit.png` en su juego. El manifiesto registra los tiempos, los puntos de unión proyectados y los valores hash. Las hojas de albedo, normales, máscara y profundidad comparten la misma cuadrícula.

Para obtener un ejemplo completo, ejecute los siguientes comandos desde una copia de la fuente. La demostración imprime la ruta a su vista previa.

```sh
npm ci
npm run demo
npm run verify
```

El [manual](https://charter-worlds.github.io/glb-to-2p5d/handbook/) explica la animación, la creación de fotogramas y Godot. La [guía sin conexión](docs/guide.md) incluye el formato del plan y los límites de los materiales.

## Modelo de amenazas

Utilice activos locales de confianza. El convertidor lee el modelo y el plan opcional, y luego escribe un nuevo directorio y archivos temporales junto a él. Rechaza un destino existente. La conversión se ejecuta sin conexión, sin telemetría, credenciales ni permisos elevados. Las escenas grandes pueden agotar la memoria. Las comprobaciones de archivos no proporcionan un entorno aislado.

## Soporte

La serie 1.x actual se mantiene bajo la [licencia MIT](LICENSE). Los derechos de los activos permanecen en manos de sus propietarios. Consulte la [política de seguridad](SECURITY.md) y el [registro de cambios](CHANGELOG.md).

Creado por <a href="https://mcp-tool-shop.github.io/">MCP Tool Shop</a>
