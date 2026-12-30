import { useState } from 'react';
import { money, shortDate, useResource } from './client';
import { PayForm } from './PayForm';
import { Modal, Notice } from './ui';
import type { Account, Category, PaymentReceipt, PlannedPayment } from './types';

export function PaymentHistory({ payment, path, accounts, categories, today, close, done }: {
  payment: Pick<PlannedPayment, 'name' | 'currency' | 'shareMinor' | 'paidMinor' | 'shared' | 'reservation'>;
  path: string; accounts: Account[]; categories: Category[]; today: string;
  close: () => void; done: (removed?: boolean) => void;
}) {
  const [selected, setSelected] = useState<PaymentReceipt>();
  const [revision, setRevision] = useState(0);
  const receipts = useResource<PaymentReceipt[]>(path, revision);
  if (selected) return <PayForm payment={payment} receipt={selected} path={path + '/' + selected.id}
    accounts={accounts} categories={categories} today={today} close={() => setSelected(undefined)}
    done={() => done()} corrected={() => done(true)} />;

  return <Modal title={'Pagos de ' + payment.name} close={close}>
    {!receipts?.data ? <Notice error={receipts?.error} retry={() => setRevision(value => value + 1)} /> :
      receipts.data.length ? <ul className="movement-list">
        {receipts.data.map(item => <li key={item.id}>
          <button type="button" onClick={() => setSelected(item)}>
            <span className="movement-label">
              <strong>{money(item.amountMinor, payment.currency)}</strong>
              <small>{shortDate(item.date)} · {accounts.find(account => account.id === item.accountId)?.name}</small>
            </span>
            <span className="text-button">Editar pago</span>
          </button>
        </li>)}
      </ul> : <p className="muted">Todavía no hay pagos registrados.</p>}
  </Modal>;
}
