import { useEffect, useRef, useState, type ReactNode } from 'react';

const COPIED_MS = 1500;

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    await window.grok?.copyText(text);
  }
}

/** A fenced code block with an icon button in its top-right corner that copies the code. */
export function CodeBlock({ children }: { children: ReactNode }) {
  const preRef = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), COPIED_MS);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const label = copied ? 'Copied' : 'Copy';
  return (
    <div className="code-block">
      <pre ref={preRef}>{children}</pre>
      <button
        type="button"
        className={`code-copy${copied ? ' copied' : ''}`}
        aria-label={copied ? 'Copied' : 'Copy code'}
        title={label}
        onClick={() => {
          // Markdown code ends with the newline before the closing fence.
          void copy((preRef.current?.textContent ?? '').replace(/\n$/, '')).then(() => setCopied(true), () => {});
        }}
      >
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
          {copied ? (
            <path d="M3 8.5l3.2 3.2L13 4.8" />
          ) : (
            <>
              <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
              <path d="M10.5 3.5v-.5A1.5 1.5 0 0 0 9 1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5" />
            </>
          )}
        </svg>
      </button>
    </div>
  );
}
