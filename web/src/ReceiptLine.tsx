import { useState, type ReactNode } from 'react';
import { ChevronDownIcon, ComputerIcon, GlobeIcon, HomeIcon } from './icons';
import {
  receiptIcon,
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

const ICON = { computer: ComputerIcon, home: HomeIcon, globe: GlobeIcon };

/**
 * The answer's footer row (design 4.10): the receipt line at the start, `end` (Branch) at the
 * end; tap the line for the receipt card below the row, with Copy receipt.
 */
export function ReceiptLine({ receipt, end }: { receipt: Receipt; end?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  const viewer = viewerFromLocation(location.hostname);
  const Icon = ICON[receiptIcon(receipt)];

  const onCopy = async () => {
    setCopied((await copy(receiptText(receipt, viewer))) ? 'yes' : 'no');
    setTimeout(() => setCopied(null), 2500);
  };

  return (
    <div className={`receipt ${tone(receipt)}`}>
      <div className="answer-footer">
        <button
          type="button"
          className="receipt-line"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <Icon className="where" />
          <span>{receiptLine(receipt, viewer)}</span>
          <ChevronDownIcon className={open ? 'chevron open' : 'chevron'} />
        </button>
        {end}
      </div>
      {open && (
        <div className="receipt-details">
          <p className="receipt-title">Privacy receipt</p>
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
