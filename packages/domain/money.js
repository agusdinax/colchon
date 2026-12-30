export const CURRENCY_SCALE = Object.freeze({ ARS: 2, USD: 2, USDT: 6 });
export const MAX_MINOR = 1_000_000_000_000;

export function reservationCapacity(available, alreadyReserved = 0) {
  const free = BigInt(available);
  return (free > 0n ? free : 0n) + BigInt(alreadyReserved);
}

export function parseMinor(value, currency) {
  const scale = CURRENCY_SCALE[currency];
  const match = /^(\d{1,13})(?:[,.](\d+))?$/.exec(value.trim());
  if (scale === undefined || !match || (match[2]?.length ?? 0) > scale) return null;
  const minor = BigInt(match[1]) * (10n ** BigInt(scale)) + BigInt((match[2] ?? '').padEnd(scale, '0'));
  return minor <= BigInt(MAX_MINOR) ? Number(minor) : null;
}

