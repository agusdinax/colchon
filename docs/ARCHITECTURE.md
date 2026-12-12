# Arquitectura

Monolito modular. El frontend React y TypeScript usa Vite, React Router y diálogos accesibles de Material UI. Express publica la API y el frontend compilado en el mismo origen. En desarrollo, Vite reenvía `/api`. MongoDB ofrece transacciones multi-documento mediante Mongoose y replica set.

```mermaid
flowchart LR
  Browser["Navegador · React"] --> Http["Orígen web y API · Express"]
  Http --> Session["Sesiones y contexto privado"]
  Http --> Modules["Rutas de perfil y movimientos"]
  Modules --> Services["Servicios de seguridad y finanzas"]
  Session --> Store[(MongoDB)]
  Services --> Store
```

## Revisión de Pepe’s Napoli

Se revisó `main` en modo de lectura. Los archivos inspeccionados incluyen `README.md`, `docs/SEGURIDAD.md`, `docs/PRUEBAS.md`, `backend/server.js`, los cuatro middlewares solicitados, el servicio de auditoría, el helper de transacciones, las constantes de roles y permisos, la sesión y el tema del panel y `.github/workflows/qa.yml`.

| Hallazgo comprobado | Decisión en Colchón |
|---|---|
| Express monta rutas por dominio, limita JSON y centraliza errores, headers y arranque. | Mantener composición de middleware, validación estricta y error estable. |
| Mongoose usa sesiones para operaciones que requieren atomicidad. El servicio de auditoría admite una sesión. | Auditar altas y mutaciones críticas dentro de la transacción correspondiente. |
| La API verifica JWT, usuario y revocaciones. El panel persiste JWT y rol en localStorage. | Usar cookie HttpOnly con un token opaco y digest persistido. Aplicar autorización desde la identidad y el espacio privado. |
| El limitador original persiste intentos por IP y cuenta. | Esta entrega limita por IP en una instancia. El límite compartido por cuenta e IP queda en el endurecimiento previo al despliegue público. |
| Permisos por rol a nivel de restaurante. | Mantener nombres de permisos de recurso y acción. La matriz de roles futuros requiere membresía verificada y autorización por objeto. |
| Tema MUI centralizado y QA con node:test, replica set y Playwright. | Usar tokens comunes, pruebas unitarias con node:test, integración real y pruebas en Chromium. |

La aplicación conserva una cantidad monetaria entera por movimiento y calcula el saldo a partir del libro registrado y del saldo inicial. Las vistas agregadas operan dentro de una lectura de snapshot. El dominio maneja el parseo en unidades mínimas y el servicio del backend calcula totales por moneda.

Dependencias principales. Zod valida contratos cerrados, Helmet aplica cabeceras, express-rate-limit limita volumen, Fontsource sirve Poppins sin CDN y Playwright verifica el flujo de navegador. La versión estable de Mongoose se tomó por compatibilidad con un driver corregido en la auditoría.
