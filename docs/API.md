# API REST

Origen de la aplicación. Los cuerpos usan JSON y las escrituras requieren `Origin` y `X-Colchon-Request: 1`. La sesión se envía por cookie. [Contrato OpenAPI](openapi.json).

| Método y ruta | Respuesta |
|---|---|
| GET /health | Estado de la conexión a MongoDB |
| POST /api/auth/register | Alta de usuario, espacio, cuenta inicial y categorías |
| POST /api/auth/login | Emisión de cookie |
| POST /api/auth/logout | Revocación de la sesión actual |
| GET, PATCH /api/auth/me | Perfil, preferencias y nombre del espacio |
| POST /api/auth/password | Cambio de contraseña con rotación y revocación |
| GET /api/auth/sessions | Sesiones activas propias |
| DELETE /api/auth/sessions/{id} | Revocación de sesión propia |
| GET, POST /api/accounts | Listado y alta de cuenta con icono opcional |
| GET /api/accounts/balances | Saldo actual de cada cuenta en su moneda |
| PATCH /api/accounts/{id} | Cambiar el icono de una cuenta propia |
| GET, POST /api/categories | Listado y alta de categoría con icono opcional |
| PATCH /api/categories/{id} | Cambiar el icono de una categoría propia |
| GET, POST /api/transactions | Listado y alta de movimiento |
| PATCH, DELETE /api/transactions/{id} | Reemplazo de datos del movimiento o borrado lógico |
| GET /api/planning/months | Meses y monedas con gastos propios o compartidos aceptados |
| GET /api/planning/payments | Gastos del mes, con parámetro month |
| POST /api/planning/payments | Agendar un gasto |
| PATCH, DELETE /api/planning/payments/{id} | Editar o cancelar un gasto pendiente |
| POST /api/planning/payments/{id}/pay | Confirmar el pago y registrar el movimiento |
| POST, DELETE /api/planning/payments/{id}/share | Invitar por correo de una cuenta existente o revocar el acceso |
| GET /api/planning/shared | Invitaciones recibidas y gastos aceptados para el mes elegido |
| POST /api/planning/shared/{id}/respond | Aceptar o rechazar una invitación recibida |
| PATCH /api/planning/payments/{id}/other-payment | Confirmar o corregir el estado de pago de la otra parte |
| POST /api/planning/shared/{id}/pay | Registrar un pago en la cuenta del destinatario que aceptó la invitación |
| PATCH /api/planning/shared/{id}/my-payment | Confirmar o corregir el estado propio desde una invitación aceptada |
| GET /api/planning/alerts | Avisos de vencimiento del espacio personal |
| GET, POST /api/cards | Listar tarjetas con el resumen del mes indicado o crear una tarjeta |
| PATCH /api/cards/{id} | Actualizar los datos de una tarjeta propia |
| POST /api/cards/{id}/statements | Crear o vincular un gasto planificado para un período de la tarjeta |
| GET /api/dashboard | Saldos actuales por cuenta y resumen del mes y moneda elegidos |

El dashboard requiere `month=AAAA-MM&currency=ARS`. El listado de movimientos admite filtros de mes, moneda, tipo, cuenta y categoría. Devuelve hasta 50 registros y un cursor `next`. Pasá `next.id` y `next.date` como `beforeId` y `beforeDate` con los mismos filtros. La cuenta determina la moneda del movimiento.

El alta de movimiento requiere `requestId` UUID. Reutilizalo para reintentar el mismo cuerpo. El importe `amountMinor` es un entero en unidades mínimas. Los errores tienen `code` y `message`. El servidor devuelve `X-Request-Id` en respuestas de API.

El pago confirmado requiere fecha, cuenta y categoría de gasto. La cuenta debe usar la misma moneda que el compromiso. El movimiento vinculado representa solo la parte personal. El aviso de un compromiso pendiente queda activo desde el día configurado hasta que se paga o cancela.

La descripción es opcional y admite hasta 500 caracteres. En un gasto dividido, omití `otherMinor` para dividir 50/50 o pasá el importe exacto de la otra parte en unidades mínimas. Cada parte tiene que ser mayor a cero. La descripción se incluye en la vista compartida después de aceptar la invitación.

En los cambios de estado de la otra parte, `date` recibe la fecha en que se pagó o entregó el dinero. Enviá `date: null` para volver a pendiente. Este estado es independiente del pago del titular y se guarda sin crear movimientos.

El resumen es el gasto planificado asociado con `cardId` y `statementMonth`. Para relacionar un gasto que ya existe, enviá su `paymentId`. El período del resumen puede diferir del mes de vencimiento. Los resúmenes nuevos admiten los mismos campos de división que otros gastos planificados. El titular puede invitar a otra cuenta al gasto dividido mediante el endpoint de planificación. Confirmá el pago por la ruta de planificación para generar el movimiento.

En un gasto compartido, registrar un pago admite `amountMinor` en unidades mínimas y requiere `requestId` para ese importe. Cada confirmación genera un movimiento por el pago realizado. La parte de la contraparte admite `amountMinor` como total pagado hasta el momento y actualiza el estado sin registrar un movimiento.

Los pagos ya registrados se consultan con `GET /api/planning/payments/{id}/receipts` o `GET /api/planning/shared/{id}/receipts`. Para editar importe, fecha, cuenta o categoría, enviá un `PATCH` al mismo recurso con `/{receiptId}`. Se conserva el movimiento original y se recalcula el estado del gasto dentro de la misma transacción.
