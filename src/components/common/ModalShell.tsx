import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import type { AppLanguage } from '../../core/types';

export interface ModalShellProps {
  open: boolean;
  onClose: () => void;
  title: string;
  lang?: AppLanguage;
  eyebrow?: string;
  subtitle?: string;
  maxWidthClass?: string; // e.g. 'max-w-5xl'
  darkHeader?: boolean; // obsidian header like Settings / Sensitivity Tuning
  headerRight?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  bodyClassName?: string;
  closeOnBackdrop?: boolean;
}

export function ModalShell({
  open,
  onClose,
  title,
  lang,
  eyebrow,
  subtitle,
  maxWidthClass = 'max-w-4xl',
  darkHeader = false,
  headerRight,
  footer,
  children,
  bodyClassName = 'p-6',
  closeOnBackdrop = true,
}: ModalShellProps): React.ReactElement | null {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const isEn =
    lang !== undefined
      ? lang === 'en-US'
      : typeof document !== 'undefined' && document.documentElement.lang === 'en-US';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/52 backdrop-blur-[4px] transition-opacity"
        onClick={() => {
          if (closeOnBackdrop) onClose();
        }}
      />

      {/* Modal card */}
      <div
        className={`relative z-10 flex max-h-[92vh] w-full ${maxWidthClass} flex-col overflow-hidden rounded-2xl border`}
        style={{
          backgroundColor: 'var(--bg-panel)',
          borderColor: 'var(--border-main)',
          boxShadow: 'var(--shadow-modal)',
        }}
      >
        {/* 3px coral red top accent edge */}
        <div
          className="h-[3px] w-full shrink-0"
          style={{ backgroundColor: 'var(--accent-red)' }}
        />

        {/* Header */}
        <div
          className="flex shrink-0 items-center justify-between gap-4 border-b px-5 py-3.5 sm:px-6 sm:py-4"
          style={
            darkHeader
              ? {
                  backgroundColor: 'var(--bg-dark)',
                  borderColor: 'rgba(255, 255, 255, 0.1)',
                  color: '#FFFFFF',
                }
              : {
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-main)',
                  color: 'var(--text-primary)',
                }
          }
        >
          <div className="min-w-0 flex-1">
            {eyebrow && (
              <div
                className="mb-1 text-[11px] font-semibold uppercase tracking-[0.14em]"
                style={{ color: 'var(--accent-red)' }}
              >
                {eyebrow}
              </div>
            )}
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <h2 className="truncate text-lg font-bold tracking-tight">
                {title}
              </h2>
              {subtitle && (
                <p
                  className="truncate text-xs"
                  style={{
                    color: darkHeader
                      ? 'rgba(255, 255, 255, 0.65)'
                      : 'var(--text-secondary)',
                  }}
                >
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            {headerRight}
            <button
              type="button"
              onClick={onClose}
              aria-label={isEn ? 'Close dialog' : '关闭弹窗'}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border transition-colors"
              style={
                darkHeader
                  ? {
                      borderColor: 'rgba(255, 255, 255, 0.16)',
                      backgroundColor: 'rgba(255, 255, 255, 0.06)',
                      color: 'rgba(255, 255, 255, 0.85)',
                    }
                  : {
                      borderColor: 'var(--border-main)',
                      backgroundColor: 'var(--bg-panel)',
                      color: 'var(--text-secondary)',
                    }
              }
            >
              <X className="h-4 w-4" strokeWidth={2.2} />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className={`ms-scroll min-h-0 flex-1 overflow-y-auto ${bodyClassName}`}>
          {children}
        </div>

        {/* Optional footer */}
        {footer && (
          <div
            className="shrink-0 border-t px-5 py-3 sm:px-6 sm:py-3.5"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-main)',
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
