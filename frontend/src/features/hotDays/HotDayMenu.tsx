import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import type { IsoDate } from '../../api/types';
import { formatDate } from '../../lib/format';
import { useLang } from '../../i18n/useLang';
import { hotDayMenuItems, placeMenu } from './hotDayMenuLogic';
import type { HotDayMarkAction } from './queries';
import './hotDays.css';

// Right-click / long-press menu on Keikat rows (contract "Manual hot-day marks", 2026-12-09):
// mark the gig's start date hot / not hot, or back to automatic. Opened by useHotDayRowMenu.

const ITEM_KEYS = {
  hot: 'hotDays.menu.markHot',
  notHot: 'hotDays.menu.markNotHot',
  reset: 'hotDays.menu.reset',
} as const satisfies Record<HotDayMarkAction, string>;

export interface HotDayMenuProps {
  date: IsoDate;
  x: number;
  y: number;
  /** The date is a hot day now (effective rule). */
  hot: boolean;
  /** The date has a manual mark. */
  marked: boolean;
  onSelect: (action: HotDayMarkAction) => void;
  /** `returnFocus`: Esc / Tab / a choice (focus back on the opener); not for an outside click or scroll. */
  onClose: (returnFocus: boolean) => void;
}

/**
 * The small context menu (ARIA `menu` / `menuitem`, fixed position at the pointer, kept on screen).
 * Focus moves to the first item; ↑ / ↓ / Home / End move between items; Enter / Space / click
 * choose; Esc, Tab, a click outside, scrolling or resizing close it.
 */
export function HotDayMenu({ date, x, y, hot, marked, onSelect, onClose }: HotDayMenuProps) {
  const { t } = useTranslation();
  const lang = useLang();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const items = hotDayMenuItems(hot, marked);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setPos(
      placeMenu(
        { x, y },
        { width: rect.width, height: rect.height },
        {
          width: document.documentElement.clientWidth || window.innerWidth,
          height: document.documentElement.clientHeight || window.innerHeight,
        },
      ),
    );
  }, [x, y, items.length]);

  // Focus the first item when the menu opens (or moves to another date).
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
  }, [date, x, y]);

  useEffect(() => {
    const inside = (e: Event) => e.target instanceof Node && Boolean(ref.current?.contains(e.target));
    const onDown = (e: Event) => {
      if (!inside(e)) onClose(false);
    };
    const onScroll = (e: Event) => {
      if (!inside(e)) onClose(false);
    };
    const onResize = () => onClose(false);
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('touchstart', onDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('touchstart', onDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [onClose]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const all = [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const i = all.indexOf(document.activeElement as HTMLElement);
    const focusAt = (n: number) => all[(n + all.length) % all.length]?.focus();
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      onClose(true);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      focusAt(i + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      focusAt(i - 1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      focusAt(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      focusAt(all.length - 1);
    }
  };

  return createPortal(
    <div
      ref={ref}
      className="hot-day-menu"
      style={pos ?? { left: x, top: y, visibility: 'hidden' }}
      onKeyDown={onKeyDown}
      // The browser's own menu stays closed on the menu, too (e.g. the Menu key's keyup).
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <div className="hot-day-menu-title" aria-hidden="true">
        {formatDate(date, lang)}
      </div>
      <div role="menu" aria-label={t('hotDays.menu.label', { date: formatDate(date, lang) })}>
        {items.map((action) => (
          <button
            key={action}
            type="button"
            role="menuitem"
            tabIndex={-1}
            className="hot-day-menu-item"
            onClick={() => {
              onSelect(action);
              onClose(true);
            }}
          >
            {t(ITEM_KEYS[action])}
          </button>
        ))}
      </div>
    </div>,
    document.body,
  );
}

