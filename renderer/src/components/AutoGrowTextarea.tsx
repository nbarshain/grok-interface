import { forwardRef, useLayoutEffect, useRef, type TextareaHTMLAttributes } from 'react';

/** A one-row textarea that grows with its text up to its CSS max-height, then scrolls. */
export const AutoGrowTextarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function AutoGrowTextarea(props, ref) {
    const own = useRef<HTMLTextAreaElement | null>(null);
    useLayoutEffect(() => {
      const el = own.current;
      if (!el) return;
      el.style.height = 'auto';
      el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
    }, [props.value]);
    return (
      <textarea
        rows={1}
        {...props}
        ref={(el) => {
          own.current = el;
          if (typeof ref === 'function') ref(el);
          else if (ref) ref.current = el;
        }}
      />
    );
  },
);
