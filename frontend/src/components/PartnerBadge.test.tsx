// Partner badges (api-contract "Partner colour badges", TASK-205). Synthetic data only (BR-090).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { PARTNER_COLORS } from '../api/enums';
import type { Partner, ReferenceData } from '../api/types';
import { partnerToken, partnerTokensToText, splitPartnerTokens } from '../lib/partnerTokens';
import { createQueryClient } from '../queryClient';
import { referenceKey } from '../reference/useReference';
import { PartnerBadge, PartnerRef, PersonName, TextWithPartners } from './PartnerBadge';
import {
  firstName,
  fixedPartnerColor,
  partnerBadgeClass,
  partnerColorOf,
  partnerSelectClass,
  partnerShortName,
} from './partnerBadgeClass';
import { InlinePartnerSelect } from './PartnerSelect';
import { PARTNER_NAME_COLORS } from './partnerColors';

const partner = (id: string, name: string, color: Partner['color']): Partner => ({
  id,
  personId: `${id}-person`,
  name,
  email: `${id}@example.com`,
  language: 'fi',
  selectedYear: 2030,
  active: true,
  role: 'PARTNER',
  color,
});
const PARTNERS = [partner('pa', 'Partner A', 'TEAL'), partner('pb', 'Partner B', null)];

function withReference(children: ReactNode) {
  const client = createQueryClient();
  client.setQueryData(referenceKey, { partners: PARTNERS } as unknown as ReferenceData);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe('PartnerBadge', () => {
  it('each colour gets its own modifier; null / missing = neutral grey (no modifier)', () => {
    for (const color of PARTNER_COLORS) {
      expect(partnerBadgeClass(color)).toBe(`partner-badge partner-badge-${color.toLowerCase()}`);
    }
    expect(partnerBadgeClass(null)).toBe('partner-badge');
    expect(partnerBadgeClass(undefined)).toBe('partner-badge');
    expect(partnerSelectClass('PINK', 'task-owner')).toBe('partner-select partner-badge-pink task-owner');
    expect(partnerSelectClass(null)).toBe('partner-select');
  });

  it('renders the name with the colour class and data attribute', () => {
    render(
      <>
        <PartnerBadge name="Partner A" short="Partner A" color="RED" />
        <PartnerBadge name="Partner B" short="Partner B" color={null} />
      </>,
    );
    expect(screen.getByText('Partner A')).toHaveClass('partner-badge', 'partner-badge-red');
    expect(screen.getByText('Partner A')).toHaveAttribute('data-partner-color', 'RED');
    expect(screen.getByText('Partner B')).toHaveAttribute('class', 'partner-badge');
    expect(screen.getByText('Partner B')).toHaveAttribute('data-partner-color', 'NONE');
  });

  it('compact (default): the first name shown, the full name as title and accessible text', () => {
    const { container } = render(<PartnerBadge name=" Alpha Example " color="BLUE" />);
    const badge = container.querySelector<HTMLElement>('.partner-badge')!;
    expect(badge).toHaveAttribute('title', 'Alpha Example');
    expect(badge).not.toHaveClass('partner-badge-full');
    // Visible text = first name (hidden from screen readers); the full name for screen readers.
    const shown = badge.querySelector('[aria-hidden="true"]')!;
    expect(shown.textContent).toBe('Alpha');
    expect(screen.getByText('Alpha Example')).toHaveClass('visually-hidden');
    expect(screen.getByText('Alpha Example').parentElement).toBe(badge);
  });

  it('compact with a one-word name: just the name, no duplicate hidden text', () => {
    const { container } = render(<PartnerBadge name="Alpha" color="BLUE" />);
    const badge = container.querySelector('.partner-badge')!;
    expect(badge.innerHTML).toBe('Alpha');
    expect(badge).toHaveAttribute('title', 'Alpha');
  });

  it('full (people list / person page): the full name or the given content, auto width, no title', () => {
    render(
      <>
        <PartnerBadge name="Alpha Example" color="RED" full />
        <PartnerBadge name="Beta Example" color="RED" full>
          <a href="/people/b">Beta Example</a>
        </PartnerBadge>
      </>,
    );
    expect(screen.getByText('Alpha Example')).toHaveClass('partner-badge', 'partner-badge-full');
    expect(screen.getByText('Alpha Example')).not.toHaveAttribute('title');
    expect(screen.getByRole('link', { name: 'Beta Example' }).parentElement).toHaveClass('partner-badge-full');
  });

  it('partnerShortName: first word; the full name when another partner shares the first name', () => {
    const others = [{ name: 'Alpha Example' }, { name: 'Beta One' }, { name: 'beta Two' }];
    expect(firstName('  Alpha   Example ')).toBe('Alpha');
    expect(firstName('')).toBe('');
    expect(partnerShortName('Alpha Example')).toBe('Alpha');
    expect(partnerShortName('Alpha Example', others)).toBe('Alpha');
    expect(partnerShortName('Beta One', others)).toBe('Beta One');
    expect(partnerShortName('beta Two', others)).toBe('beta Two');
    expect(partnerShortName('Gamma', others)).toBe('Gamma');
    expect(partnerShortName('  ', others)).toBe('');
    // The synthetic test partners all start with "Partner": they keep their full names.
    expect(partnerShortName('Partner A', PARTNERS)).toBe('Partner A');
  });

  it('PartnerRef: first name when unique in the reference list, full name when shared', () => {
    const client = createQueryClient();
    client.setQueryData(referenceKey, {
      partners: [partner('x1', 'Alpha Example', 'RED'), partner('x2', 'Beta One', null), partner('x3', 'Beta Two', 'PINK')],
    } as unknown as ReferenceData);
    const { container } = render(
      <QueryClientProvider client={client}>
        <PartnerRef id="x1" />
        <PartnerRef id="x2" />
        <PartnerRef id="x3" />
      </QueryClientProvider>,
    );
    const badges = [...container.querySelectorAll<HTMLElement>('.partner-badge')];
    expect(badges.map((b) => b.title)).toEqual(['Alpha Example', 'Beta One', 'Beta Two']);
    expect(badges.map((b) => b.querySelector('[aria-hidden="true"]')?.textContent ?? b.textContent)).toEqual([
      'Alpha',
      'Beta One',
      'Beta Two',
    ]);
  });

  it('PartnerRef resolves the id from the reference data; unknown / empty id → plain fallback', () => {
    render(
      withReference(
        <>
          <p data-testid="known">
            <PartnerRef id="pa" />
          </p>
          <p data-testid="grey">
            <PartnerRef id="pb" />
          </p>
          <p data-testid="unknown">
            <PartnerRef id="nope" />
          </p>
          <p data-testid="empty">
            <PartnerRef id={null} fallback="none" />
          </p>
        </>,
      ),
    );
    expect(screen.getByText('Partner A')).toHaveClass('partner-badge-teal');
    expect(screen.getByText('Partner B')).toHaveAttribute('data-partner-color', 'NONE');
    expect(screen.getByTestId('unknown').innerHTML).toBe('–');
    expect(screen.getByTestId('empty').innerHTML).toBe('none');
  });

  it('PersonName: a badge only for people with a partner record; compact unless full', () => {
    const partnerC = { id: 'pc', email: 'c@example.com', active: false, role: 'PARTNER', color: 'GREEN' } as const;
    const { container } = render(
      withReference(
        <>
          <PersonName person={{ name: 'Person 1', partner: null }} />
          <PersonName person={{ name: 'Gamma Example', partner: partnerC }} />
          <PersonName person={{ name: 'Delta Example', partner: partnerC }} full>
            <a href="/people/d">Delta Example</a>
          </PersonName>
        </>,
      ),
    );
    expect(screen.getByText('Person 1')).not.toHaveClass('partner-badge');
    const compact = screen.getByTitle('Gamma Example');
    expect(compact).toHaveClass('partner-badge', 'partner-badge-green');
    expect(compact).not.toHaveClass('partner-badge-full');
    expect(within(compact).getByText('Gamma')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('link', { name: 'Delta Example' }).parentElement).toHaveClass('partner-badge-full');
    expect(container.querySelectorAll('.partner-badge')).toHaveLength(2);
  });

  it('InlinePartnerSelect: compact badge select, first names as options, full name as tooltip', () => {
    const partners = [
      partner('x1', 'Alpha Example', 'RED'),
      partner('x2', 'Beta One', null),
      partner('x3', 'Beta Two', 'PINK'),
      { ...partner('x4', 'Gone Example', 'BLUE'), active: false },
    ];
    const { container } = render(
      <InlinePartnerSelect label="Seller" value="x1" partners={partners} onSave={() => Promise.resolve()} />,
    );
    const select = screen.getByRole('combobox', { name: 'Seller' });
    expect(select).toHaveDisplayValue('Alpha');
    expect(select).toHaveAttribute('title', 'Alpha Example');
    // Shared first names keep the full name; removed partners are not offered.
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Alpha', 'Beta One', 'Beta Two']);
    expect(container.querySelector('.inline-field')).toHaveClass('partner-select', 'partner-badge-red');
  });

  it('TextWithPartners draws each token of a translated line as a badge', () => {
    const text = `Myyjä: ${partnerToken('pa')} → ${partnerToken('pb')}`;
    const { container } = render(withReference(<p>{<TextWithPartners text={text} />}</p>));
    expect(container.textContent).toBe('Myyjä: Partner A → Partner B');
    expect([...container.querySelectorAll('.partner-badge')].map((b) => b.textContent)).toEqual(['Partner A', 'Partner B']);
    expect(partnerTokensToText(`${partnerToken('zz')} x`, PARTNERS)).toBe('– x');
    expect(splitPartnerTokens('plain')).toEqual(['plain']);
    expect(splitPartnerTokens(`${partnerToken('pa')}!`)).toEqual([{ partnerId: 'pa' }, '!']);
  });
});

describe('colours fixed in code (owner decision 2026-12-07)', () => {
  // Synthetic injected map: the committed map's real names never appear in tests (BR-090).
  const MAP = { partner: 'RED', person: 'TEAL' } as const;

  it('first word of the name, case-insensitive; map → stored colour → grey', () => {
    expect(fixedPartnerColor('Partner A', MAP)).toBe('RED');
    expect(fixedPartnerColor('  PARTNER   b ', MAP)).toBe('RED');
    expect(fixedPartnerColor('Venue Partner', MAP)).toBeNull();
    expect(fixedPartnerColor('', MAP)).toBeNull();
    expect(fixedPartnerColor('toString', MAP)).toBeNull();
    expect(partnerColorOf({ name: 'Partner A', color: 'BLUE' }, MAP)).toBe('RED');
    expect(partnerColorOf({ name: 'Other A', color: 'BLUE' }, MAP)).toBe('BLUE');
    expect(partnerColorOf({ name: 'Other A', color: null }, MAP)).toBeNull();
    expect(partnerColorOf({ name: 'Other A' }, MAP)).toBeNull();
    expect(partnerColorOf(undefined, MAP)).toBeNull();
  });

  it('the committed map: lower-case single first names → valid colours; synthetic names do not match', () => {
    for (const [name, color] of Object.entries(PARTNER_NAME_COLORS)) {
      expect(name).toMatch(/^\p{Ll}+$/u);
      expect(PARTNER_COLORS).toContain(color);
    }
    for (const name of ['Partner A', 'Partner B', 'Partner C', 'Accountant A', 'Person 1']) {
      expect(fixedPartnerColor(name)).toBeNull();
    }
  });
});

describe('partner badge tokens and CSS', () => {
  const tokens = readFileSync(resolve(process.cwd(), 'src/styles/tokens.css'), 'utf8');
  const styles = readFileSync(resolve(process.cwd(), 'src/styles.css'), 'utf8');
  const block = (selector: string) => {
    const start = tokens.indexOf(selector);
    return tokens.slice(start, tokens.indexOf('\n}', start));
  };

  it('every colour + none has bg / fg / border tokens in both themes (defined once, in tokens.css)', () => {
    for (const theme of [block(":root[data-theme='dark']"), block(":root[data-theme='light']")]) {
      for (const name of [...PARTNER_COLORS.map((c) => c.toLowerCase()), 'none']) {
        for (const part of ['bg', 'fg', 'border']) {
          expect(theme).toMatch(new RegExp(`--partner-${name}-${part}:\\s*#[0-9a-f]{6};`));
        }
      }
    }
    // No colour values for badges outside the tokens file.
    const badgeCss = styles.slice(styles.indexOf('/* Partner badge'), styles.indexOf('.notice {'));
    expect(badgeCss).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });

  it('badge: 6 px radius (status tags keep 2 px), body font in normal case, tag height', () => {
    expect(tokens).toMatch(/--radius-badge:\s*6px;/);
    expect(tokens).toMatch(/--radius:\s*2px;/);
    const rule = styles.match(/\n\.partner-badge \{([^}]*)\}/)![1]!;
    expect(rule).toMatch(/border-radius:\s*var\(--radius-badge\)/);
    expect(rule).toMatch(/font-family:\s*var\(--font-sans\)/);
    expect(rule).toMatch(/text-transform:\s*none/);
    // 16 px line + 2 × 2 px padding + 2 × 1 px border = 22 px, like a status tag.
    expect(rule).toMatch(/line-height:\s*16px/);
    expect(rule).toMatch(/padding:\s*2px var\(--partner-badge-pad-x\)/);
  });

  it('compact badge: one fixed size from the tokens, centred, long names cut with an ellipsis', () => {
    expect(tokens).toMatch(/--partner-badge-h:\s*22px;/);
    expect(tokens).toMatch(/--partner-badge-width:\s*[\d.]+rem;/);
    const rule = styles.match(/\n\.partner-badge \{([^}]*)\}/)![1]!;
    expect(rule).toMatch(/\bwidth:\s*var\(--partner-badge-width\)/);
    expect(rule).toMatch(/max-width:\s*100%/);
    expect(rule).toMatch(/\bheight:\s*var\(--partner-badge-h\)/);
    expect(rule).toMatch(/box-sizing:\s*border-box/);
    expect(rule).toMatch(/text-align:\s*center/);
    expect(rule).toMatch(/white-space:\s*nowrap/);
    expect(rule).toMatch(/overflow:\s*hidden/);
    expect(rule).toMatch(/text-overflow:\s*ellipsis/);
    // The people list / person page variant sizes to the full name.
    const full = styles.match(/\n\.partner-badge-full \{([^}]*)\}/)![1]!;
    expect(full).toMatch(/\bwidth:\s*auto/);
    expect(full).toMatch(/white-space:\s*normal/);
  });

  it('partner select: badge height and font, fixed width = badge width + chevron, focus ring kept', () => {
    expect(tokens).toMatch(/--partner-select-chevron:\s*\d+px;/);
    const start = styles.indexOf('.partner-select select.inline-input,');
    const rule = styles.slice(start, styles.indexOf('}', start));
    expect(rule).toMatch(/\bwidth:\s*calc\(var\(--partner-badge-width\) \+ var\(--partner-select-chevron\)\)/);
    expect(rule).toMatch(/\bheight:\s*var\(--partner-badge-h\)/);
    expect(rule).toMatch(/min-height:\s*0/);
    expect(rule).toMatch(/font-size:\s*var\(--partner-badge-fs\)/);
    expect(rule).toMatch(/text-overflow:\s*ellipsis/);
    expect(rule).not.toMatch(/field-sizing/);
    // Focus: accent border (the inline focus rule adds the accent ring; nothing removes it).
    const focus = styles.match(/\.partner-select select\.inline-input:focus \{([^}]*)\}/)![1]!;
    expect(focus).toMatch(/border-color:\s*var\(--accent\)/);
    expect(styles).not.toMatch(/\.partner-select[^{]*\{[^}]*box-shadow:\s*none/);
  });

  it('text contrast of each badge is at least WCAG AA (4.5:1) in both themes', () => {
    const lum = (hex: string) => {
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i + 1, i + 3), 16) / 255);
      const f = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!);
    };
    const ratio = (a: string, b: string) => {
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
      return (hi! + 0.05) / (lo! + 0.05);
    };
    for (const theme of [block(":root[data-theme='dark']"), block(":root[data-theme='light']")]) {
      for (const name of [...PARTNER_COLORS.map((c) => c.toLowerCase()), 'none']) {
        const value = (part: string) => theme.match(new RegExp(`--partner-${name}-${part}:\\s*(#[0-9a-f]{6})`))![1]!;
        expect(ratio(value('fg'), value('bg'))).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
