import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Ico } from './ui';

/**
 * Edits a list as one row per item, with a bullet or a step number in front of each.
 * Enter starts a new row, Backspace on an empty row removes it, and pasting several lines
 * splits them into rows. The value is the same newline-separated text the old textarea used.
 */
export function ListEditor({ value, onChange, numbered, placeholder, label }: {
  value: string;
  onChange: (v: string) => void;
  numbered?: boolean;
  placeholder?: string;
  label: string;
}) {
  const rows = value.split('\n');
  const refs = useRef<(HTMLTextAreaElement | null)[]>([]);
  const [focus, setFocus] = useState<{ i: number; pos: number } | null>(null);

  useLayoutEffect(() => {
    refs.current.forEach((el) => el && grow(el));
  });

  useEffect(() => {
    if (!focus) return;
    const el = refs.current[focus.i];
    if (el) {
      el.focus();
      el.setSelectionRange(focus.pos, focus.pos);
    }
    setFocus(null);
  }, [focus]);

  const commit = (next: string[]) => onChange((next.length ? next : ['']).join('\n'));

  function setRow(i: number, text: string) {
    const next = [...rows];
    // A row can receive line breaks (paste, dictation): split them into separate rows.
    const parts = text.split('\n').map((p, k) => (k === 0 ? p : clean(p)));
    next.splice(i, 1, ...parts);
    commit(next);
    if (parts.length > 1) setFocus({ i: i + parts.length - 1, pos: parts[parts.length - 1].length });
  }

  function onKeyDown(i: number, e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.nativeEvent.isComposing) return;
    const el = e.currentTarget;
    if (e.key === 'Enter') {
      e.preventDefault();
      const before = rows[i].slice(0, el.selectionStart);
      const after = rows[i].slice(el.selectionEnd);
      const next = [...rows];
      next.splice(i, 1, before, after);
      commit(next);
      setFocus({ i: i + 1, pos: 0 });
    } else if (e.key === 'Backspace' && el.selectionStart === 0 && el.selectionEnd === 0 && i > 0) {
      // Join this row onto the one above (removes it when empty).
      e.preventDefault();
      const prevLen = rows[i - 1].length;
      const next = [...rows];
      next.splice(i - 1, 2, rows[i - 1] + rows[i]);
      commit(next);
      setFocus({ i: i - 1, pos: prevLen });
    } else if (e.key === 'ArrowUp' && el.selectionStart === 0 && i > 0) {
      e.preventDefault();
      setFocus({ i: i - 1, pos: rows[i - 1].length });
    } else if (e.key === 'ArrowDown' && el.selectionEnd === rows[i].length && i < rows.length - 1) {
      e.preventDefault();
      setFocus({ i: i + 1, pos: 0 });
    }
  }

  function onPaste(i: number, e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const text = e.clipboardData.getData('text');
    if (!text.includes('\n')) return;
    e.preventDefault();
    const el = e.currentTarget;
    const before = rows[i].slice(0, el.selectionStart);
    const after = rows[i].slice(el.selectionEnd);
    const pasted = text.replace(/\r/g, '').split('\n').map(clean).filter(Boolean);
    if (!pasted.length) return;
    pasted[0] = before + pasted[0];
    const lastLen = pasted[pasted.length - 1].length;
    pasted[pasted.length - 1] += after;
    const next = [...rows];
    next.splice(i, 1, ...pasted);
    commit(next);
    setFocus({ i: i + pasted.length - 1, pos: lastLen });
  }

  function remove(i: number) {
    const next = rows.filter((_, k) => k !== i);
    commit(next);
  }

  let n = 0;
  return (
    <div className={`list-editor ${numbered ? 'numbered' : 'bulleted'}`} role="group" aria-label={label}>
      {rows.map((text, i) => {
        if (text.trim()) n++;
        return (
          <div className="le-row" key={i}>
            <span className="le-mark" aria-hidden="true">{numbered ? (text.trim() ? n : '') : '•'}</span>
            <textarea
              ref={(el) => { refs.current[i] = el; }}
              rows={1}
              value={text}
              placeholder={i === 0 && rows.length === 1 ? placeholder : ''}
              aria-label={`${label} ${i + 1}`}
              onChange={(e) => setRow(i, e.target.value)}
              onKeyDown={(e) => onKeyDown(i, e)}
              onPaste={(e) => onPaste(i, e)}
            />
            {rows.length > 1 && (
              <button type="button" className="ghost le-remove" aria-label={`Remove ${label.toLowerCase()} ${i + 1}`} tabIndex={-1} onClick={() => remove(i)}><Ico name="x" /></button>
            )}
          </div>
        );
      })}
      <button type="button" className="ghost small le-add" onClick={() => { commit([...rows, '']); setFocus({ i: rows.length, pos: 0 }); }}>
        <Ico name="plus" />Add {numbered ? 'step' : 'ingredient'}
      </button>
    </div>
  );
}

/** Strip bullets and step numbers that come along with pasted lists. */
function clean(line: string): string {
  return line.trim().replace(/^[-•*▢]\s+/, '').replace(/^(step\s*)?\d+[.):]\s+/i, '');
}

function grow(el: HTMLTextAreaElement) {
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight}px`;
}
