# Copias y recuperación

Usá snapshots cifrados del replica set con retención y recuperación a un punto en el tiempo según el objetivo operativo. Protegé el acceso a los backups como el acceso a la base. Para un entorno de prueba aislado, MongoDB Database Tools permite generar un archivo con `mongodump --archive --gzip` y restaurarlo con `mongorestore --archive --gzip`, usando credenciales inyectadas por el entorno operativo y siguiendo las opciones del proveedor para consistencia.

Ensayo de restauración pendiente. Restaurá a un entorno descartable. Revisá colecciones, índices, recuentos, auditorías de movimientos y totales de una muestra sintética por moneda. Revocá las sesiones restauradas antes de habilitar el acceso. Registrá el tiempo y punto de recuperación observado.
