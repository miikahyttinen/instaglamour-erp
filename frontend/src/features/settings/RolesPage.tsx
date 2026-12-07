import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../api/client';
import type { RoleKey } from '../../api/enums';
import type { MusicianRoleUsage, MusicianRoleWithUsage } from '../../api/types';
import { Button, IconButton } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { Field } from '../../components/fields';
import { InlineSwitch, InlineText } from '../../components/inline';
import { Notice } from '../../components/Notice';
import { SectionLabel } from '../../components/SectionLabel';
import { apiErrorMessage, apiFieldErrors } from '../../i18n/labels';
import {
  useCreateMusicianRole,
  useDeleteMusicianRole,
  useMusicianRoleList,
  useReorderMusicianRoles,
  useUpdateMusicianRole,
} from './queries';

/** Contract limit of `nameFi` / `nameEn`. */
export const ROLE_NAME_MAX = 60;

type Direction = -1 | 1;

const inUse = (usage: MusicianRoleUsage) => usage.costLines + usage.lineups + usage.people > 0;

/**
 * Settings → Roolit (api-contract "Role configuration"): the configured musician roles in order,
 * with up / down buttons, inline FI / EN names, usage counts, the Aktiivinen switch, Poista when
 * unused, and an add form. Inactive roles are muted. Every change refetches the reference data,
 * so role names and the offered roles follow everywhere.
 */
export function RolesPage() {
  const { t } = useTranslation();
  const list = useMusicianRoleList();
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <div className="roles-page">
      <p className="settings-intro">{t('settings.roles.intro')}</p>
      {notice && (
        <Notice tone="ok" role="status">
          <p>{notice}</p>
        </Notice>
      )}
      {list.isPending && (
        <p role="status" className="meta">
          {t('app.loading')}
        </p>
      )}
      {list.isError && (
        <Notice tone="danger" role="alert" className="settings-load-error">
          <p>{apiErrorMessage(t, list.error)}</p>
          <Button size="sm" onClick={() => void list.refetch()}>
            {t('app.retry')}
          </Button>
        </Notice>
      )}
      {list.data &&
        (list.data.length === 0 ? (
          <p className="meta">{t('settings.roles.empty')}</p>
        ) : (
          <RolesTable roles={list.data} onNotice={setNotice} />
        ))}
      <AddRoleForm onAdded={(name) => setNotice(t('settings.roles.added', { role: name }))} />
    </div>
  );
}

