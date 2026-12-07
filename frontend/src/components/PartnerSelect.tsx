import type { Id, Partner } from '../api/types';
import { partnerOptions } from '../reference/partners';
import { InlineSelect, type InlineBaseProps } from './inline';
import { partnerById, partnerColorOf, partnerSelectClass, partnerShortName } from './partnerBadgeClass';

export type InlinePartnerSelectProps = InlineBaseProps<Id> & {
  /** Saved partner id. */
  value: Id;
  /** Reference partners (`/api/reference`): options are the active PARTNER-role users (BR-111). */
  partners: readonly Partner[] | undefined;
};

/**
 * Inline partner select (gig seller / producer, offer seller, task owner; api-contract "Partner
 * colour badges", "Compact partner badges and selects"): drawn as the shown partner's compact badge
 * (`.partner-select`: badge height and font, fixed width = badge width + a small chevron). Options
 * read the first name (the full name when another partner has the same first name), so the closed
 * control shows the first name; the full name is the control's tooltip. Options = active partners,
 * plus the current one if removed so it still shows. Saves on change like every `InlineSelect`; the
 * colour follows the picked partner at once.
 */
export function InlinePartnerSelect({ value, partners, className, ...rest }: InlinePartnerSelectProps) {
  const options = partnerOptions(partners, value).map((o) => ({ ...o, label: partnerShortName(o.label, partners) }));
  return (
    <InlineSelect<Id>
      {...rest}
      value={value}
      options={options}
      classNameFor={(shown) => partnerSelectClass(partnerColorOf(partnerById(partners, shown)), className)}
      titleFor={(shown) => partnerById(partners, shown)?.name}
    />
  );
}
