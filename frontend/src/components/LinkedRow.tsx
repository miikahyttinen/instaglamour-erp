import type { ReactNode } from 'react';
import { useRowLink } from './rowLink';

/**
 * Table row that opens `href` on a click outside its links / controls (`useRowLink`). Only rendered
 * for tables given a `rowHref`, so tables without one need no router.
 */
export function LinkedRow({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  const props = useRowLink()(href)!;
  return (
    <tr
      {...props}
      className={[className, props.className].filter(Boolean).join(' ')}
    >
      {children}
    </tr>
  );
}
