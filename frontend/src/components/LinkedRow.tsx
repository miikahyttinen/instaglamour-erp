import type { HTMLAttributes, ReactNode } from 'react';
import { useRowLink } from './rowLink';

/** Extra row handlers (e.g. a context menu); the whole-row click handlers are LinkedRow's own. */
export type ExtraRowProps = Omit<
  HTMLAttributes<HTMLTableRowElement>,
  'className' | 'children' | 'onClick' | 'onAuxClick' | 'onMouseDown'
>;

/**
 * Table row that opens `href` on a click outside its links / controls (`useRowLink`). Only rendered
 * for tables given a `rowHref`, so tables without one need no router.
 */
export function LinkedRow({
  href,
  className,
  extra,
  children,
}: {
  href: string;
  className?: string;
  extra?: ExtraRowProps;
  children: ReactNode;
}) {
  const props = useRowLink()(href)!;
  return (
    <tr
      {...extra}
      {...props}
      className={[className, props.className].filter(Boolean).join(' ')}
    >
      {children}
    </tr>
  );
}
