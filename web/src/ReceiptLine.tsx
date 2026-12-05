import { useState } from 'react';
import {
  receiptLine,
  receiptRows,
  receiptText,
  tone,
  viewerFromLocation,
  type Receipt,
} from './receipt';

/**
 * Copies text. navigator.clipboard exists only on secure pages (localhost, HTTPS); a phone
 * on the Wi-Fi address (plain HTTP) gets the older select-and-copy way.
 */
async function copy(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the older way
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.className = 'offscreen';
  document.body.appendChild(area);
  area.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    area.remove();
  }
}

/** The privacy receipt under an answer: one line; tap for the details and Copy receipt. */
export function ReceiptLine({ receipt }: { receipt: Receipt }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  const viewer = viewerFromLocation(location.hostname);

  const onCopy = async () => {
    setCopied((await copy(receiptText(receipt, viewer))) ? 'yes' : 'no');
    setTimeout(() => setCopied(null), 2500);
  };

  return (
    <div className={`receipt ${tone(receipt)}`}>
      <button
        type="button"
        className="receipt-line"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {receiptLine(receipt, viewer)}
      </button>
      {open && (
        <div className="receipt-details">
          <dl>
            {receiptRows(receipt, viewer).map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <button type="button" onClick={() => void onCopy()}>
            {copied === 'yes'
              ? 'Copied'
              : copied === 'no'
                ? "Couldn't copy: select the text above"
                : 'Copy receipt'}
          </button>
        </div>
      )}
    </div>
  );
}
