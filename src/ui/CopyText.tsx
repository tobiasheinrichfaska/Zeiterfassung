import { useState } from 'react';
import { styles } from './styles.ts';

/** A read-only text to pass on, with a button that copies it (where the browser allows). */
export function CopyText({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  return (
    <div>
      <label style={styles.label}>
        {label}
        <textarea
          style={{ ...styles.field, minHeight: '6rem', wordBreak: 'break-all' }}
          readOnly
          value={text}
          onFocus={(e) => e.target.select()}
        />
      </label>
      <button
        type="button"
        style={styles.button}
        onClick={() => {
          navigator.clipboard
            ?.writeText(text)
            .then(() => setCopied('yes'))
            .catch(() => setCopied('no'));
        }}
      >
        Kopieren
      </button>
      {copied === 'yes' && <span role="status"> Kopiert.</span>}
      {copied === 'no' && (
        <span role="status"> Kopieren ging nicht: bitte den Text markieren und kopieren.</span>
      )}
    </div>
  );
}
