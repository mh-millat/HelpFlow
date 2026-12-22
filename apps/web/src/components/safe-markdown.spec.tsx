import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SafeMarkdown } from './safe-markdown';

describe('SafeMarkdown', () => {
  it('renders safe rich text as React elements and escapes raw HTML', () => {
    const html = renderToStaticMarkup(
      <SafeMarkdown
        content={
          '# Guide\n**bold** and [safe](https://example.com)\n<img src=x onerror=alert(1)> text'
        }
      />,
    );
    expect(html).toContain('<h2><span>Guide</span></h2>');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('href="https://example.com/"');
    expect(html).not.toContain('<img');
    expect(html).not.toMatch(/<[^>]+\sonerror=/i);
  });

  it('does not turn a javascript link into an active anchor', () => {
    const html = renderToStaticMarkup(<SafeMarkdown content="[unsafe](javascript:alert(1))" />);
    expect(html).not.toContain('<a ');
    expect(html).toContain('javascript:alert(1)');
  });
});
