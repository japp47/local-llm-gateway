// Appearance: Light / Dark / System (design 4.4; icons only by the owner, 2026-12-06). Three
// native radio buttons drawn as one segmented control of symbols, so Tab enters the group and
// the arrow keys move and select. Each option's word stays as its accessible name (visually
// hidden) and as a tooltip; the hint stays tied to the group for screen readers.
import { useId, type ReactNode } from 'react';
import { ComputerIcon, MoonIcon, SunIcon } from './icons';
import type { ThemeChoice } from './theme';

const OPTIONS: [ThemeChoice, string, ReactNode][] = [
  ['light', 'Light', <SunIcon key="light" />],
  ['dark', 'Dark', <MoonIcon key="dark" />],
  ['system', 'System', <ComputerIcon key="system" />],
];
const HINT = 'System follows this device. Saved in this browser only.';

export function ThemeSwitch({
  choice,
  onChange,
}: {
  choice: ThemeChoice;
  onChange(next: ThemeChoice): void;
}) {
  const id = useId();
  return (
    <fieldset className="theme-switch" aria-describedby={`${id}-hint`}>
      <legend>Appearance</legend>
      <div className="theme-options">
        {OPTIONS.map(([value, label, icon]) => (
          <label key={value} className="theme-option" title={label}>
            <input
              type="radio"
              className="visually-hidden"
              name={`${id}-theme`}
              value={value}
              checked={choice === value}
              onChange={() => onChange(value)}
            />
            <span>
              {icon}
              <span className="visually-hidden">{label}</span>
            </span>
          </label>
        ))}
      </div>
      <p id={`${id}-hint`} className="visually-hidden">
        {HINT}
      </p>
    </fieldset>
  );
}
