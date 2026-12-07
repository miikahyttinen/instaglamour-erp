import { Fragment, type ReactNode } from 'react';
import type { PartnerColor } from '../api/enums';
import type { Id, Partner, Person } from '../api/types';
import { splitPartnerTokens } from '../lib/partnerTokens';
import { usePartner, useReference } from '../reference/useReference';
import { partnerBadgeClass, partnerById, partnerColorOf } from './partnerBadgeClass';

export interface PartnerBadgeProps {
  /** The partner's name (or other content, e.g. a link with the name). */
  children: ReactNode;
  color: PartnerColor | null | undefined;
  className?: string;
  title?: string;
}

/**
 * A partner's name as a value (design.md "Partner badges"): pastel fill and same-hue dark text from
 * the partner's colour (null → neutral grey), 6 px radius, body font in normal case, tag height.
 * Not for native selects, inputs or running sentences of notices / errors.
 */
export function PartnerBadge({ children, color, className, title }: PartnerBadgeProps) {
  return (
    <span
      className={[partnerBadgeClass(color), className].filter(Boolean).join(' ')}
      data-partner-color={color ?? 'NONE'}
      title={title}
    >
      {children}
    </span>
  );
}

export interface PartnerBadgeOfProps {
  /** Partner already looked up (e.g. a table holding the reference list); undefined = unknown. */
  partner: Partner | undefined;
  /** Plain text shown for an unknown partner. */
  fallback?: string;
  className?: string;
}

/** Badge with the partner's name and colour; unknown partner → the fallback text. */
export function PartnerBadgeOf({ partner, fallback = '–', className }: PartnerBadgeOfProps) {
  if (!partner) return <>{fallback}</>;
  return (
    <PartnerBadge color={partnerColorOf(partner)} className={className}>
      {partner.name}
    </PartnerBadge>
  );
}

export interface PartnerRefProps {
  /** Partner id (reference partners, incl. removed partners and accountants). */
  id: Id | null | undefined;
  /** Plain text shown when the id is empty or unknown. */
  fallback?: string;
  className?: string;
}

/** Badge of a partner looked up by id from `/api/reference`; unknown / empty id → the fallback. */
export function PartnerRef({ id, fallback = '–', className }: PartnerRefProps) {
  return <PartnerBadgeOf partner={usePartner(id)} fallback={fallback} className={className} />;
}

export interface PersonNameProps {
  person: Pick<Person, 'name' | 'partner'>;
  /** Content instead of the plain name (e.g. a link with the name). */
  children?: ReactNode;
  className?: string;
}

/**
 * A person's name: as a partner badge when the person has a partner record (active or removed,
 * partner or accountant — the same people the reference partner list resolves), else plain.
 */
export function PersonName({ person, children, className }: PersonNameProps) {
  const content = children ?? person.name;
  if (!person.partner) return <>{content}</>;
  return (
    <PartnerBadge color={partnerColorOf({ name: person.name, color: person.partner.color })} className={className}>
      {content}
    </PartnerBadge>
  );
}

/**
 * A translated line with partner tokens (`partnerToken`): plain parts as text, each token as a
 * badge (unknown partner → '–'). Text without tokens renders unchanged.
 */
export function TextWithPartners({ text }: { text: string }) {
  const { data: reference } = useReference();
  return (
    <>
      {splitPartnerTokens(text).map((part, i) =>
        typeof part === 'string' ? (
          <Fragment key={i}>{part}</Fragment>
        ) : (
          <PartnerBadgeOf key={i} partner={partnerById(reference?.partners, part.partnerId)} />
        ),
      )}
    </>
  );
}
