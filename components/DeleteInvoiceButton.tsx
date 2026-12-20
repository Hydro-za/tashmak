'use client';
import { useRouter } from 'next/navigation';
import ActionButton from './ActionButton';
import { deleteInvoice } from '@/lib/actions';
/** Main owner only: delete an invoice for good. */
export default function DeleteInvoiceButton({ id, number, after }: { id: string; number: string; after: string }) {
  const router = useRouter();
  return <ActionButton className="btn danger sm" label="Delete invoice" pendingLabel="Deleting…" action={deleteInvoice} args={[id]} successText={`Invoice ${number} deleted`}
    confirmText={`Delete invoice ${number} for good? Its payments and history are deleted too and the money is removed from reports. If it is a job's final invoice, a finished job goes back to "Ready for invoice". The number is not reused. This cannot be undone.`}
    onDone={() => router.push(after)} />;
}
