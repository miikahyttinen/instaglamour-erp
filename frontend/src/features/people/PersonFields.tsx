import { useTranslation } from 'react-i18next';
import type { RoleKey } from '../../api/enums';
import type { Person } from '../../api/types';
import { InlineCheckboxGroup, InlineSwitch, InlineText } from '../../components/inline';
import { warningMessage } from '../../i18n/labels';
import { useLang } from '../../i18n/useLang';
import { useMusicianRoles, usePersonRoles, useRoleName, withCurrentRoles } from '../../reference/roleNames';
import type { Notice } from './Notices';
import { useUpdatePerson } from './queries';

interface FieldProps {
  person: Person;
  /** Accessible name (unique per row in tables). */
  label: string;
  hideLabel?: boolean;
  className?: string;
  onNotice: (notice: Notice) => void;
}

/**
 * Person name, edited in place (NFR-8): blur or Enter saves one PATCH `{ name }`.
 * Empty → REQUIRED (UC-014 E1); a duplicate name saves and shows the DUPLICATE_NAME warning.
 */
export function PersonNameField({ person, label, hideLabel, className, onNotice }: FieldProps) {
  const { t } = useTranslation();
  const lang = useLang();
  const update = useUpdatePerson();
  return (
    <InlineText
      label={label}
      hideLabel={hideLabel}
      className={className}
      required
      maxLength={500}
      field="name"
      value={person.name}
      onSave={async (name) => {
        const result = await update.mutateAsync({ id: person.id, body: { name } });
        if (result.warnings.length > 0) {
          onNotice({
            text: t('people.renamed', { name: result.person.name }),
            warnings: result.warnings.map((w) => warningMessage(t, w, lang)),
          });
        }
      }}
    />
  );
}

/** Active switch: saves `{ active }` on change and tells which person was (de)activated. */
export function PersonActiveSwitch({ person, label, hideLabel, className, onNotice }: FieldProps) {
  const { t } = useTranslation();
  const update = useUpdatePerson();
  return (
    <InlineSwitch
      label={label}
      hideLabel={hideLabel}
      className={className}
      field="active"
      value={person.active}
      onSave={async (active) => {
        const result = await update.mutateAsync({ id: person.id, body: { active } });
        onNotice({
          text: t(active ? 'people.activated' : 'people.deactivated', { name: result.person.name }),
          warnings: [],
        });
      }}
    />
  );
}

/**
 * Roles the person can play: a checkbox list of the active roles in configured order
 * (`reference.costTypes.personRoles`, no "Oma rooli") plus the person's roles that are now
 * inactive (so they still show and can be removed). Every change saves the whole list with one
 * PATCH `{ roles }` (NFR-8), Esc after a failed save restores the saved roles.
 */
export function PersonRolesField({ person, label, hideLabel, className, hint }: Omit<FieldProps, 'onNotice'> & { hint?: string }) {
  const update = useUpdatePerson();
  const roleName = useRoleName();
  const offered = usePersonRoles();
  const roles = useMusicianRoles();
  const options = withCurrentRoles(offered, person.roles, roles).map((role) => ({ value: role, label: roleName(role) }));
  return (
    <InlineCheckboxGroup<RoleKey>
      label={label}
      hideLabel={hideLabel}
      className={['person-roles-field', className].filter(Boolean).join(' ')}
      hint={hint}
      field="roles"
      value={person.roles}
      options={options}
      onSave={async (roles) => {
        await update.mutateAsync({ id: person.id, body: { roles } });
      }}
    />
  );
}
