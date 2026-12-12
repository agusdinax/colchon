# Despliegue

`compose.yaml` configura desarrollo local y pruebas. El contenedor web puede servir la API y los assets del build desde el mismo origen.

Antes de un despliegue público, completá los controles pendientes en [Seguridad](SECURITY.md). En producción ejecutá la imagen con `NODE_ENV=production`, `APP_ORIGIN` con HTTPS, `MONGODB_URI` secreta apuntando a un replica set autenticado, y un proxy TLS. Conservá `TRUST_PROXY_HOPS=0` cuando Express recibe la conexión directamente. Usá `1` exclusivamente detrás de un proxy con red restringida y que sobrescriba cabeceras de forwarding. Los puertos de aplicación y base solo deben ser accesibles desde los servicios autorizados.

`GET /health` da un indicador básico de conectividad. Configurá alertas de aplicación, políticas de backup, separación de ambientes y rotación de credenciales en la plataforma. El contrato OpenAPI está en el repositorio.

## Probar desde otro dispositivo en tu Wi-Fi

En una red privada de confianza, levantá Compose con ambos archivos y la IP local de la Mac. El archivo adicional habilita el puerto web en esa IP y conserva el acceso desde localhost. MongoDB sigue publicado solo en localhost.

```sh
COLCHON_LAN_IP="$(ipconfig getifaddr en0)" docker compose -f compose.yaml -f compose.lan.yaml up -d --build app
```

Con el celular en la misma Wi-Fi, abrí esa IP con `http://` y el puerto `3000`. Usá la cuenta de prueba para este modo HTTP. Para volver al acceso exclusivo desde la Mac, ejecutá `docker compose up -d --no-deps app` sin el archivo adicional.
