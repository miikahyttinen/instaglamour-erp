import { Check } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { PARTNER_COLORS, type PartnerColor } from '../../api/enums';
import type { Person } from '../../api/types';
import { InlineAnnouncer, InlineStateIcon, useInlineSave } from '../../components/inline';
import { PartnerBadge } from '../../components/PartnerBadge';
import { fixedPartnerColor, partnerBadgeClass } from '../../components/partnerBadgeClass';
import { usePatchPartnerColor } from './queries';

/** Swatch values: the eight colours, then "none" (neutral grey). */
const CHOICES: readonly (PartnerColor | null)[] = [...PARTNER_COLORS, null];
const NONE = 'NONE';

interface Props {
  /** A person with a partner record (any role, active or removed). */
  person: Person;
  isMe: boolean;
  disabled?: boolean;
}

/**
 * Partner badge colour on the person page (api-contract "Partner colour badges"): eight swatches +
 * "none" as a radio group (arrow keys move and save, like any radio group), saved at once via
 * PATCH /api/people/{id}/partner with the usual saving / saved / error states, and a live badge
 * preview of the chosen colour. Render inside a `FieldList`.
 */
export function PartnerColorField({ person, isMe, disabled }: Props) {
  const { t } = useTranslation();
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const patch = usePatchPartnerColor(isMe);
  const state = useInlineSave<PartnerColor | null>({
    value: person.partner?.color ?? null,
    save: (color) => patch.mutateAsync({ id: person.id, color }),
    field: 'color',
    disabled,
  });
  const error = state.status === 'error' ? state.error : null;
  const label = t('people.partnerColor.label');
  // A colour fixed in code for this first name wins over the stored one (owner decision
  // 2026-12-07): the picker still saves, the preview and every badge show the fixed colour.
  const fixed = fixedPartnerColor(person.name);
  const fixedId = `${id}-fixed`;
  const nameOf = (color: PartnerColor | null) =>
    color ? t(`people.partnerColor.colors.${color}`) : t('people.partnerColor.none');

  return (
    <fieldset
      className={['inline-field', 'partner-color-field', `is-${state.status}`, disabled && 'is-disabled']
        .filter(Boolean)
        .join(' ')}
      aria-invalid={error ? true : undefined}
      aria-describedby={[error ? errorId : null, fixed ? fixedId : null, hintId].filter(Boolean).join(' ')}
      disabled={disabled}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && state.status === 'error') {
          e.preventDefault();
          state.revert();
        }
      }}
    >
      <legend>
        <span>{label}</span>
        <InlineStateIcon status={state.status} />
      </legend>
      <div className="partner-color-body">
        <div className="partner-color-swatches">
          {CHOICES.map((color) => {
            const name = nameOf(color);
            const checked = state.draft === color;
            return (
              <label key={color ?? NONE} className="partner-color-swatch" title={name}>
                <input
                  type="radio"
                  className="visually-hidden"
                  name={`${id}-color`}
                  value={color ?? NONE}
                  checked={checked}
                  aria-label={name}
                  onChange={() => void state.commit(color)}
                />
                <span className={partnerBadgeClass(color)} aria-hidden="true">
                  {checked && <Check />}
                </span>
              </label>
            );
          })}
        </div>
        <p className="partner-color-preview">
          <span className="visually-hidden">{t('people.partnerColor.preview')}: </span>
          <PartnerBadge color={fixed ?? state.draft}>{person.name}</PartnerBadge>
        </p>
      </div>
      {fixed && (
        <p id={fixedId} className="small field-hint partner-color-fixed">
          {t('people.partnerColor.fixed')}
        </p>
      )}
      <p id={hintId} className="muted small field-hint">
        {t('people.partnerColor.hint')}
      </p>
      {error && (
        <p id={errorId} className="field-error">
          {error}
        </p>
      )}
      <InlineAnnouncer label={label} status={state.status} error={state.error} />
    </fieldset>
  );
}
