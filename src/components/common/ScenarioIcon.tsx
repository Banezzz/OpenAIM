import React from 'react';

export function ScenarioIcon({
  icon,
  className = 'h-4 w-4',
}: {
  icon: string;
  className?: string;
}): React.ReactElement {
  const renderGlyph = (): React.ReactNode => {
    switch (icon) {
      case 'grid4':
        return (
          <>
            <circle cx="6.2" cy="6.2" r="2.2" fill="currentColor" />
            <circle cx="13.8" cy="6.2" r="2.2" fill="currentColor" />
            <circle cx="6.2" cy="13.8" r="2.2" fill="currentColor" />
            <circle cx="13.8" cy="13.8" r="2.2" fill="currentColor" />
          </>
        );
      case 'track':
        return (
          <>
            <circle cx="10" cy="10" r="6.8" fill="none" stroke="currentColor" strokeWidth="1.5" opacity="0.45" />
            <circle cx="10" cy="10" r="3.4" fill="currentColor" />
            <path d="M2.2 10h2.4M15.4 10h2.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </>
        );
      case 'diamond3':
        return (
          <>
            <circle cx="10" cy="5.2" r="2.2" fill="currentColor" />
            <circle cx="5.4" cy="13.8" r="2.2" fill="currentColor" />
            <circle cx="14.6" cy="13.8" r="2.2" fill="currentColor" />
          </>
        );
      case 'dot':
        return (
          <>
            <circle cx="10" cy="10" r="4.4" fill="currentColor" />
            <circle cx="10" cy="10" r="7.2" fill="none" stroke="currentColor" strokeWidth="1.2" opacity="0.3" />
          </>
        );
      case 'spark':
        return (
          <path
            d="M10 2.5L12.1 7.9L17.5 10L12.1 12.1L10 17.5L7.9 12.1L2.5 10L7.9 7.9Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        );
      case 'two':
        return (
          <>
            <circle cx="5.8" cy="10" r="2.7" fill="currentColor" />
            <circle cx="14.2" cy="10" r="2.7" fill="currentColor" />
            <line x1="8.6" y1="10" x2="11.4" y2="10" stroke="currentColor" strokeWidth="1.4" strokeDasharray="1.4 1.4" opacity="0.55" />
          </>
        );
      case 'six':
        return (
          <>
            <circle cx="4.8" cy="7" r="1.75" fill="currentColor" />
            <circle cx="10" cy="7" r="1.75" fill="currentColor" />
            <circle cx="15.2" cy="7" r="1.75" fill="currentColor" />
            <circle cx="4.8" cy="13" r="1.75" fill="currentColor" />
            <circle cx="10" cy="13" r="1.75" fill="currentColor" />
            <circle cx="15.2" cy="13" r="1.75" fill="currentColor" />
          </>
        );
      case 'sixdyn':
        return (
          <>
            <circle cx="5.2" cy="6.2" r="1.6" fill="currentColor" />
            <circle cx="11.2" cy="5.2" r="1.6" fill="currentColor" opacity="0.7" />
            <circle cx="15.4" cy="9" r="1.6" fill="currentColor" />
            <circle cx="4.6" cy="12" r="1.6" fill="currentColor" opacity="0.7" />
            <circle cx="9.6" cy="14.6" r="1.6" fill="currentColor" />
            <circle cx="14.8" cy="14.2" r="1.6" fill="currentColor" opacity="0.7" />
            <path d="M5.2 6.2l6-1M9.6 14.6l5.2-0.4" stroke="currentColor" strokeWidth="1.1" opacity="0.4" />
          </>
        );
      case 'return':
        return (
          <>
            <circle cx="10" cy="10" r="2.4" fill="currentColor" />
            <circle cx="4" cy="5.5" r="1.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
            <circle cx="16" cy="14.5" r="1.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
            <path d="M5.6 6.7l2.5 1.9M11.9 11.4l2.5 1.9" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" opacity="0.7" />
          </>
        );
      case 'micro':
        return (
          <>
            <circle cx="10" cy="7.3" r="1.35" fill="currentColor" />
            <circle cx="7.4" cy="12.2" r="1.35" fill="currentColor" />
            <circle cx="12.6" cy="12.2" r="1.35" fill="currentColor" />
            <rect x="3.5" y="3.5" width="13" height="13" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeDasharray="2.5 2" opacity="0.55" />
          </>
        );
      case 'head':
        return (
          <>
            <line x1="2" y1="6.8" x2="18" y2="6.8" stroke="currentColor" strokeWidth="1.2" strokeDasharray="2 1.8" opacity="0.55" />
            <circle cx="10" cy="6.8" r="2.6" fill="currentColor" />
            <path d="M5.6 16.4c0-2.5 2-4.2 4.4-4.2s4.4 1.7 4.4 4.2" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          </>
        );
      case 'elevate':
        return (
          <>
            <circle cx="10" cy="5.2" r="2.3" fill="currentColor" />
            <path d="M10 16.8V9.4M7 12.2l3-3 3 3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </>
        );
      case 'switch':
        return (
          <>
            <circle cx="5" cy="13.8" r="2.2" fill="currentColor" opacity="0.55" />
            <circle cx="15" cy="6.2" r="2.2" fill="currentColor" />
            <path d="M6.8 11.8l6-4.2M9.5 6.8l3.5.7-.8 3.4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </>
        );
      case 'reactive':
        return (
          <path
            d="M2.5 11.5L6.2 6.2L9.6 13.8L13.5 5.4L17.5 10.2"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      case 'kinetic':
        return (
          <>
            <path d="M2.8 13.5C6.2 4.5 13.8 15.5 17.2 6.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity="0.65" />
            <circle cx="10" cy="10" r="2.6" fill="currentColor" />
          </>
        );
      case 'orbit':
        return (
          <>
            <ellipse cx="10" cy="10" rx="7.2" ry="3.8" transform="rotate(-24 10 10)" fill="none" stroke="currentColor" strokeWidth="1.4" opacity="0.6" />
            <circle cx="14.8" cy="7.6" r="2.2" fill="currentColor" />
            <circle cx="10" cy="10" r="1.2" fill="currentColor" opacity="0.45" />
          </>
        );
      case 'strafe':
        return (
          <>
            <path d="M6.2 6.8L2.8 10l3.4 3.2M13.8 6.8L17.2 10l-3.4 3.2" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="8.8" y="6.2" width="2.4" height="7.6" rx="1.2" fill="currentColor" />
          </>
        );
      case 'duel':
        return (
          <>
            <circle cx="5.8" cy="7.2" r="2" fill="currentColor" opacity="0.6" />
            <path d="M3.2 15c0-1.9 1.1-3.1 2.6-3.1s2.6 1.2 2.6 3.1" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.6" />
            <circle cx="14.2" cy="7.2" r="2" fill="currentColor" />
            <path d="M11.6 15c0-1.9 1.1-3.1 2.6-3.1s2.6 1.2 2.6 3.1" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <line x1="10" y1="3.5" x2="10" y2="16.5" stroke="currentColor" strokeWidth="1.1" strokeDasharray="2 2" opacity="0.45" />
          </>
        );
      case 'hold':
        return (
          <>
            <path d="M4 3.2v13.6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
            <circle cx="13.2" cy="10" r="2.8" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <circle cx="13.2" cy="10" r="1.1" fill="currentColor" />
            <path d="M8.4 10h2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" opacity="0.6" />
          </>
        );
      case 'preaim':
        return (
          <>
            <path d="M3.2 16.5V5.2h6.2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="13.6" cy="10.8" r="3.4" fill="none" stroke="currentColor" strokeWidth="1.4" />
            <path d="M13.6 6.2v2M13.6 13.4v2M9 10.8h2M16.2 10.8h2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
          </>
        );
      case 'sniper':
        return (
          <>
            <circle cx="10" cy="10" r="6.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <path d="M10 1.8v5.2M10 13v5.2M1.8 10h5.2M13 10h5.2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            <circle cx="10" cy="10" r="1.5" fill="currentColor" />
          </>
        );
      case 'iso_atk':
        return (
          <>
            <polygon points="10,2.4 16.6,6.2 16.6,13.8 10,17.6 3.4,13.8 3.4,6.2" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
            <path d="M7.2 12.8l5.6-5.6M8.8 7.2h4v4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </>
        );
      case 'iso_def':
        return (
          <>
            <polygon points="10,2.4 16.6,6.2 16.6,13.8 10,17.6 3.4,13.8 3.4,6.2" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
            <path d="M7 7.6h6v2.6c0 2-1.3 3.3-3 4.1-1.7-.8-3-2.1-3-4.1V7.6z" fill="currentColor" opacity="0.85" />
          </>
        );
      case 'numbers':
        return (
          <>
            <rect x="3" y="3" width="6" height="6" rx="1.2" fill="currentColor" />
            <rect x="11" y="3" width="6" height="6" rx="1.2" fill="none" stroke="currentColor" strokeWidth="1.4" opacity="0.65" />
            <rect x="3" y="11" width="6" height="6" rx="1.2" fill="none" stroke="currentColor" strokeWidth="1.4" opacity="0.65" />
            <rect x="11" y="11" width="6" height="6" rx="1.2" fill="none" stroke="currentColor" strokeWidth="1.4" opacity="0.85" />
          </>
        );
      case 'h_micro':
        return (
          <>
            <line x1="2" y1="10" x2="18" y2="10" stroke="currentColor" strokeWidth="1.2" strokeDasharray="1.8 1.6" opacity="0.45" />
            <circle cx="5.4" cy="10" r="1.65" fill="currentColor" opacity="0.8" />
            <circle cx="10" cy="10" r="2" fill="currentColor" />
            <circle cx="14.6" cy="10" r="1.65" fill="currentColor" opacity="0.8" />
          </>
        );
      case 'pistol':
        return (
          <>
            <path d="M5.4 5.4a6.5 6.5 0 0 0 0 9.2M14.6 5.4a6.5 6.5 0 0 1 0 9.2" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" opacity="0.45" />
            <path d="M10 2.6v2.6M10 14.8v2.6M2.6 10h2.6M14.8 10h2.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <circle cx="10" cy="10" r="2.15" fill="currentColor" />
          </>
        );
      case 'burst':
        return (
          <>
            <path d="M5.2 15.4h1.9M12.2 15.4h2.2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity="0.4" />
            <path d="M9.3 15.4C9.5 12 10.1 8.8 11.4 4.8" fill="none" stroke="currentColor" strokeWidth="1.25" strokeDasharray="1.7 1.5" opacity="0.45" />
            <circle cx="9.3" cy="15.4" r="2.15" fill="currentColor" />
            <circle cx="10" cy="10.1" r="1.85" fill="currentColor" opacity="0.82" />
            <circle cx="11.4" cy="4.9" r="1.55" fill="currentColor" opacity="0.6" />
          </>
        );
      case 'jiggle':
        return (
          <>
            <rect x="3.2" y="2.8" width="2.8" height="14.4" rx="1.1" fill="currentColor" />
            <line x1="8.6" y1="10" x2="16.8" y2="10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            <path d="M11.1 7.2L8.3 10l2.8 2.8M14.3 7.2L17.1 10l-2.8 2.8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </>
        );
      case 'windows':
        return (
          <>
            <rect x="1.6" y="4.8" width="16.8" height="10.4" rx="1.6" fill="currentColor" opacity="0.14" stroke="currentColor" strokeWidth="1.35" />
            <rect x="3.1" y="7.4" width="2" height="5.2" rx="0.45" fill="currentColor" opacity="0.38" />
            <rect x="6.05" y="7.4" width="2" height="5.2" rx="0.45" fill="currentColor" opacity="0.38" />
            <rect x="9" y="7.4" width="2" height="5.2" rx="0.45" fill="currentColor" opacity="0.38" />
            <rect x="11.95" y="7.4" width="2" height="5.2" rx="0.45" fill="none" stroke="currentColor" strokeWidth="1.05" />
            <circle cx="12.95" cy="9.45" r="0.95" fill="currentColor" />
            <rect x="14.9" y="7.4" width="2" height="5.2" rx="0.45" fill="currentColor" opacity="0.38" />
          </>
        );
      case 'ring360':
        return (
          <>
            <path d="M4.3 6.7A6.6 6.6 0 0 1 16.4 8.3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <path d="M14.1 7.5l2.4 1.1.7-2.5" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M15.7 13.3A6.6 6.6 0 0 1 3.6 11.7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <path d="M5.9 12.5l-2.4-1.1-.7 2.5" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="10" cy="10" r="3.9" fill="none" stroke="currentColor" strokeWidth="1" opacity="0.28" />
            <circle cx="10" cy="10" r="2.1" fill="currentColor" />
          </>
        );
      case 'headglitch':
        return (
          <>
            <line x1="2.2" y1="6.9" x2="5.6" y2="6.9" stroke="currentColor" strokeWidth="1.15" strokeDasharray="1.6 1.5" opacity="0.42" />
            <line x1="14.4" y1="6.9" x2="17.8" y2="6.9" stroke="currentColor" strokeWidth="1.15" strokeDasharray="1.6 1.5" opacity="0.42" />
            <circle cx="10" cy="7.1" r="2.55" fill="currentColor" />
            <rect x="2.2" y="10.4" width="15.6" height="6.2" rx="1.2" fill="currentColor" opacity="0.24" stroke="currentColor" strokeWidth="1.3" />
            <line x1="2" y1="10.4" x2="18" y2="10.4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </>
        );
      case 'drop':
        return (
          <>
            <circle cx="10" cy="3.2" r="1.15" fill="currentColor" opacity="0.32" />
            <path d="M10 5.3v5.9M7.1 8.6L10 11.5l2.9-2.9" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="10" cy="15.1" r="2.4" fill="currentColor" />
            <line x1="4.8" y1="18.1" x2="15.2" y2="18.1" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" opacity="0.35" />
          </>
        );
      case 'slope':
        return (
          <>
            <polygon points="2.2,16.8 17.8,10.2 17.8,16.8" fill="currentColor" opacity="0.22" />
            <line x1="2.2" y1="16.4" x2="17.8" y2="9.8" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
            <line x1="5" y1="11.6" x2="15" y2="7.2" stroke="currentColor" strokeWidth="1" strokeDasharray="1.6 1.5" opacity="0.38" />
            <circle cx="5" cy="11.6" r="1.65" fill="currentColor" opacity="0.65" />
            <circle cx="10" cy="9.4" r="1.8" fill="currentColor" opacity="0.85" />
            <circle cx="15" cy="7.2" r="1.95" fill="currentColor" />
          </>
        );
      case 'decision':
        return (
          <>
            <line x1="10" y1="3.2" x2="10" y2="16.8" stroke="currentColor" strokeWidth="1.2" strokeDasharray="1.8 1.6" opacity="0.52" />
            <circle cx="5.4" cy="10" r="3.1" fill="#FF4655" />
            <circle cx="14.6" cy="10" r="3.1" fill="#00D4C0" />
          </>
        );
      case 'multishot':
        return (
          <>
            <circle cx="10" cy="10" r="6.8" fill="none" stroke="currentColor" strokeWidth="1.15" strokeDasharray="2.3 1.9" opacity="0.38" />
            <circle cx="10" cy="10" r="4.3" fill="none" stroke="currentColor" strokeWidth="1.25" opacity="0.64" />
            <circle cx="10" cy="10" r="2.15" fill="currentColor" />
            <circle cx="4.5" cy="5.3" r="1.3" fill="currentColor" opacity="0.72" />
            <circle cx="15.7" cy="14.2" r="1.55" fill="currentColor" opacity="0.88" />
            <circle cx="15.3" cy="5.1" r="1.05" fill="currentColor" opacity="0.5" />
          </>
        );
      case 'popcorn':
        return (
          <>
            <line x1="2.4" y1="16.4" x2="17.6" y2="16.4" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" opacity="0.35" />
            <path d="M3.2 15.8Q10 1.4 16.8 15.8" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2 1.7" opacity="0.6" />
            <circle cx="10" cy="6.6" r="2.5" fill="currentColor" />
            <circle cx="14.7" cy="11.9" r="1.4" fill="currentColor" opacity="0.65" />
          </>
        );
      case 'detection':
        return (
          <>
            <path d="M10 1.9v1.3M10 16.8v1.3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" opacity="0.62" />
            <path
              d="M2.2 10C4.6 5.9 7.3 4.5 10 4.5s5.4 1.4 7.8 5.5c-2.4 4.1-5.1 5.5-7.8 5.5S4.6 14.1 2.2 10Z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.45"
              strokeLinejoin="round"
            />
            <circle cx="10" cy="10" r="3" fill="none" stroke="currentColor" strokeWidth="1.1" opacity="0.48" />
            <circle cx="10" cy="10" r="1.65" fill="currentColor" />
          </>
        );
      case 'linetrace':
        return (
          <>
            <circle cx="4.6" cy="14.8" r="2" fill="none" stroke="currentColor" strokeWidth="1.5" opacity="0.68" />
            <line x1="6.1" y1="13.4" x2="13.3" y2="6.9" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
            <circle cx="9.7" cy="10.1" r="0.9" fill="currentColor" opacity="0.55" />
            <circle cx="15.3" cy="5.1" r="3.6" fill="none" stroke="currentColor" strokeWidth="0.9" opacity="0.28" />
            <circle cx="15.3" cy="5.1" r="2.35" fill="currentColor" />
          </>
        );
      default:
        return (
          <>
            <circle cx="10" cy="10" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="10" cy="10" r="2" fill="currentColor" />
          </>
        );
    }
  };

  return (
    <svg
      viewBox="0 0 20 20"
      className={className}
      aria-hidden="true"
    >
      {renderGlyph()}
    </svg>
  );
}
