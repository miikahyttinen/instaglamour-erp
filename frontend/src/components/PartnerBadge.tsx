import { Fragment, type ReactNode } from 'react';
import type { PartnerColor } from '../api/enums';
import type { Id, Partner, Person } from '../api/types';
import { splitPartnerTokens } from '../lib/partnerTokens';
import { usePartner, useReference } from '../reference/useReference';
import { partnerBadgeClass, partnerById, partnerColorOf, partnerShortName } from './partnerBadgeClass';

export interface PartnerBadgeProps {
  /** The partner's full name: tooltip (`title`), accessible name and, with `full`, the text. */
  name: string;
  color: PartnerColor | null | undefined;
  /**
   * Text of the compact badge (default: the first name). Pass `partnerShortName(name, partners)`
   * when the reference list is at hand, so partners with the same first name stay apart.
   */
  short?: string;
  /**
   * People list / person page (the name is the row's identity): the full name, sized to it.
   * `children` may replace the text there (e.g. a link with the name).
   */
  full?: boolean;
  children?: ReactNode;
  className?: string;
}

/**
 * A partner's name as a value (design.md "Partner badges"): pastel fill and same-hue dark text from
 * the partner's colour (null → neutral grey), 6 px radius, body font in normal case. Compact by
 * default (api-contract "Compact partner badges and selects"): the first name in a box of one fixed
 * size (22 px × `--partner-badge-width`, a longer name is cut with "…"); the full name is the
 * tooltip and what screen readers (and text queries) get. `full`: the full name, auto width.
 * Not for native selects, inputs or running sentences of notices / errors.
 */
export function PartnerBadge({ name, color, short, full, children, className }: PartnerBadgeProps) {
  const classes = [partnerBadgeClass(color), full ? 'partner-badge-full' : null, className]
    .filter(Boolean)
    .join(' ');
  if (full) {
    return (
      <span className={classes} data-partner-color={color ?? 'NONE'}>
        {children ?? name}
      </span>
    );
  }
  const fullName = name.trim();
  const text = short ?? partnerShortName(fullName);
  return (
    <span className={classes} data-partner-color={color ?? 'NONE'} title={fullName}>
      {text === fullName ? (
        fullName
      ) : (
        <>
          <span className="partner-badge-text" aria-hidden="true">
            {text}
          </span>
          <span className="visually-hidden">{fullName}</span>
        </>
      )}
    </span>
  );
}

/** Text of a compact badge for `name`, kept apart from partners with the same first name. */
function usePartnerShortName(name: string): string {
  const { data: reference } = useReference();
  return partnerShortName(name, reference?.partners);
}

export interface PartnerBadgeOfProps {
  /** Partner already looked up (e.g. a table holding the reference list); undefined = unknown. */
  partner: Partner | undefined;
  /** Plain text shown for an unknown partner. */
  fallback?: string;
  className?: string;
}

/** Compact badge with the partner's name and colour; unknown partner → the fallback text. */
export function PartnerBadgeOf({ partner, fallback = '–', className }: PartnerBadgeOfProps) {
  const short = usePartnerShortName(partner?.name ?? '');
  if (!partner) return <>{fallback}</>;
  return <PartnerBadge name={partner.name} short={short} color={partnerColorOf(partner)} className={className} />;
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
  /** Content instead of the plain name (e.g. a link with the name); shown in full. */
  children?: ReactNode;
  /** People list / person page: full-name, auto-width badge (see `PartnerBadge`). */
  full?: boolean;
  className?: string;
}

/**
 * A person's name: as a partner badge when the person has a partner record (active or removed,
 * partner or accountant — the same people the reference partner list resolves), else plain.
 * Compact (first name) unless `full`.
 */
export function PersonName({ person, children, full, className }: PersonNameProps) {
  const short = usePartnerShortName(person.name);
  if (!person.partner) return <>{children ?? person.name}</>;
  return (
    <PartnerBadge
      name={person.name}
      short={short}
      full={full}
      color={partnerColorOf({ name: person.name, color: person.partner.color })}
      className={className}
    >
      {children}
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