function RolesTable({ roles, onNotice }: { roles: MusicianRoleWithUsage[]; onNotice: (text: string) => void }) {
  const { t } = useTranslation();
  const reorder = useReorderMusicianRoles();
  const tableRef = useRef<HTMLTableElement>(null);
  // After a move, keep the keyboard focus on the moved role's button (or the other one when the
  // role reached the top / bottom and the button became disabled).
  const focusAfterMove = useRef<{ key: RoleKey; dir: Direction } | null>(null);
  const [deleting, setDeleting] = useState<MusicianRoleWithUsage | null>(null);

  useLayoutEffect(() => {
    const target = focusAfterMove.current;
    if (!target || reorder.isPending) return;
    focusAfterMove.current = null;
    const row = tableRef.current?.querySelector<HTMLElement>(`tr[data-role-key="${CSS.escape(target.key)}"]`);
    const buttons = row?.querySelectorAll<HTMLButtonElement>('.role-move');
    if (!buttons || buttons.length < 2) return;
    const [up, down] = [buttons[0]!, buttons[1]!];
    const preferred = target.dir === -1 ? up : down;
    (preferred.disabled ? (target.dir === -1 ? down : up) : preferred).focus();
  }, [roles, reorder.isPending]);

  const move = (index: number, dir: Direction) => {
    const keys = roles.map((r) => r.key);
    const other = index + dir;
    if (other < 0 || other >= keys.length || reorder.isPending) return;
    [keys[index], keys[other]] = [keys[other]!, keys[index]!];
    focusAfterMove.current = { key: roles[index]!.key, dir };
    reorder.mutate(keys);
  };

  return (
    <>
      <div className="roles-list">
        <div className="table-wrap">
          <table ref={tableRef} className="data-table roles-table" aria-busy={reorder.isPending || undefined}>
            <caption className="visually-hidden">{t('settings.roles.caption')}</caption>
            <thead>
              <tr>
                <th scope="col" className="role-col-order">
                  <span className="visually-hidden">{t('settings.roles.columns.order')}</span>
                </th>
                <th scope="col">{t('settings.roles.columns.nameFi')}</th>
                <th scope="col">{t('settings.roles.columns.nameEn')}</th>
                <th scope="col">{t('settings.roles.columns.usage')}</th>
                <th scope="col" className="role-col-active">
                  {t('settings.roles.columns.active')}
                </th>
                <th scope="col" className="role-col-actions">
                  <span className="visually-hidden">{t('settings.roles.columns.actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {roles.map((role, index) => (
                <RoleRow
                  key={role.key}
                  role={role}
                  first={index === 0}
                  last={index === roles.length - 1}
                  moving={reorder.isPending}
                  onMove={(dir) => move(index, dir)}
                  onDelete={() => setDeleting(role)}
                />
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {reorder.isError && (
        <p className="field-error" role="alert">
          {t('settings.roles.orderFailed', { error: apiErrorMessage(t, reorder.error) })}
        </p>
      )}
      {deleting && (
        <DeleteRoleDialog
          role={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            onNotice(t('settings.roles.deleted', { role: deleting.nameFi }));
            setDeleting(null);
          }}
        />
      )}
    </>
  );
}

interface RowProps {
  role: MusicianRoleWithUsage;
  first: boolean;
  last: boolean;
  moving: boolean;
  onMove: (dir: Direction) => void;
  onDelete: () => void;
}

function RoleRow({ role, first, last, moving, onMove, onDelete }: RowProps) {
  const { t } = useTranslation();
  const update = useUpdateMusicianRole();
  const name = role.nameFi;
  const save = (body: Parameters<typeof update.mutateAsync>[0]['body']) =>
    update.mutateAsync({ key: role.key, body });
  const usage = [
    t('settings.roles.usageCostLines', { count: role.usage.costLines }),
    t('settings.roles.usageLineups', { count: role.usage.lineups }),
    t('settings.roles.usagePeople', { count: role.usage.people }),
  ].join(' · ');

  return (
    <tr
      className={role.active ? 'role-row' : 'role-row is-inactive'}
      data-role-key={role.key}
      aria-label={name}
    >
      <td className="role-order">
        <div className="role-order-inner">
          <IconButton
            icon={ArrowUp}
            className="role-move"
            label={t('settings.roles.moveUp', { role: name })}
            disabled={first || moving}
            onClick={() => onMove(-1)}
          />
          <IconButton
            icon={ArrowDown}
            className="role-move"
            label={t('settings.roles.moveDown', { role: name })}
            disabled={last || moving}
            onClick={() => onMove(1)}
          />
        </div>
      </td>
      <td className="role-name-fi" data-label={t('settings.roles.columns.nameFi')}>
        <InlineText
          label={t('settings.roles.nameFiOf', { role: name })}
          hideLabel
          required
          maxLength={ROLE_NAME_MAX}
          value={role.nameFi}
          field="nameFi"
          fieldMessages={{ DUPLICATE: t('settings.roles.duplicate') }}
          onSave={(nameFi) => save({ nameFi })}
        />
      </td>
      <td className="role-name-en" data-label={t('settings.roles.columns.nameEn')}>
        <InlineText
          label={t('settings.roles.nameEnOf', { role: name })}
          hideLabel
          maxLength={ROLE_NAME_MAX}
          value={role.nameEn}
          // An empty EN name shows the FI name in English.
          placeholder={role.nameFi}
          field="nameEn"
          onSave={(nameEn) => save({ nameEn })}
        />
      </td>
      <td className="role-usage meta" data-label={t('settings.roles.columns.usage')}>
        {usage}
      </td>
      <td className="role-active" data-label={t('settings.roles.columns.active')}>
        <InlineSwitch
          label={t('settings.roles.activeOf', { role: name })}
          hideLabel
          value={role.active}
          field="active"
          onSave={(active) => save({ active })}
        />
      </td>
      <td className="role-actions">
        {inUse(role.usage) ? (
          <span className="meta role-in-use">{t('settings.roles.inUse')}</span>
        ) : (
          <Button size="sm" variant="danger" icon={Trash2} aria-label={t('settings.roles.deleteOf', { role: name })} onClick={onDelete}>
            {t('settings.roles.delete')}
          </Button>
        )}
      </td>
    </tr>
  );
}

/** Delete with confirmation. The role got used meanwhile → 409 ROLE_IN_USE shown in the dialog. */
function DeleteRoleDialog({
  role,
  onClose,
  onDeleted,
}: {
  role: MusicianRoleWithUsage;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const { t } = useTranslation();
  const remove = useDeleteMusicianRole();
  const blocked = remove.error instanceof ApiError && remove.error.code === 'ROLE_IN_USE';
  return (
    <Dialog title={t('settings.roles.deleteTitle')} onClose={onClose}>
      <p>{t('settings.roles.deleteConfirm', { role: role.nameFi })}</p>
      {remove.isError && (
        <Notice tone="danger" role="alert">
          <p>{apiErrorMessage(t, remove.error)}</p>
        </Notice>
      )}
      <div className="form-actions">
        <Button
          variant="danger"
          icon={Trash2}
          disabled={remove.isPending || blocked}
          onClick={() => remove.mutate(role.key, { onSuccess: onDeleted })}
        >
          {t('settings.roles.delete')}
        </Button>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
      </div>
    </Dialog>
  );
}

type AddErrors = Partial<Record<'nameFi' | 'nameEn', string>>;

/** Add form under the list: FI name required, EN optional. The new role is active and last. */
function AddRoleForm({ onAdded }: { onAdded: (name: string) => void }) {
  const { t } = useTranslation();
  const create = useCreateMusicianRole();
  const [nameFi, setNameFi] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [errors, setErrors] = useState<AddErrors>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const fiRef = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);

  const fieldText = (code: string) => (code === 'DUPLICATE' ? t('settings.roles.duplicate') : t(`fields.${code}`));

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const fi = nameFi.trim();
    const en = nameEn.trim();
    const next: AddErrors = {};
    if (!fi) next.nameFi = fieldText('REQUIRED');
    else if (fi.length > ROLE_NAME_MAX) next.nameFi = fieldText('TOO_LONG');
    if (en.length > ROLE_NAME_MAX) next.nameEn = fieldText('TOO_LONG');
    setErrors(next);
    setGeneralError(null);
    if (Object.keys(next).length > 0) {
      if (next.nameFi) fiRef.current?.focus();
      return;
    }
    if (submitting.current) return;
    submitting.current = true;
    create.mutate(
      { nameFi: fi, nameEn: en || null },
      {
        onSuccess: (role) => {
          setNameFi('');
          setNameEn('');
          onAdded(role.nameFi);
          fiRef.current?.focus();
        },
        onError: (error) => {
          const codes = error instanceof ApiError ? (error.fields ?? {}) : {};
          const fields: AddErrors = {};
          if (codes.nameFi) fields.nameFi = fieldText(codes.nameFi);
          if (codes.nameEn) fields.nameEn = fieldText(codes.nameEn);
          setErrors(fields);
          if (Object.keys(fields).length === 0) {
            const other = Object.values(apiFieldErrors(t, error))[0];
            setGeneralError(other ?? apiErrorMessage(t, error));
          }
        },
        onSettled: () => {
          submitting.current = false;
        },
      },
    );
  };

  return (
    <section className="roles-add" aria-labelledby="roles-add-title">
      <SectionLabel id="roles-add-title">{t('settings.roles.addTitle')}</SectionLabel>
      <form className="form roles-add-form" onSubmit={onSubmit} noValidate>
        <div className="roles-add-fields">
          <Field label={t('settings.roles.newNameFi')} error={errors.nameFi}>
            {(p) => (
              <input
                {...p}
                ref={fiRef}
                type="text"
                autoComplete="off"
                value={nameFi}
                onChange={(e) => {
                  setNameFi(e.target.value);
                  setErrors((prev) => ({ ...prev, nameFi: undefined }));
                }}
              />
            )}
          </Field>
          <Field label={t('settings.roles.newNameEn')} error={errors.nameEn}>
            {(p) => (
              <input
                {...p}
                type="text"
                autoComplete="off"
                value={nameEn}
                onChange={(e) => {
                  setNameEn(e.target.value);
                  setErrors((prev) => ({ ...prev, nameEn: undefined }));
                }}
              />
            )}
          </Field>
        </div>
        {generalError && (
          <p className="field-error" role="alert">
            {generalError}
          </p>
        )}
        <div className="form-actions">
          <Button type="submit" variant="primary" icon={Plus} disabled={create.isPending}>
            {t('settings.roles.add')}
          </Button>
        </div>
      </form>
    </section>
  );
}
