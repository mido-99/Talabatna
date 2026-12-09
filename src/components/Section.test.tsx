import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { strings } from '../../shared/strings';
import { arabicCount } from '../quantity';
import { Section } from './Section';

const title = strings.sortCategory;
const body = strings.cartAddedBy;

function render({
  collapsed = false,
  onToggle,
}: {
  readonly collapsed?: boolean;
  readonly onToggle?: () => void;
} = {}): string {
  return renderToString(
    <Section
      title={title}
      color="#1f7a4d"
      meta={arabicCount(3)}
      collapsed={collapsed}
      onToggle={onToggle}
    >
      <p>{body}</p>
    </Section>,
  );
}

describe('Section header', () => {
  it('header is one button inside the h2 with aria-expanded', () => {
    const expanded = render({ onToggle: () => undefined });
    expect(expanded.match(/<button/g)).toHaveLength(1);
    expect(expanded).toMatch(/<h2[^>]*><button[^>]*aria-expanded="true"/);
    expect(expanded).toContain('aria-hidden="true"');

    const folded = render({ collapsed: true, onToggle: () => undefined });
    expect(folded).toContain('aria-expanded="false"');
  });

  it('count shows when collapsed', () => {
    const html = render({ collapsed: true, onToggle: () => undefined });
    expect(html).toContain(arabicCount(3));
    expect(html).not.toContain(body);
  });

  it('no toggle button without onToggle', () => {
    const html = render();
    expect(html).not.toContain('<button');
    expect(html).not.toContain('aria-expanded');
    expect(html).toContain(title);
    expect(html).toContain(arabicCount(3));
  });
});
