import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { isApiError } from '../../api/client';
import { PARTNER_ROLES, type ErrorCode, type FieldCode, type PartnerRole } from '../../api/enums';
import type { Person } from '../../api/types';
import { useSignedInPartner } from '../../auth/SignedInContext';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { Field } from '../../components/fields';
import { InlineSelect, InlineText } from '../../components/inline';
import { Notice as NoticeMessage } from '../../components/Notice';
import { StatusTag } from '../../components/StatusTag';
import { allowedEmailDomain } from '../../config';
import { apiErrorMessage } from '../../i18n/labels';
import { isAccountant } from '../../reference/partners';
import type { Notice } from './Notices';
import { checkPartnerEmail, EMAIL_MAX, hasSignIn, isAccountantPerson } from './partnerRules';
import { PartnerColorField } from './PartnerColorField';
import { useRemovePartner, useSetPartner } from './queries';

/** "Osakas" tag for the people list and the person page header. */
export function PartnerTag() {
  const { t } = useTranslation();
  return <StatusTag tone="info">{t('people.partner.tag')}</StatusTag>;
}

/** "Kirjanpitäjä" tag (api-contract "Accountant role"), like the partner tag. */
export function AccountantTag() {
  const { t } = useTranslation();
  return <StatusTag tone="muted">{t('people.partner.accountantTag')}</StatusTag>;
}

/** The person's sign-in tag: Osakas, Kirjanpitäjä, or nothing. */
export function SignInTag({ person }: { person: Pick<Person, 'partner'> }) {
  if (!hasSignIn(person)) return null;
  return isAccountantPerson(person) ? <AccountantTag /> : <PartnerTag />;
}

/** Role of a person's (possibly removed) partner record; PARTNER when none or missing. */
function roleOf(person: Pick<Person, 'partner'>): PartnerRole {
  return person.partner?.role === 'ACCOUNTANT' ? 'ACCOUNTANT' : 'PARTNER';
}

/** Texts for the 409s of a role change (instead of the "remove partner status" texts). */
function roleErrorMessages(t: TFunction): Partial<Record<ErrorCode, string>> {
  return {
    CANNOT_REMOVE_SELF: t('people.partner.roleErrors.CANNOT_REMOVE_SELF'),
    LAST_PARTNER: t('people.partner.roleErrors.LAST_PARTNER'),
  };
}

function useRoleOptions() {
  const { t } = useTranslation();
  return PARTNER_ROLES.map((value) => ({ value, label: t(`people.partner.roles.${value}`) }));
}

/** Email-specific texts for REQUIRED / INVALID_VALUE / DUPLICATE (others: the generic text). */
function emailMessages(t: TFunction, domain: string | null): Partial<Record<FieldCode, string>> {
  return {
    REQUIRED: t('people.partner.emailErrors.REQUIRED'),
    INVALID_VALUE: domain
      ? t('people.partner.emailErrors.INVALID_VALUE', { domain })
      : t('people.partner.emailErrors.INVALID_VALUE_GENERIC'),
    DUPLICATE: t('people.partner.emailErrors.DUPLICATE'),
  };
}

function emailHint(t: TFunction, domain: string | null): string {
  return domain ? t('people.partner.emailHint', { domain }) : t('people.partner.emailHintGeneric');
}

interface Props {
  person: Person;
  onNotice: (notice: Notice) => void;
}

/**
 * Partner status on the person page (UC-032): "Osakas" switch ("Kirjanpitäjä" for an accountant);
 * on → email + role form (dialog), off → confirmation ("sign-in stops immediately"). An active
 * user's email and role (Osakas / Kirjanpitäjä, api-contract "Accountant role") are edited in
 * place. The signed-in partner's own switch and role are disabled (BR-112). Render inside a
 * `FieldList`.
 */
export function PartnerStatus({ person, onNotice }: Props) {
  const { t } = useTranslation();
  const me = useSignedInPartner();
  const isMe = me.personId === person.id;
  const active = hasSignIn(person);
  const accountant = isAccountantPerson(person);
  const role = roleOf(person);
  const domain = allowedEmailDomain();
  const setPartner = useSetPartner(isMe);
  const roleOptions = useRoleOptions();
  const [dialog, setDialog] = useState<'grant' | 'remove' | null>(null);
  const hintId = useId();

  const hint = active && isMe ? t('people.partner.selfNote') : active ? null : t('people.partner.offHint');

  return (
    <>
      <div className={`inline-field inline-check partner-switch${isMe && active ? ' is-disabled' : ''}`}>
        <div className="inline-control">
          <label className="switch inline-switch">
            <input
              type="checkbox"
              role="switch"
              checked={active}
              disabled={isMe && active}
              aria-describedby={hint ? hintId : undefined}
              // Nothing changes here: on opens the email form, off the confirmation.
              onChange={() => setDialog(active ? 'remove' : 'grant')}
            />
            <span>{accountant ? t('people.partner.accountantLabel') : t('people.partner.label')}</span>
          </label>
        </div>
        {hint && (
          <p id={hintId} className="muted small field-hint">
            {hint}
          </p>
        )}
      </div>

      {active && person.partner && (
        <InlineText
          label={t('people.partner.email')}
          type="email"
          required
          maxLength={EMAIL_MAX}
          field="email"
          hint={emailHint(t, domain)}
          value={person.partner.email}
          validate={(email) => checkPartnerEmail(email, domain)}
          fieldMessages={emailMessages(t, domain)}
          onSave={(email) => setPartner.mutateAsync({ id: person.id, email, role })}
        />
      )}

      {active && person.partner && (
        <InlineSelect<PartnerRole>
          label={t('people.partner.role')}
          field="role"
          value={role}
          options={roleOptions}
          disabled={isMe}
          hint={isMe ? t('people.partner.selfRoleNote') : t('people.partner.roleHint')}
          errorMessages={roleErrorMessages(t)}
          onSave={(next) => setPartner.mutateAsync({ id: person.id, email: person.partner!.email, role: next })}
        />
      )}

      {/* Badge colour of any partner record (active or removed, partner or accountant). The PATCH is
          not allowed for accountants, who can't open this page anyway. */}
      {person.partner && !isAccountant(me) && <PartnerColorField person={person} isMe={isMe} />}

      {dialog === 'grant' && (
        <GrantDialog
          person={person}
          isMe={isMe}
          onClose={() => setDialog(null)}
          onDone={(name, granted) => {
            setDialog(null);
            const key = granted === 'ACCOUNTANT' ? 'people.partner.grantedAccountant' : 'people.partner.granted';
            onNotice({ text: t(key, { name }), warnings: [] });
          }}
        />
      )}
      {dialog === 'remove' && (
        <RemoveDialog
          person={person}
          onClose={() => setDialog(null)}
          onDone={(name) => {
            setDialog(null);
            const key = accountant ? 'people.partner.accountantRemoved' : 'people.partner.removed';
            onNotice({ text: t(key, { name }), warnings: [] });
          }}
        />
      )}
    </>
  );
}

