# Pruebas

- `npm test` ejecuta unidades monetarias y validación con node:test. Activá integración con `MONGODB_TEST_URI` apuntando a un replica set de pruebas y una base cuyo nombre comience por `colchon-test`. La integración crea y elimina su propia base con un identificador aleatorio.
- `npm run build` comprueba tipos y produce el frontend.
- `npm run test:e2e` requiere build, MongoDB descartable y Chromium. Playwright inicia una API en el puerto 3101. Los registros E2E usan correos y datos sintéticos. Eliminá la base E2E al desechar el entorno.
- GitHub Actions ejecuta build, auditoría, integración y Playwright. Los resultados de Playwright se adjuntan en fallos.

La integración verifica persistencia real, separación entre usuarios, referencias cruzadas, CSRF, rechazo de estructuras NoSQL, concurrencia idempotente, saldo, revocación y vencimiento. Playwright cubre alta, carga de ingreso y gasto, logout, login, navegación móvil y borrado. Las pruebas de planificación cubren división 50/50, fechas de aviso, separación entre usuarios, persistencia y confirmación concurrente. Las invitaciones de planificación tienen pruebas de visibilidad, aceptación, revocación y un recorrido de navegador con dos usuarios y navegación entre meses. Tarjetas e importación corresponden a sus fases.

El servidor de Playwright permite más solicitudes por minuto porque todas las cuentas de la suite comparten localhost. Los límites de desarrollo y producción conservan su configuración. Las pruebas de tarjetas verifican el registro manual, el vínculo a gastos ya creados y el descuento único al registrar el pago.
