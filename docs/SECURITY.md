# Seguridad

## Controles implementados

- Contraseñas con scrypt y sal aleatoria. La verificación de credenciales devuelve el mismo error para correo desconocido y contraseña incorrecta.
- Sesiones opacas de siete días, con SHA-256 del token, índice TTL y verificación de vencimiento en cada solicitud autenticada. Inicio y cambio de contraseña emiten un token nuevo. Logout, revocación y cambio de contraseña eliminan sesiones.
- Cookie HttpOnly y SameSite=Lax. En producción usa Secure y el prefijo __Host-. Las mutaciones requieren un Origin configurado y una cabecera de solicitud propia del cliente. El servicio opera en un mismo origen.
- Helmet y CSP. JSON con tamaño limitado, validación estricta con Zod y filtros Mongo construidos por el servidor. Identificadores de recursos con formato de ObjectId.
- Auditoría sin valores de contraseñas, tokens, descripciones ni datos financieros. Mutaciones del libro, cambios de clave y revocaciones usan transacciones con sus eventos.
- Rate limiting por IP en memoria, con límites más bajos para alta, login y cambio de contraseña. Las respuestas autenticadas usan Cache-Control no-store.

## Pendientes antes de acceso público

Verificar correo y diseñar un alta que oculte el estado del correo registrado. El conflicto de alta actual permite inferir duplicados. Implementar recuperación con tokens de un solo uso y caducidad, MFA, limitación distribuida por cuenta e IP, monitoreo, revisión de accesibilidad y ejercicio de restauración. Integrar secret scanning a nivel de repositorio y obtener evidencia del pipeline remoto. Definir la política de retención y eliminar o exportar datos conforme al ciclo de vida de cuenta.

El tamaño reducido de los errores registrados facilita evitar fugas. Configurá alertas de errores internos y eventos de seguridad en el entorno de despliegue, y evitá capturar cabeceras de autenticación, cuerpos o URI de MongoDB.

Para reportar un problema, usá el canal privado del equipo que opera la instancia.
