import { useMemo } from 'react';
import { encodeQr, qrPath } from '../logic/index.ts';

/** A QR code drawn as inline SVG (black on white, quiet zone of 4 modules), with a text for screen readers. */
export function QrImage({ text, label }: { text: string; label: string }) {
  const code = useMemo(() => encodeQr(text, 'M'), [text]);
  if (!code)
    return <p role="note">Der Text ist zu lang für einen QR-Code; bitte den Text weitergeben.</p>;
  const size = code.size + 8;
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      width="100%"
      style={{ maxWidth: 320, display: 'block', margin: '0.5rem 0' }}
      shapeRendering="crispEdges"
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={qrPath(code)} fill="#000" />
    </svg>
  );
}
