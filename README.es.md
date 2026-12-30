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

Hornea un archivo GLB y générale ocho vistas ortográficas. Conserva un sistema de rigging editable para el trabajo de animación, verifica dónde se ubica un objeto en cada imagen y envía las hojas revisadas a tu juego.

![Ocho vistas del ejemplo de la caja de carga](docs/turnaround.png)

## Instalación

Utiliza Node.js 22.12 o una versión más reciente y npm en Windows, macOS o Linux. Instala la [versión GitHub](https://github.com/charter-worlds/glb-to-2p5d/releases/tag/v1.0.3) directamente.

```sh
npm install --global https://github.com/charter-worlds/glb-to-2p5d/releases/download/v1.0.3/glb-to-2p5d-1.0.3.tgz
glb-to-2p5d --version
```

## Hornea tu primera hoja

Elige un archivo GLB autocontenido con texturas PNG o JPEG integradas. Inspecciona el modelo primero y luego crea un nuevo paquete.

```sh
glb-to-2p5d inspect model.glb
glb-to-2p5d bake model.glb --out sprites
```

Abre `sprites/review.png` para verificar la silueta. Utiliza `sprites/lit.png` en tu juego. El manifiesto registra los tiempos, los puntos de fijación proyectados y los valores hash. Las hojas de albedo, normales, máscara y profundidad comparten la misma cuadrícula.

## Sigue un punto de fijación en movimiento

Prueba el [ejemplo interactivo](https://charter-worlds.github.io/glb-to-2p5d/poses/) o desempaqueta el [ejemplo](https://charter-worlds.github.io/glb-to-2p5d/case.tar.gz) y ejecuta estos comandos dentro del directorio del ejemplo.

```sh
glb-to-2p5d bake case.glb --plan case-plan.json --keep-rig --out editable
glb-to-2p5d review editable --out preview
glb-to-2p5d deliver editable --out game
glb-to-2p5d verify game --runtime
```

Abre `preview` → `index.html`. Sigue el asa mientras se abre la tapa. Cambia las cámaras, avanza a través de las imágenes y guarda una pose para Sprite Motion. El [manual](https://charter-worlds.github.io/glb-to-2p5d/handbook/) explica cómo reintroducir una posición en el sistema de rigging. La [guía sin conexión](docs/guide.md) cubre las curvas de movimiento, las correcciones pintadas a mano, las bibliotecas y Godot.

## Modelo de amenazas

Utiliza activos locales de confianza. La conversión lee los archivos proporcionados y escribe en un directorio nuevo. Se ejecuta sin conexión, sin telemetría, credenciales ni permisos elevados. Las escenas grandes pueden agotar la memoria. La opción `--keep-rig` copia el archivo GLB completo en el paquete. Mantén los paquetes editables y las bibliotecas de trabajo en privado. Utiliza `deliver` para los archivos del juego.

## Soporte

La serie 1.x actual se mantiene bajo la [licencia MIT](LICENSE). Los derechos de los activos permanecen en manos de sus propietarios. Consulta la [política de seguridad](SECURITY.md) y el [registro de cambios](CHANGELOG.md).

Creado por <a href="https://mcp-tool-shop.github.io/">MCP Tool Shop</a>
