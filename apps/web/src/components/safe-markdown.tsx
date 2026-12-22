import type { ReactNode } from 'react';

function safeHref(value: string): string | null {
  try {
    const url = new URL(value);
    return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

function inline(text: string): ReactNode[] {
  const parts = text.split(/(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|_[^_]+_|`[^`]+`)/g);
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**'))
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('_') && part.endsWith('_')) return <em key={index}>{part.slice(1, -1)}</em>;
    if (part.startsWith('`') && part.endsWith('`'))
      return <code key={index}>{part.slice(1, -1)}</code>;
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (link) {
      const href = safeHref(link[2] ?? '');
      if (href) {
        return (
          <a href={href} key={index} rel="noreferrer noopener" target="_blank">
            {link[1]}
          </a>
        );
      }
    }
    return <span key={index}>{part}</span>;
  });
}

export function SafeMarkdown({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    if (!line.trim()) continue;
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      const children = inline(heading[2] ?? '');
      const key = `h${index}`;
      if (heading[1]?.length === 1) blocks.push(<h2 key={key}>{children}</h2>);
      else if (heading[1]?.length === 2) blocks.push(<h3 key={key}>{children}</h3>);
      else blocks.push(<h4 key={key}>{children}</h4>);
      continue;
    }
    if (line.startsWith('> ')) {
      blocks.push(
        <blockquote className="border-start border-3 ps-3 text-secondary" key={`q${index}`}>
          {inline(line.slice(2))}
        </blockquote>,
      );
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      blocks.push(
        <div className="ms-3" key={`li${index}`}>
          • {inline(line.replace(/^[-*]\s+/, ''))}
        </div>,
      );
      continue;
    }
    if (/^\d+\.\s+/.test(line)) {
      blocks.push(
        <div className="ms-3" key={`ol${index}`}>
          {line.match(/^\d+/)?.[0]}. {inline(line.replace(/^\d+\.\s+/, ''))}
        </div>,
      );
      continue;
    }
    blocks.push(<p key={`p${index}`}>{inline(line)}</p>);
  }
  return <div className="safe-markdown">{blocks}</div>;
}
