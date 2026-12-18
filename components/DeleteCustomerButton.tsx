'use client';
import { useRouter } from 'next/navigation';
import ActionButton from './ActionButton';
import { deleteCustomer } from '@/lib/actions';
export default function DeleteCustomerButton({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  return <ActionButton className="btn danger" label="Delete" pendingLabel="Deleting…" action={deleteCustomer} args={[id]} successText="Customer deleted"
    confirmText={`Delete ${name} for good? This cannot be undone. Customers with quotes or jobs can only be archived.`} onDone={() => router.push('/customers')} />;
}
