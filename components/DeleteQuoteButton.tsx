'use client';
import { useRouter } from 'next/navigation';
import ActionButton from './ActionButton';
import { deleteQuoteEverything } from '@/lib/actions';
export default function DeleteQuoteButton({ id, number }: { id: string; number: string }) {
  const router = useRouter();
  return <ActionButton className="btn danger sm" label="Delete quote" pendingLabel="Deleting…" action={deleteQuoteEverything} args={[id]} successText={`Quote ${number} deleted`}
    confirmText={`Delete quote ${number} for good? Its job, invoices and payments are deleted too, the money is removed from reports, and stock the job used is put back. This cannot be undone.`} onDone={() => router.push('/quotes')} />;
}
