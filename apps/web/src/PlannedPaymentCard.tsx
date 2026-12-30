import type { ReactNode } from 'react';
import { money, shortDate } from './client';
import type { Currency, PlanningStatus } from './types';

export const paymentStatusLabels: Record<PlanningStatus, string> = {
  PENDING: 'Pendiente', OVERDUE: 'Vencido', PAID: 'Pagado', CANCELLED: 'Cancelado',
};

interface PaymentPart {
  label: string;
  status: PlanningStatus;
  amountMinor?: number;
  paidDate?: string;
  paidMinor?: number;
  reservation?: { amountMinor: number; accountName?: string };
}

export function PlannedPaymentCard({ id, highlighted, name, description, currency, dueDate, totalMinor, parts, details, actions }: {
  id?: string; highlighted?: boolean; name: string; description?: string; currency: Currency; dueDate: string; totalMinor: number;
  parts: PaymentPart[]; details?: ReactNode; actions?: ReactNode;
}) {
  const split = parts.length > 1;
  const overdue = parts.some(part => part.status === 'OVERDUE');
  return <li id={id} className={'planned-payment-card' + (highlighted ? ' payment-card-highlighted' : '')}>
    <div className="payment-card-heading">
      <time className={'payment-date' + (overdue ? ' payment-date-overdue' : '')} dateTime={dueDate}
        aria-label={'Vencimiento: ' + shortDate(dueDate)}>
        <strong aria-hidden="true">{dueDate.slice(-2)}</strong>
        <small aria-hidden="true">{shortDate(dueDate).replace(/^\d+\s*/, '').replace(/\.$/, '')}</small>
      </time>
      <div className="payment-card-title">
        <h3>{name}</h3>
        {description && <p className="planned-description">{description}</p>}
        {details && <div className="payment-card-details">{details}</div>}
      </div>
      <div className="payment-card-total">
        <small>{split ? 'Total del gasto' : 'Importe'}</small>
        <strong>{money(totalMinor, currency)}</strong>
      </div>
    </div>
    <div className={'payment-card-parts' + (split ? ' payment-card-split' : '')}>
      {parts.map((part, index) => <div className="payment-card-part" key={index} role="group" aria-label={part.label}>
        {split && <span className="payment-part-label">{part.label}</span>}
        {part.amountMinor !== undefined && <strong className="payment-part-amount">{money(part.amountMinor, currency)}</strong>}
        <div className="payment-part-state">
          <span className={'payment-status payment-' + part.status.toLowerCase()}>{part.status !== 'CANCELLED' && part.status !== 'PAID' && part.paidMinor ? 'Pago parcial' : paymentStatusLabels[part.status]}</span>
          {part.paidDate && <time dateTime={part.paidDate}>{shortDate(part.paidDate)}</time>}
          {part.status !== 'CANCELLED' && part.status !== 'PAID' && part.paidMinor && part.amountMinor !== undefined
            ? <small>Pagado {money(part.paidMinor, currency)} · Falta {money(part.amountMinor - part.paidMinor, currency)}</small>
            : null}
        </div>
        {part.reservation && <div className="payment-reservation">
          <small>Reservado {money(part.reservation.amountMinor, currency)}{part.reservation.accountName && ' en ' + part.reservation.accountName}</small>
          {!part.paidMinor && <small>Falta pagar {money(part.amountMinor ?? totalMinor, currency)}</small>}
          <small>Falta separar {money(Math.max(0, (part.amountMinor ?? totalMinor) - (part.paidMinor ?? 0) - part.reservation.amountMinor), currency)}</small>
        </div>}
      </div>)}
    </div>
    {actions && <div className="planned-actions payment-card-actions">{actions}</div>}
  </li>;
}
