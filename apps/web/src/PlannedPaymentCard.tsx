import type { ReactNode } from 'react';
import { money, shortDate } from './client';
import type { Currency, PlanningStatus } from './types';

const statusCopy: Record<PlanningStatus, string> = {
  PENDING: 'Pendiente', OVERDUE: 'Vencido', PAID: 'Pagado', CANCELLED: 'Cancelado',
};

interface PaymentPart {
  label: string;
  status: PlanningStatus;
  amountMinor?: number;
  paidDate?: string;
}

export function PlannedPaymentCard({ name, description, currency, dueDate, totalMinor, parts, details, actions }: {
  name: string; description?: string; currency: Currency; dueDate: string; totalMinor: number;
  parts: PaymentPart[]; details?: ReactNode; actions?: ReactNode;
}) {
  const split = parts.length > 1;
  const overdue = parts.some(part => part.status === 'OVERDUE');
  return <li className="planned-payment-card">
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
          <span className={'payment-status payment-' + part.status.toLowerCase()}>{statusCopy[part.status]}</span>
          {part.paidDate && <time dateTime={part.paidDate}>{shortDate(part.paidDate)}</time>}
        </div>
      </div>)}
    </div>
    {actions && <div className="planned-actions payment-card-actions">{actions}</div>}
  </li>;
}
