# Modelo de datos

## Persistencia implementada

```mermaid
erDiagram
  USER ||--o{ SESSION : inicia
  USER ||--|| FINANCIAL_SPACE : posee
  FINANCIAL_SPACE ||--o{ FINANCIAL_ACCOUNT : contiene
  FINANCIAL_SPACE ||--o{ CATEGORY : contiene
  FINANCIAL_SPACE ||--o{ TRANSACTION : contiene
  FINANCIAL_ACCOUNT ||--o{ TRANSACTION : registra
  CATEGORY ||--o{ TRANSACTION : clasifica
  FINANCIAL_SPACE ||--o{ PLANNED_PAYMENT : planifica
  FINANCIAL_SPACE ||--o{ CREDIT_CARD : registra
  CREDIT_CARD o|--o{ PLANNED_PAYMENT : resume
  PLANNED_PAYMENT o|--o| TRANSACTION : vincula
  PLANNED_PAYMENT ||--o| PLANNING_SHARE : comparte
  USER ||--o{ PLANNING_SHARE : recibe
  FINANCIAL_SPACE ||--o{ AUDIT_LOG : audita
```

Los modelos usan `createdAt` y `updatedAt`. Los índices cubren correo único, digest único y vencimiento de sesión, espacio personal único por dueño, nombre de categoría por espacio y tipo, listados del libro e idempotencia por espacio. El filtro de eliminados usa `deletedAt`. La clave idempotente guarda un digest de la solicitud original y permanece reservada tras la eliminación.

ARS y USD usan dos decimales. USDT usa seis. API y MongoDB guardan importes individuales como enteros seguros acotados. El servicio agrega montos con Decimal128 y opera el resultado como BigInt. Los totales viajan como cadenas enteras. Las entradas con decimales excedentes se rechazan. Las monedas se presentan por separado. La fecha contable se envía como `AAAA-MM-DD`, con el día actual propuesto según la zona del perfil.

La planificación guarda por espacio el total, la parte personal, la moneda, el vencimiento y el día inicial de aviso. Al dividir 50/50, una unidad mínima impar se asigna a la parte personal. La división por monto fijo calcula la parte personal como el total menos la otra parte. Los registros anteriores sin modalidad explícita se leen como 50/50 cuando están marcados como divididos. El vencimiento se calcula con la zona horaria del perfil. Confirmar un pago guarda el gasto por la parte personal, su vínculo y ambos eventos de auditoría en una transacción. Los reintentos equivalentes devuelven el pago existente. Una operación directa sobre un movimiento vinculado queda bloqueada para preservar el pago.

La invitación a un gasto vincula el ID del destinatario con un gasto del espacio propietario. Un índice único por gasto permite un destinatario para cada gasto dividido. El servidor proyecta campos específicos según el estado de la invitación.

En gastos divididos, `otherPaidDate` registra la fecha informada para la otra parte. Si falta, esa parte sigue pendiente. El dato se mantiene separado de `paidDate` y del movimiento del titular. Cambiarlo no crea transacciones. Si la otra parte figura pagada, corregí ese estado antes de cambiar los importes o cancelar el gasto.

La tarjeta guarda nombre, descripción privada, emisor, últimos cuatro dígitos opcionales, moneda y días habituales de cierre y vencimiento. El resumen manual es un gasto de planificación con una tarjeta y un período asociados. Un índice parcial limita a uno los resúmenes pendientes o pagados por tarjeta y período. Vincular un gasto existente conserva su identidad, fechas y movimiento de pago, si lo tuviera.

## Entidades previstas

| Entidades | Clave y regla principal |
|---|---|
| SpaceMember, Invitation | Membresía única por espacio y usuario. Invitación con token hasheado y vencimiento, vinculada al espacio y correo. |
| RecurringRule | Compromiso por espacio y moneda. Índice único de serie y ocurrencia. |
| InstallmentPlan, Installment | Cuota única por plan y número. Los consumos y cuotas componen el resumen del período. |
| Budget, SavingsGoal, Contribution | Presupuesto por espacio, moneda, período y categoría. Aportes identificados por meta y moneda, con trazabilidad. |
| ExpenseSplit, Settlement | Montos enteros y aportes por participante. Las partes deben sumar el total. Liquidaciones parciales con idempotencia. |
| Reminder, Notification | Zona y preferencias del destinatario. Entrega única por evento, ocurrencia, canal y destinatario. |
| Attachment, ImportJob, ExchangeRate | Archivos privados con acceso por objeto. Filas importadas trazables al lote. Tipos de cambio con moneda origen, destino, fecha y fuente. |

Las transferencias futuras usarán dos apuntes coordinados. Solo el pago registrado afecta el saldo real. Las cuotas distribuirán el resto de redondeo en unidades mínimas de forma determinista.
