import { useState } from 'react';
import { parseMinor } from '../../../packages/domain/money.js';
import { minorInput, money } from './client';
import type { Currency, PlannedPayment } from './types';

export const INVALID_SPLIT_MESSAGE = 'La parte de la otra persona debe ser mayor a cero y menor al total.';

export function usePaymentSplit(totalMinor: number | null, currency: Currency, original?: PlannedPayment, startDivided = false) {
  const [shared, setShared] = useState(original?.shared || startDivided);
  const [mode, setMode] = useState(original?.splitMode ?? 'EQUAL');
  const [amount, setAmount] = useState(original?.splitMode === 'CUSTOM' && original.otherMinor !== undefined
    ? minorInput(original.otherMinor, original.currency) : '');
  const custom = shared && mode === 'CUSTOM';
  const other = totalMinor && shared ? (custom ? parseMinor(amount, currency) : Math.floor(totalMinor / 2)) : null;
  const shares = totalMinor !== null && other !== null && other > 0 && other < totalMinor
    ? { mine: totalMinor - other, other } : undefined;
  return {
    shared, setShared, mode, setMode, amount, setAmount, custom, shares,
    valid: !shared || Boolean(shares),
    fields(form: FormData) {
      return {
        shared, payWith: String(form.get('payWith') ?? ''), otherMinor: custom ? shares?.other : undefined,
        inviteEmail: String(form.get('inviteEmail') ?? '').trim() || undefined,
      };
    },
  };
}

export function PaymentSplitFields({ split, currency, payWith, invitation }: {
  split: ReturnType<typeof usePaymentSplit>; currency: Currency; payWith?: string; invitation?: PlannedPayment['invitation'];
}) {
  return <>
    <label className="check-label"><input type="checkbox" checked={split.shared} onChange={event => split.setShared(event.target.checked)} /> Dividir este gasto</label>
    {split.shared && <>
      <label>Cómo se divide<select aria-label="Cómo se divide" value={split.mode} onChange={event => split.setMode(event.target.value as 'EQUAL' | 'CUSTOM')}>
        <option value="EQUAL">Mitad y mitad (50/50)</option><option value="CUSTOM">Importe personalizado</option>
      </select></label>
      {split.custom && <label>Cuánto paga la otra persona<input inputMode="decimal" required maxLength={21} placeholder="0,00"
        value={split.amount} onChange={event => split.setAmount(event.target.value)} /></label>}
      <label>Con quién <small>Opcional</small><input name="payWith" maxLength={80} defaultValue={payWith} /></label>
      {split.shares && <p className="notice">Mi parte <strong>{money(split.shares.mine, currency)}</strong> · Otra parte <strong>{money(split.shares.other, currency)}</strong></p>}
      {invitation ? <small>Invitación enviada a {invitation.recipientEmail}. Podés gestionarla desde Compartir.</small> :
        <label>Correo para invitar <small>Opcional. Si lo completás, se envía una invitación al guardar.</small>
          <input name="inviteEmail" type="email" maxLength={254} />
        </label>}
    </>}
  </>;
}
