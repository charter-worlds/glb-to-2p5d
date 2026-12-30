<p align="center">
  <a href="README.ja.md">日本語</a> | <a href="README.zh.md">中文</a> | <a href="README.md">English</a> | <a href="README.fr.md">Français</a> | <a href="README.hi.md">हिन्दी</a> | <a href="README.it.md">Italiano</a> | <a href="README.pt-BR.md">Português (BR)</a>
</p>

# glb-to-2p5d

Hornea un GLB animado en ocho direcciones de sprites ortográficas con una escala fija y un punto de pivote compartido. Funciona sin conexión en Windows, macOS y Linux con Node.js 22.12 o superior y npm.

## Guía de inicio rápido

A partir de una copia del código fuente, ejecuta la demostración para crear un contenedor móvil y sus hojas de sprites.

```sh
npm ci
npm run demo
node src/cli.js inspect model.glb
node src/cli.js bake model.glb --out sprites --plan examples/actor.json
npm run verify
```

Utiliza un GLB autocontenido con texturas PNG o JPEG integradas. Omite el plan para la pose predeterminada. La [guía](docs/guide.md) cubre la animación, los puntos de conexión, los límites de los materiales, Godot y Charter Worlds. Consulta [lanzamientos](https://github.com/charter-worlds/glb-to-2p5d/releases) para obtener paquetes instalables.

## Modelo de amenazas

Utiliza recursos locales de confianza. La CLI lee tu modelo y el plan opcional, y escribe solo un nuevo directorio de salida y archivos temporales de preparación junto a él. Nunca sobrescribe un paquete existente. No se necesita red, cuentas, telemetría, credenciales ni permisos elevados para la conversión. Las escenas grandes pueden agotar la memoria. Las comprobaciones de archivos no proporcionan un entorno aislado.

## Soporte

La serie 1.x actual se mantiene bajo la licencia MIT. Consulta [seguridad](SECURITY.md) y el [registro de cambios](CHANGELOG.md). Los derechos de los recursos permanecen en manos de sus propietarios.
