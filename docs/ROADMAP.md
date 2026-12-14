# Roadmap de Colchón

Actualizado el 12 de diciembre de 2026.

Colchón funciona en local para registrar movimientos, consultar saldos y planificar gastos propios o compartidos. La app se puede probar en la Mac y desde el celular por Wi‑Fi. El despliegue público todavía está pendiente.

## Estado por fase

| Fase | Estado | Disponible | Pendiente |
|---|---|---|---|
| 0. Fundaciones | Parcial | Docker Compose y MongoDB con replica set verificados en local, documentación, identidad visual, auditoría de operaciones y workflow de QA. | Ejecutar el pipeline remoto, preparar el entorno de prueba online y ensayar la restauración de un backup. |
| 1. MVP personal | Funcional en local | Registro, inicio y cierre de sesión, perfil, espacio privado, cuentas y categorías con iconos configurables. Ingresos y gastos con edición, duplicación y eliminación lógica. Cada cuenta muestra su saldo actual en su moneda. El historial e Inicio muestran la cuenta de cada movimiento. | Transferencias entre cuentas, ajustes de saldo y ciclo de vida de la cuenta. La preparación para el registro público se detalla abajo. |
| 2. Planificación | Parcial | Meses anteriores y futuros, acceso a meses con gastos, descripción, vencimiento, avisos en Inicio y filtros por estado. Se pueden editar y cancelar compromisos pendientes. Confirmar el pago propio registra un movimiento auditado e idempotente. | Recurrencias, calendario, proyecciones y avisos por correo. |
| 3. Tarjetas | Parcial | Tarjetas con descripción privada, cierre y vencimiento habituales. Carga manual del resumen o vínculo con un gasto existente. División por mitades o importe e invitación al resumen desde Tarjetas. Un resumen activo por tarjeta y mes. Pago y estado sincronizados con Planificar. | Consumos por tarjeta, cuotas y armado del resumen a partir de esos consumos. Los consumos alimentarán el resumen y el pago confirmado será el movimiento en la cuenta. |
| 4. Colaboración | Parcial | División 50/50 o por importe personalizado. Invitaciones a otra cuenta de Colchón, aceptación y revocación por gasto. Cada persona tiene un importe y un estado independiente de pago total, parcial o pendiente. El destinatario puede registrar pagos en su cuenta. El titular también puede anotar un pago informado por la otra parte sin generar movimientos. El resumen mensual incluye los gastos compartidos aceptados. | Espacios compartidos con membresías y roles, división entre más de dos personas, reintegros y liquidaciones. |
| 5. Análisis y datos | Pendiente | El resumen básico mensual por moneda está disponible en el MVP personal. | Reportes por categoría y período, presupuestos, metas, importación CSV con previsualización y reversión, y exportación. |
| 6. Experiencia móvil y PWA | Parcial | Interfaz responsive, barra móvil fija, acceso desde el celular en la misma Wi‑Fi y manifiesto web. | Instalación PWA completa, avisos push, modo offline controlado, revisión de accesibilidad y evaluación de una app móvil nativa. |

**Verificación local más reciente.** Pasaron la compilación, cinco pruebas unitarias y de integración y siete flujos de navegador. Se probaron la actualización de saldos, los iconos, la cuenta de origen o destino del movimiento, la planificación entre meses y el pago independiente de cada parte y el vínculo entre resúmenes de tarjeta y gastos planificados. La posición de la barra móvil también se comprobó en WebKit. [Pruebas](TESTING.md)

## Antes de abrir el registro al público

1. **Probar el despliegue online.** Configurar un entorno separado con HTTPS, dominio, MongoDB autenticado, secretos y monitoreo. Probar registro, movimientos y gastos compartidos con dos cuentas de prueba.
2. **Completar la seguridad de las cuentas.** Verificar el correo antes de habilitar invitaciones por dirección, agregar recuperación de contraseña e incorporar límites de autenticación por cuenta e IP.
3. **Preparar la operación.** Verificar el pipeline remoto, probar una restauración y definir la baja de cuentas y la exportación de datos. Hacer una migración local solo si se decide conservar esos datos.

[Despliegue](DEPLOYMENT.md) · [Seguridad](SECURITY.md) · [Copias y recuperación](BACKUP_RECOVERY.md)

## Orden propuesto para el producto

1. **Gastos recurrentes y calendario.** Cargar un gasto fijo una vez y revisar los próximos vencimientos agrupados por fecha.
2. **Reintegros de gastos compartidos.** Registrar quién adelantó el total, cuánto falta devolver y qué parte se saldó.
3. **Consumos y cuotas de tarjeta.** Completar el detalle que compone el resumen. Mantener un solo gasto planificado por tarjeta y período.
