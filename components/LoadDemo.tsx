'use client';
import ActionButton from './ActionButton';
import { loadDemoCatalogue } from '@/lib/actions';
export default function LoadDemo() {
  return <ActionButton className="btn primary" label="Load starter catalogue" pendingLabel="Loading…" action={loadDemoCatalogue} successText="Starter catalogue loaded" confirmText="Load the starter materials, machines, labour, finishing and products? Check the prices and change them to match your business before quoting." />;
}
