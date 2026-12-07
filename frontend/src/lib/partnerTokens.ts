// Partner badges inside translated lines (api-contract "Partner colour badges"): text built with
// i18n templates (history change lines, "who / when" meta lines) puts a token for each partner
// value; the UI splits the text and draws each token as a PartnerBadge. The templates stay the
// single source of the wording and order. Tokens never reach the user as text.
import type { Id, Partner } from '../api/types';

const MARK = '\uE000'; // private-use character: never in real text
const TOKEN_RE = /\uE000([^\uE000]*)\uE000/g;

/** Placeholder for a partner (by id) inside a text; see `splitPartnerTokens`. */
export function partnerToken(id: Id): string {
  return `${MARK}${id}${MARK}`;
}

export type TextPart = string | { partnerId: Id };

/** Text split into plain parts and partner tokens (empty plain parts dropped). */
export function splitPartnerTokens(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const match of text.matchAll(TOKEN_RE)) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    parts.push({ partnerId: match[1]! });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/** Plain text with each token replaced by the partner's name ('–' when unknown). */
export function partnerTokensToText(text: string, partners: readonly Partner[] | undefined): string {
  return text.replace(TOKEN_RE, (_, id: string) => partners?.find((p) => p.id === id)?.name ?? '–');
}
