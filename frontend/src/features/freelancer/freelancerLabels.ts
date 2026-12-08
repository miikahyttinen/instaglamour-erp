import type { TFunction } from 'i18next';
import type { CostType, Language } from '../../api/enums';
import type { PurchaseOrderStatus } from '../../api/types';
import { formatDate } from '../../lib/format';
import { publicTypeName } from '../../reference/roleNames';

/**
 * Role text of a fee: the role name from the line (`typeNameFi/En`, the public page has no
 * reference data) or the fixed type's label; "Other" types show their description instead.
 */
export function feeRoleLabel(
  t: TFunction,
  line: { type: CostType; typeNameFi?: string | null; typeNameEn?: string | null; description: string | null },
  lang: Language,
): string {
  const description = line.description?.trim();
  if ((line.type === 'OTHER' || line.type === 'OTHER_ROLE') && description) return description;
  return publicTypeName(t, line, lang);
}

/** Local clock time: FI `14.32`, EN `14:32`. */
function formatTime(value: string, lang: Language): string {
  const date = new Date(value);
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}${lang === 'fi' ? '.' : ':'}${mm}`;
}

/** "Avoin" / "Maksettu 16.10.2026 klo 14.32" (EN "Paid 16 Oct 2026 14:32") / "Peruttu". */
export function purchaseOrderStatusLabel(
  t: TFunction,
  po: { status: PurchaseOrderStatus; paidAt: string | null },
  lang: Language,
): string {
  if (po.status === 'PAID' && po.paidAt) {
    return t('freelancer.orderStatus.PAID', { date: formatDate(po.paidAt, lang), time: formatTime(po.paidAt, lang) });
  }
  if (po.status === 'PAID') return t('freelancer.state.PAID');
  return t(`freelancer.orderStatus.${po.status}`);
}
