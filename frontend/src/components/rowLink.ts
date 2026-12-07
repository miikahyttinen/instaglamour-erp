import { useCallback } from 'react';
import type { MouseEvent } from 'react';
import { useHref, useNavigate } from 'react-router-dom';

/**
 * Anything inside a row that keeps its own click behaviour (links, buttons, form controls, their
 * labels, inline field frames incl. their error text, focusable widgets). Add
 * `data-row-click="ignore"` to opt any other element out.
 */
const OWN_CLICK =
  'a, button, input, select, textarea, label, summary, details, [contenteditable=""], [contenteditable="true"], ' +
  '[role="button"], [role="link"], [role="checkbox"], [role="menuitem"], [role="option"], [role="switch"], ' +
  '[tabindex]:not([tabindex="-1"]), .inline-field, [data-row-click="ignore"]';

/** Class for rows that open their item on click (pointer cursor; see styles.css). */
export const ROW_LINK_CLASS = 'is-row-link';

export interface RowLinkProps {
  className: string;
  onClick: (e: MouseEvent<HTMLElement>) => void;
  onAuxClick: (e: MouseEvent<HTMLElement>) => void;
  onMouseDown: (e: MouseEvent<HTMLElement>) => void;
}

/** True when the click is meant for the row itself (not a control in it, not a portal, no text selection). */
function isRowClick(e: MouseEvent<HTMLElement>): boolean {
  if (e.defaultPrevented) return false;
  const row = e.currentTarget;
  const target = e.target;
  // React events bubble through portals (dialogs, popovers): only clicks on the row's own DOM count.
  if (!(target instanceof Element) || !row.contains(target)) return false;
  const own = target.closest(OWN_CLICK);
  if (own && row.contains(own)) return false;
  // Drag-selecting text in the row ends with a click: keep the selection, don't navigate.
  const selection = window.getSelection();
  if (selection && !selection.isCollapsed && selection.toString().trim() !== '') {
    const { anchorNode, focusNode } = selection;
    if ((anchorNode && row.contains(anchorNode)) || (focusNode && row.contains(focusNode))) return false;
  }
  return true;
}

/**
 * Whole-row click (contract "Whole-row click in list tables", TASK-207): returns the props that make
 * a row (`<tr>`, `<li>`) open `href` when clicked anywhere that is not a link or control. Ctrl/Cmd/
 * Shift-click and middle-click open it in a new tab; no navigation while text in the row is
 * selected. The row gets no tab stop: the item's own link stays the keyboard way in.
 */
export function useRowLink(): (href: string | undefined) => RowLinkProps | undefined {
  const navigate = useNavigate();
  // Router base ("/" without a basename): new tabs need the full path, like a link's href.
  const base = useHref('/');
  return useCallback(
    (href: string | undefined) => {
      if (!href) return undefined;
      const openInNewTab = () => {
        window.open(`${base.replace(/\/$/, '')}${href}`, '_blank', 'noopener');
      };
      return {
        className: ROW_LINK_CLASS,
        onClick: (e) => {
          if (e.button !== 0 || !isRowClick(e)) return;
          if (e.ctrlKey || e.metaKey || e.shiftKey) openInNewTab();
          else navigate(href);
        },
        onAuxClick: (e) => {
          if (e.button !== 1 || !isRowClick(e)) return;
          openInNewTab();
        },
        // Middle button: no autoscroll cursor on the row (it would swallow the auxclick).
        onMouseDown: (e) => {
          if (e.button === 1 && isRowClick(e)) e.preventDefault();
        },
      };
    },
    [base, navigate],
  );
}
