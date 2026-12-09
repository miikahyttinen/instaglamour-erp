import { useCallback, useEffect, useRef, useState } from 'react';
import type { HTMLAttributes, KeyboardEvent, MouseEvent, TouchEvent } from 'react';
import type { IsoDate } from '../../api/types';
import { HotDayMenu } from './HotDayMenu';
import { CLICK_AFTER_PRESS_MS, LONG_PRESS_MS, LONG_PRESS_SLOP } from './hotDayMenuLogic';
import type { HotDayMarkAction } from './queries';

// Gestures that open the hot-day menu on Keikat rows (contract "Manual hot-day marks", 2026-12-09).

interface MenuState {
  date: IsoDate;
  x: number;
  y: number;
  /** Gets the focus back when the menu closes with Esc, Tab or a choice. */
  opener: HTMLElement | null;
}

/** Row props that open the menu: right-click, long-press, Context-Menu key / Shift+F10. */
export type HotDayRowProps = Pick<
  HTMLAttributes<HTMLElement>,
  | 'onContextMenu'
  | 'onTouchStart'
  | 'onTouchMove'
  | 'onTouchEnd'
  | 'onTouchCancel'
  | 'onPointerDown'
  | 'onClickCapture'
  | 'onKeyDown'
>;

/** The row's own link (focus returns there), else the row. */
function openerOf(row: HTMLElement, target: EventTarget | null): HTMLElement {
  if (target instanceof HTMLElement && target.closest('a') && row.contains(target)) return target.closest('a')!;
  return row.querySelector<HTMLElement>('a') ?? row;
}

/**
 * Gesture handling for the Keikat rows. `rowProps(date)` goes on a gig row; `menu(…)` renders the
 * open menu (or nothing). A long-press opens the menu and cancels the row's click (no navigation),
 * also the click on the row's link.
 */
export function useHotDayRowMenu() {
  const [open, setOpen] = useState<MenuState | null>(null);
  const press = useRef<{ timer: ReturnType<typeof setTimeout> | null; x: number; y: number; fired: boolean }>({
    timer: null,
    x: 0,
    y: 0,
    fired: false,
  });
  /** When a long-press opened the menu: a click right after it (the touch's own) must not open the gig. */
  const suppressClickAt = useRef(0);
  /** The open menu's opener (focus returns there on Esc / Tab / a choice). */
  const openerRef = useRef<HTMLElement | null>(null);
  const openAt = useCallback((state: MenuState) => {
    openerRef.current = state.opener;
    setOpen(state);
  }, []);

  const cancelPress = () => {
    if (press.current.timer) clearTimeout(press.current.timer);
    press.current.timer = null;
  };
  useEffect(() => cancelPress, []);

  const close = useCallback((returnFocus: boolean) => {
    const opener = openerRef.current;
    if (returnFocus && opener?.isConnected) opener.focus({ preventScroll: true });
    setOpen(null);
  }, []);

  const rowProps = useCallback(
    (date: IsoDate): HotDayRowProps => ({
      onContextMenu: (e: MouseEvent<HTMLElement>) => {
        const row = e.currentTarget;
        if (!(e.target instanceof Node) || !row.contains(e.target)) return;
        e.preventDefault();
        // Android fires `contextmenu` on its own long-press: same as ours.
        if (press.current.timer) {
          cancelPress();
          press.current.fired = true;
        }
        const opener = openerOf(row, e.target);
        // Keyboard-initiated (no pointer position): under the focused link.
        if (e.clientX === 0 && e.clientY === 0) {
          const rect = opener.getBoundingClientRect();
          openAt({ date, x: rect.left, y: rect.bottom, opener });
        } else {
          openAt({ date, x: e.clientX, y: e.clientY, opener });
        }
      },
      onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
        if (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return;
        const target = e.target;
        if (!(target instanceof HTMLElement) || !target.closest('a') || !e.currentTarget.contains(target)) return;
        e.preventDefault();
        const opener = target.closest('a')!;
        const rect = opener.getBoundingClientRect();
        openAt({ date, x: rect.left, y: rect.bottom, opener });
      },
      onTouchStart: (e: TouchEvent<HTMLElement>) => {
        cancelPress();
        press.current.fired = false;
        if (e.touches.length !== 1) return;
        const touch = e.touches[0]!;
        const row = e.currentTarget;
        const target = e.target;
        press.current.x = touch.clientX;
        press.current.y = touch.clientY;
        press.current.timer = setTimeout(() => {
          press.current.timer = null;
          press.current.fired = true;
          suppressClickAt.current = Date.now();
          openAt({ date, x: press.current.x, y: press.current.y, opener: openerOf(row, target) });
        }, LONG_PRESS_MS);
      },
      onTouchMove: (e: TouchEvent<HTMLElement>) => {
        const touch = e.touches[0];
        if (!touch || !press.current.timer) return;
        if (Math.hypot(touch.clientX - press.current.x, touch.clientY - press.current.y) > LONG_PRESS_SLOP) cancelPress();
      },
      onTouchEnd: (e: TouchEvent<HTMLElement>) => {
        cancelPress();
        if (press.current.fired) {
          // No emulated mouse events / click after a long-press.
          if (e.cancelable) e.preventDefault();
          suppressClickAt.current = Date.now();
          press.current.fired = false;
        }
      },
      onTouchCancel: () => {
        cancelPress();
        press.current.fired = false;
      },
      // A new press on the row: its click is its own again (only the long-press's click is cancelled).
      onPointerDown: () => {
        suppressClickAt.current = 0;
      },
      onClickCapture: (e: MouseEvent<HTMLElement>) => {
        // Every click right after the long-press (the touch's own; the row's and its link's).
        if (Date.now() - suppressClickAt.current > CLICK_AFTER_PRESS_MS) return;
        e.preventDefault();
        e.stopPropagation();
      },
    }),
    [openAt],
  );

  /** The open menu (or null): `hot` / `marked` decide its items; `onSelect` gets the date and the choice. */
  const menu = (props: {
    hot: (date: IsoDate) => boolean;
    marked: (date: IsoDate) => boolean;
    onSelect: (date: IsoDate, action: HotDayMarkAction) => void;
  }) =>
    open && (
      <HotDayMenu
        key={`${open.date} ${open.x} ${open.y}`}
        date={open.date}
        x={open.x}
        y={open.y}
        hot={props.hot(open.date)}
        marked={props.marked(open.date)}
        onSelect={(action) => props.onSelect(open.date, action)}
        anchor={open.opener}
        onClose={close}
      />
    );

  return { rowProps, menu, isOpen: open !== null };
}
