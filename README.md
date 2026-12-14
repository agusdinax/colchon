# Colchón

Tu plata, con respaldo. Aplicación de finanzas personales en español argentino. La primera entrega permite crear una cuenta privada, registrar ingresos y gastos y consultar saldos por moneda y planificar vencimientos.

## Arranque local

Instalá Node.js 22.16 o posterior, npm y Docker Compose. El servicio MongoDB del entorno local usa un replica set porque el alta y las escrituras auditadas se guardan en transacciones.

```sh
cp .env.example .env
npm ci
docker compose up -d --wait mongo
npm run dev
```

Abrí [Colchón](http://localhost:5173) y elegí **Creá tu cuenta**. Cada alta crea un espacio personal, una cuenta Efectivo en ARS y categorías iniciales. Registrá un ingreso o gasto desde **Nuevo movimiento**. En **Planificar** podés agendar un vencimiento, agregar una descripción y dividir el gasto por mitades o por un importe personalizado y elegir el aviso dentro de la app. Usá las flechas, los selectores de mes y año o el acceso a meses con gastos para navegar por tu planificación. Después de guardar un gasto dividido, elegí **Compartir** para invitar a otra cuenta existente de Colchón. La otra persona puede responder en **Compartidos conmigo**. Confirmá el pago desde el listado propio para registrar tu parte en Movimientos. Desde **Cuentas → Tarjetas** podés agregar una tarjeta y planificar el resumen del mes o vincular un gasto que ya cargaste.

Para ejecutar la imagen local completa, usá `docker compose up --build --wait` y abrí [Colchón en Docker](http://localhost:3000). Para usar un MongoDB nativo en desarrollo, iniciá `mongod` en localhost con `--replSet rs0`, corré `node infra/init-replica.mjs` y conservá la configuración de `.env.example`.

## Comprobaciones

```sh
npm run build
npm test
export MONGODB_TEST_URI='mongodb://127.0.0.1:27017/colchon-test?replicaSet=rs0&directConnection=true'
npm test
npx playwright install chromium
npm run test:e2e
```

Seguí [Pruebas](docs/TESTING.md) para conocer el aislamiento de datos y [Despliegue](docs/DEPLOYMENT.md) para los requisitos de producción.

## Estado

- **Implementado**. Registro, inicio y cierre de sesión, espacio privado, alta de cuentas y categorías, movimientos de ingreso y gasto persistidos, duplicación, edición, eliminación lógica, resumen mensual por moneda, preferencias, revocación de sesiones, planificación mensual de compromisos y avisos de vencimiento en Inicio.
- **Parcial**. Fundaciones de infraestructura y seguridad, identidad visual y metadatos PWA. La auditoría de dependencias, el build y las suites se ejecutan desde el workflow cuando el repositorio se publica.
- **Pendiente**. Verificación de correo, recuperación de contraseña, MFA, borrado de cuenta, exportación de datos personales y las fases posteriores del [roadmap](docs/ROADMAP.md).

[Arquitectura](docs/ARCHITECTURE.md) · [Seguridad](docs/SECURITY.md) · [Permisos](docs/PERMISSIONS.md) · [Modelo de datos](docs/DATA_MODEL.md) · [API REST](docs/API.md) · [Design system](docs/DESIGN_SYSTEM.md)
