import { useEffect, useState } from 'react';
import { CURRENCY_SCALE } from '../../../packages/domain/money.js';
import type { Currency } from './types';

export class RequestError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}

export async function api<T>(path: string, options: { method?: string; data?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const { method = 'GET', data, signal } = options;
  const headers = method === 'GET' ? {} : { 'X-Colchon-Request': '1', 'Content-Type': 'application/json' };
  const response = await fetch('/api' + path, { method, headers: headers as HeadersInit, signal, body: data === undefined ? undefined : JSON.stringify(data) });
  if (!response.ok) {
    const detail = await response.json().catch(() => null);
    throw new RequestError(response.status, detail?.message ?? 'No se pudo completar la solicitud.', detail?.code);
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}

export function message(error: unknown) {
  return error instanceof RequestError ? error.message : 'No pudimos conectarnos. Volvé a intentar.';
}

export function useResource<T>(path: string, revision = 0, refreshInterval?: number) {
  const key = revision + ':' + path;
  const [state, setState] = useState<{ key: string; data?: T; error?: unknown }>();
  useEffect(() => {
    const controller = new AbortController();
    const load = () => api<T>(path, { signal: controller.signal }).then(
      data => { if (!controller.signal.aborted) setState({ key, data }); },
      error => { if (!controller.signal.aborted) setState({ key, error }); },
    );
    void load();
    if (!refreshInterval) return () => controller.abort();
    const refresh = () => { if (document.visibilityState === 'visible') void load(); };
    const timer = window.setInterval(refresh, refreshInterval);
    window.addEventListener('focus', refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [key, path, refreshInterval]);
  return state?.key === key ? state : undefined;
}

export function localDate(timeZone: string) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

export function monthLabel(month: string) {
  return new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(month + '-01T00:00:00Z'));
}

export function shortDate(date: string) {
  return new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', timeZone: 'UTC' })
    .format(new Date(date + 'T00:00:00Z'));
}

export function money(minor: string | number, currency: Currency) {
  const value = BigInt(minor);
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const factor = 10n ** BigInt(CURRENCY_SCALE[currency]);
  const integer = new Intl.NumberFormat('es-AR', { minimumGroupingDigits: 1 } as Intl.NumberFormatOptions).format(absolute / factor);
  const fraction = absolute % factor;
  const decimal = fraction ? ',' + fraction.toString().padStart(CURRENCY_SCALE[currency], '0') : '';
  const symbol = currency === 'ARS' ? '$' : currency + ' ';
  return (negative ? '−' : '') + symbol + integer + decimal;
}

export function minorInput(value: number, currency: Currency) {
  const digits = String(value).padStart(CURRENCY_SCALE[currency] + 1, '0');
  return digits.slice(0, -CURRENCY_SCALE[currency]) + ',' + digits.slice(-CURRENCY_SCALE[currency]);
}

export function requestId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // A phone on a local HTTP address still has access to getRandomValues.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
