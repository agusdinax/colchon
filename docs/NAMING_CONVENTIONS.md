# Convenciones

El código usa nombres técnicos en inglés y la interfaz usa español argentino. Los componentes y tipos van en PascalCase, funciones y variables en camelCase, constantes globales en UPPER_SNAKE_CASE y modelos en singular. Los módulos nombran el recurso y su responsabilidad, como `ledger.routes.js`. Las rutas REST usan recursos en minúsculas. Los permisos y eventos usan `resource:action`. Los errores de API tienen códigos estables.

Los nombres reflejan unidades y ámbito. `amountMinor` es un entero en unidades mínimas, `spaceId` es el ámbito del objeto y `date` es la fecha contable local del movimiento.
