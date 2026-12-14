# Permisos

## Espacio personal implementado

Una sesión válida carga el usuario y su espacio personal mediante `FinancialSpace.ownerId`. La colección tiene un índice único por propietario durante esta fase. Las rutas leen, crean y actualizan usando ese espacio derivado del servidor. Las cuentas y categorías referenciadas por un movimiento deben ser del mismo espacio. Las sesiones pertenecen al usuario autenticado. Las operaciones sobre IDs de otro espacio devuelven 404.

| Recurso | Acciones del propietario en el MVP |
|---|---|
| Espacio personal | Leer |
| Cuentas y categorías | Leer y crear |
| Movimientos | Leer, crear, actualizar y eliminar lógicamente |
| Tarjetas | Leer, crear, editar y vincular resúmenes a gastos del espacio propio |
| Planificación | Leer, crear, editar, cancelar y registrar pagos propios |
| Perfil | Leer y actualizar preferencias, cambiar contraseña |
| Sesiones | Leer y revocar propias |

## Invitación a un gasto planificado

El propietario puede invitar a otra cuenta existente a un gasto dividido. El servidor vincula la invitación al ID de esa cuenta. Solo el destinatario puede responderla. Una invitación pendiente muestra el título, el remitente y el vencimiento. Tras aceptar, el destinatario consulta la descripción, el total, su parte y el estado del gasto en el mes correspondiente. El propietario puede quitar el acceso. Cuentas, categorías, movimientos, avisos privados y otros gastos quedan fuera de esa vista. Si el gasto es un resumen, la invitación comparte el gasto vinculado. La descripción privada de la tarjeta, su emisor y sus últimos dígitos quedan en el espacio del titular. Confirmar un pago desde la planificación propia registra exclusivamente la parte del propietario. El propietario puede confirmar o corregir si la otra persona pagó o entregó el dinero. El destinatario con una invitación aceptada puede actualizar ese mismo estado para su parte. Cada cambio se audita y deja intactos los movimientos de ambas cuentas.

## Diseño para colaboración

Cada espacio compartido tendrá una membresía activa con índice único `(spaceId, userId)`. Cada servicio comprobará el permiso requerido y pertenencia efectiva del objeto antes de procesar la operación. Evaluar cambios de rol o revocación en la misma transacción que operaciones sensibles que dependan de esa membresía.

| Acción prevista | OWNER | ADMIN | EDITOR | VIEWER |
|---|---|---|---|---|
| Leer datos del espacio | Sí | Sí | Sí | Sí |
| Crear y editar movimientos compartidos | Sí | Sí | Sí | — |
| Invitar y gestionar roles inferiores | Sí | Sí | — | — |
| Transferir propiedad o eliminar espacio | Sí | — | — | — |

Ejemplos de permisos previstos como `transactions:read`, `transactions:update`, `payments:mark_paid` y `spaces:invite`. Los datos privados originales y sus cuentas requieren el permiso del espacio personal. Compartir un movimiento implica una proyección explícita con los campos compartidos.
