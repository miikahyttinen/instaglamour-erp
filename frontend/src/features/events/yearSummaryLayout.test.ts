import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// TASK-213: jsdom has no layout, so the Keikat year summary's desktop columns are guarded on the
// stylesheet; e2e (29-producer-counts) checks the real positions.
const css = readFileSync(resolve(process.cwd(), 'src/features/events/eventList.css'), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

/** The body of the first `<at-rule> { … }` block (balanced braces). */
function block(atRule: string): string {
  const start = css.indexOf(atRule);
  expect(start, atRule).toBeGreaterThanOrEqual(0);
  let depth = 0;
  const open = css.indexOf('{', start);
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    if (css[i] === '}' && --depth === 0) return css.slice(open + 1, i);
  }
  throw new Error('unbalanced block');
}

describe('Keikat year summary layout (TASK-213, TASK-214)', () => {
  it('the summary is a size container, so the switch follows the content width (sidebar state counts)', () => {
    expect(css).toMatch(/\.event-list-page \.event-year-summary \{\s*container: event-year-summary \/ inline-size;/);
  });

  it('from 1080 px: tiles (3 × 2) left, producer table right in 40 % of the width, both top-aligned', () => {
    const desktop = block('@container event-year-summary (min-width: 1080px)');
    expect(desktop).toMatch(
      /\.event-year-summary-body \{[^}]*display: grid;[^}]*grid-template-columns: minmax\(0, 1fr\) minmax\(0, 40%\);[^}]*align-items: start;/,
    );
    expect(desktop).toMatch(/\.event-year-summary-body \.event-stat-grid > \* \{\s*grid-column: span 4;/);
    expect(desktop).toMatch(/\.event-year-summary-body \.event-producer-counts \{\s*margin-top: 0;/);
  });

  it('from 1080 px (TASK-214): the five number columns share the spare width evenly, names stay on one line', () => {
    const desktop = block('@container event-year-summary (min-width: 1080px)');
    expect(desktop).toMatch(/\.event-year-summary-body \.event-producer-counts \.num \{\s*width: 15%;/);
    expect(desktop).toMatch(
      /\.event-year-summary-body \.event-producer-counts th:not\(\.num\) \{\s*width: 1%;\s*white-space: nowrap;/,
    );
  });

  it('no other rule turns the summary body into columns (below 1080 px it stays one block)', () => {
    const outside = css.replace(block('@container event-year-summary (min-width: 1080px)'), '');
    expect(outside).not.toMatch(/\.event-year-summary-body \{/);
  });
});
