import { isIPv4 } from 'node:net';

export function loadConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  const origin = (env.APP_ORIGIN || 'http://localhost:5173').trim().replace(/\/$/, '');
  if (new URL(origin).origin !== origin || (production && !origin.startsWith('https://'))) {
    throw new Error('APP_ORIGIN debe ser un origen válido y usar HTTPS en producción.');
  }
  const lanOrigin = env.APP_LAN_ORIGIN || undefined;
  if (lanOrigin) {
    const url = new URL(lanOrigin);
    const privateAddress = /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2[0-9]|3[01])\.)/.test(url.hostname);
    if (production || url.origin !== lanOrigin || url.protocol !== 'http:' || !isIPv4(url.hostname) || !privateAddress) {
      throw new Error('APP_LAN_ORIGIN requiere una dirección IPv4 privada y un entorno local.');
    }
  }
  if (production && !env.MONGODB_URI) throw new Error('Falta MONGODB_URI.');
  return {
    production, origin, lanOrigin, testing: env.NODE_ENV === 'test',
    mongoUri: env.MONGODB_URI || 'mongodb://127.0.0.1:27017/colchon?replicaSet=rs0',
    port: Number(env.PORT || 3000),
    host: env.HOST || '127.0.0.1',
    trustProxy: env.TRUST_PROXY_HOPS === '1' ? 1 : false,
  };
}
