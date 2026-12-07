import type { Id, Partner } from '../api/types';
import { partnerOptions } from '../reference/partners';
import { InlineSelect, type InlineBaseProps } from './inline';
import { partnerById, partnerColorOf, partnerSelectClass } from './partnerBadgeClass';

export type InlinePartnerSelectProps = InlineBaseProps<Id> & {
  /** Saved partner id. */
  value: Id;
  /** Reference partners (`/api/reference`): options are the active PARTNER-role users (BR-111). */
  partners: readonly Partner[] | undefined;
};

/**
 * Inline partner select (gig seller / producer, offer seller; api-contract "Partner colour badges",
 * "Seller / producer editable in list tables"): drawn as the shown partner's badge (`.partner-select`,
 * options plain). Options = active partners, plus the current one if removed so it still shows.
 * Saves on change like every `InlineSelect`; the colour follows the picked partner at once.
 */
export function InlinePartnerSelect({ value, partners, className, ...rest }: InlinePartnerSelectProps) {
  return (
    <InlineSelect<Id>
      {...rest}
      value={value}
      options={partnerOptions(partners, value)}
      classNameFor={(shown) => partnerSelectClass(partnerColorOf(partnerById(partners, shown)), className)}
    />
  );
}
