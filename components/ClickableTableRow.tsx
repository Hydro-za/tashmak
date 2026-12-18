'use client';

import { useRouter } from 'next/navigation';
import type { MouseEvent, ReactNode } from 'react';

export default function ClickableTableRow({
  href,
  children,
  className = '',
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  const router = useRouter();

  function openRow(event: MouseEvent<HTMLTableRowElement>) {
    const target = event.target;
    if (target instanceof Element && target.closest('a,button,input,select,textarea,[role="button"]')) {
      return;
    }
    router.push(href);
  }

  return (
    <tr className={className} onClick={openRow} onMouseEnter={() => router.prefetch(href)} onTouchStart={() => router.prefetch(href)}>
      {children}
    </tr>
  );
}
