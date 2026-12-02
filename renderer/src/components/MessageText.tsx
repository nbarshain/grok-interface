import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

const ALLOWED_PROTOCOLS = ['http:', 'https:', 'mailto:'];

/** Keeps only absolute http, https and mailto URLs; anything else becomes an empty href. */
export function safeUrl(url: string): string {
  try {
    return ALLOWED_PROTOCOLS.includes(new URL(url).protocol) ? url : '';
  } catch {
    return '';
  }
}

const components: Components = {
  a: ({ href, children }) =>
    href ? (
      <a href={href} target="_blank" rel="noreferrer" title={href}>
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  img: ({ alt }) => <span>{alt}</span>,
};

export function MessageText({ text }: { text: string }) {
  return (
    <div className="message-text">
      <Markdown remarkPlugins={[remarkGfm]} skipHtml urlTransform={safeUrl} components={components}>
        {text}
      </Markdown>
    </div>
  );
}
