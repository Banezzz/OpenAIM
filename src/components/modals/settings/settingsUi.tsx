import type React from 'react';

export function normalizeHex(input: string, fallback: string): string {
  const clean = input.trim().replace(/^#/, '').replace(/[^0-9a-fA-F]/g, '');
  if (clean.length === 6) return `#${clean.toUpperCase()}`;
  if (clean.length === 3) {
    return `#${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`.toUpperCase();
  }
  return fallback;
}

export interface ToggleRowProps {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  compact?: boolean;
}

export function ToggleRow({
  label,
  description,
  checked,
  onChange,
  compact = false,
}: ToggleRowProps): React.ReactElement {
  return (
    <div
      className={`flex items-center justify-between gap-3 ${
        compact ? 'py-1.5' : 'py-2.5'
      }`}
    >
      <div className="min-w-0">
        <div className="text-xs font-semibold text-[var(--text-primary)]">{label}</div>
        {description ? (
          <div className="text-[11px] text-[var(--text-muted)] leading-snug mt-0.5">
            {description}
          </div>
        ) : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative w-10 h-5.5 rounded-full shrink-0 transition-colors cursor-pointer ${
          checked ? 'bg-[var(--accent-red)]' : 'bg-[var(--border-strong)]'
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-4.5 h-4.5 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-4.5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}

export interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  displayValue: string;
  onChange: (next: number) => void;
  hint?: string;
  disabled?: boolean;
}

export function SliderRow({
  label,
  value,
  min,
  max,
  step,
  displayValue,
  onChange,
  hint,
  disabled = false,
}: SliderRowProps): React.ReactElement {
  return (
    <div className={`space-y-1.5 ${disabled ? 'opacity-45 pointer-events-none' : ''}`}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-[var(--text-secondary)]">{label}</span>
        <span className="font-mono-num font-bold text-[var(--text-primary)]">{displayValue}</span>
      </div>
      <input
        type="range"
        className="ms-slider"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      {hint ? <div className="text-[10px] text-[var(--text-muted)]">{hint}</div> : null}
    </div>
  );
}

export interface ColorHexFieldProps {
  label: string;
  value: string;
  onChange: (hex: string) => void;
  disabled?: boolean;
  badge?: string;
}

export function ColorHexField({
  label,
  value,
  onChange,
  disabled = false,
  badge,
}: ColorHexFieldProps): React.ReactElement {
  const safeHex = normalizeHex(value, '#FFFFFF');
  return (
    <div
      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-main)] ${
        disabled ? 'opacity-55' : ''
      }`}
    >
      <div className="min-w-0">
        <div className="text-xs font-medium text-[var(--text-primary)] truncate">{label}</div>
        {badge ? <div className="text-[10px] text-[var(--accent-teal)]">{badge}</div> : null}
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <input
          type="color"
          disabled={disabled}
          value={safeHex}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="w-6 h-6 rounded border border-[var(--border-strong)] bg-transparent cursor-pointer p-0 overflow-hidden"
        />
        <input
          type="text"
          disabled={disabled}
          value={value.toUpperCase()}
          maxLength={7}
          onChange={(e) => {
            const raw = e.target.value;
            if (/^#[0-9a-fA-F]{0,6}$/.test(raw)) {
              onChange(raw.toUpperCase());
            } else if (/^[0-9a-fA-F]{1,6}$/.test(raw)) {
              onChange(`#${raw.toUpperCase()}`);
            }
          }}
          onBlur={() => onChange(safeHex)}
          className="w-[74px] px-1.5 py-1 text-[11px] font-mono-num font-semibold rounded bg-[var(--bg-card)] border border-[var(--border-main)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-red)]"
        />
      </div>
    </div>
  );
}

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

export function SegmentGroup<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<SegmentOption<T>>;
  value: T;
  onChange: (next: T) => void;
}): React.ReactElement {
  return (
    <div className="inline-flex p-0.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-main)]">
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`px-3 py-1 text-xs font-semibold rounded-md transition cursor-pointer ${
              active
                ? 'bg-[var(--bg-dark)] text-white shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function SettingsCard({
  title,
  right,
  children,
}: {
  title: string;
  right?: React.ReactNode;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="p-4 rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)] space-y-3">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-main)]">
        <h3 className="text-xs font-bold tracking-wide text-[var(--text-primary)]">{title}</h3>
        {right}
      </div>
      {children}
    </div>
  );
}