interface DialogProps {
  person: Person;
  onClose: () => void;
  onDone: (name: string) => void;
}

/** Switch on: asks for the Google email and the role, then PUT /api/people/{id}/partner. */
function GrantDialog({
  person,
  isMe,
  onClose,
  onDone,
}: Omit<DialogProps, 'onDone'> & { isMe: boolean; onDone: (name: string, role: PartnerRole) => void }) {
  const { t } = useTranslation();
  const domain = allowedEmailDomain();
  const save = useSetPartner(isMe);
  const roleOptions = useRoleOptions();
  // A removed partner keeps its email and role: offer them again.
  const [email, setEmail] = useState(person.partner?.email ?? '');
  const [role, setRole] = useState<PartnerRole>(roleOf(person));
  const [clientError, setClientError] = useState<FieldCode | null>(null);

  const messages = emailMessages(t, domain);
  const serverCode = isApiError(save.error) ? save.error.fields.email : undefined;
  const code = clientError ?? serverCode ?? null;
  const fieldError = code ? (messages[code] ?? t(`fields.${code}`)) : undefined;
  const saveCode = isApiError(save.error) ? save.error.code : undefined;
  const roleError = saveCode ? roleErrorMessages(t)[saveCode as ErrorCode] : undefined;
  const otherError =
    save.error && !serverCode && !clientError ? (roleError ?? apiErrorMessage(t, save.error)) : null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value = email.trim();
    const invalid = checkPartnerEmail(value, domain);
    setClientError(invalid);
    if (invalid) return;
    save.mutate({ id: person.id, email: value, role }, { onSuccess: (p) => onDone(p.name, role) });
  };

  return (
    <Dialog title={t('people.partner.grantTitle', { name: person.name })} onClose={onClose}>
      <form className="form partner-dialog" onSubmit={submit} noValidate>
        <p className="muted">{t('people.partner.offHint')}</p>
        <Field label={t('people.partner.email')} hint={emailHint(t, domain)} error={fieldError}>
          {(p) => (
            <input
              {...p}
              type="email"
              autoComplete="off"
              maxLength={EMAIL_MAX}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          )}
        </Field>
        <fieldset className="check-group partner-role-choice">
          <legend>{t('people.partner.role')}</legend>
          <div className="partner-role-options">
            {roleOptions.map((o) => (
              <label key={o.value} className="check">
                <input
                  type="radio"
                  name="partner-role"
                  value={o.value}
                  checked={role === o.value}
                  onChange={() => setRole(o.value)}
                />
                {o.label}
              </label>
            ))}
          </div>
          <p className="muted small field-hint">{t('people.partner.roleHint')}</p>
        </fieldset>
        {otherError && (
          <NoticeMessage tone="danger" role="alert">
            {otherError}
          </NoticeMessage>
        )}
        <div className="form-actions">
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="primary" disabled={save.isPending}>
            {save.isPending
              ? t('common.saving')
              : role === 'ACCOUNTANT'
                ? t('people.partner.grantAccountant')
                : t('people.partner.grant')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Switch off: confirmation, then DELETE /api/people/{id}/partner (409 messages shown here). */
function RemoveDialog({ person, onClose, onDone }: DialogProps) {
  const { t } = useTranslation();
  const remove = useRemovePartner();
  const accountant = isAccountantPerson(person);
  const title = accountant ? 'people.partner.accountantRemoveTitle' : 'people.partner.removeTitle';
  return (
    <Dialog title={t(title, { name: person.name })} onClose={onClose}>
      <div className="partner-dialog">
        <NoticeMessage tone="warn">
          <p>
            <strong>{t('people.partner.removeWarning')}</strong>
          </p>
        </NoticeMessage>
        <p className="muted">
          {accountant ? t('people.partner.accountantRemoveDetail') : t('people.partner.removeDetail')}
        </p>
        {remove.error && (
          <NoticeMessage tone="danger" role="alert">
            {apiErrorMessage(t, remove.error)}
          </NoticeMessage>
        )}
        <div className="form-actions">
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button
            variant="danger"
            disabled={remove.isPending}
            onClick={() => remove.mutate(person.id, { onSuccess: (p) => onDone(p.name) })}
          >
            {accountant ? t('people.partner.accountantRemove') : t('people.partner.remove')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
