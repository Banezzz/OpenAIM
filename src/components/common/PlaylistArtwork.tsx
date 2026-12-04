import React, { useId } from 'react';
import type { TrainingPlaylist } from '../../core/types';

export function PlaylistArtwork({
  kind,
  className = 'h-32 w-full',
}: {
  kind: TrainingPlaylist['illustration'];
  className?: string;
}): React.ReactElement {
  const uid = useId();
  const patternId = `ms-art-grid-${kind}-${uid.replace(/:/g, '')}`;
  const renderScene = (): React.ReactNode => {
    switch (kind) {
      case 'comprehensive':
        return (
          <g>
            {/* Outer pentagon radar guide */}
            <polygon
              points="140,22 192,58 172,116 108,116 88,58"
              fill="none"
              stroke="#DCE1E6"
              strokeWidth="1.4"
            />
            <polygon
              points="140,42 172,64 160,101 120,101 108,64"
              fill="rgba(0,185,170,0.08)"
              stroke="#00B9AA"
              strokeWidth="1.4"
              strokeDasharray="3 2.5"
            />
            {/* Target nodes */}
            <circle cx="140" cy="22" r="6" fill="#FF4655" />
            <circle cx="192" cy="58" r="5" fill="#FF4655" opacity="0.85" />
            <circle cx="172" cy="116" r="4.5" fill="#252D35" />
            <circle cx="108" cy="116" r="4.5" fill="#252D35" />
            <circle cx="88" cy="58" r="5" fill="#00B9AA" />
            {/* Stylized agent torso center */}
            <circle cx="140" cy="60" r="8.5" fill="#252D35" />
            <path d="M124 92c0-10 7-16 16-16s16 6 16 16v8h-32v-8z" fill="#252D35" />
            <path d="M133 59h14" stroke="#FF4655" strokeWidth="2.4" strokeLinecap="round" />
            {/* Side editorial annotations */}
            <path d="M36 44h28M36 52h18M216 92h28M226 100h18" stroke="#CBD2D9" strokeWidth="1.6" strokeLinecap="round" />
            <path d="M62 28l-8 0 0 8M218 28l8 0 0 8M62 114l-8 0 0-8M218 114l8 0 0-8" fill="none" stroke="#00B9AA" strokeWidth="1.8" strokeLinecap="round" />
          </g>
        );

      case 'numbers':
        return (
          <g>
            {/* 4x4 Schulte matrix */}
            <rect x="78" y="20" width="124" height="100" rx="8" fill="#F8FAFC" stroke="#252D35" strokeWidth="1.6" />
            {[
              { r: 0, c: 0, n: '07', mode: 'idle' },
              { r: 0, c: 1, n: '02', mode: 'done' },
              { r: 0, c: 2, n: '14', mode: 'idle' },
              { r: 0, c: 3, n: '00', mode: 'done' },
              { r: 1, c: 0, n: '11', mode: 'idle' },
              { r: 1, c: 1, n: '05', mode: 'idle' },
              { r: 1, c: 2, n: '01', mode: 'done' },
              { r: 1, c: 3, n: '09', mode: 'idle' },
              { r: 2, c: 0, n: '15', mode: 'idle' },
              { r: 2, c: 1, n: '03', mode: 'active' },
              { r: 2, c: 2, n: '12', mode: 'idle' },
              { r: 2, c: 3, n: '06', mode: 'idle' },
            ].map((cell) => {
              const x = 86 + cell.c * 28;
              const y = 28 + cell.r * 29;
              return (
                <g key={cell.n}>
                  <rect
                    x={x}
                    y={y}
                    width="24"
                    height="24"
                    rx="4"
                    fill={
                      cell.mode === 'active'
                        ? '#FF4655'
                        : cell.mode === 'done'
                          ? 'rgba(0,185,170,0.16)'
                          : '#FFFFFF'
                    }
                    stroke={
                      cell.mode === 'active'
                        ? '#FF4655'
                        : cell.mode === 'done'
                          ? '#00B9AA'
                          : '#D6DCE2'
                    }
                    strokeWidth="1.2"
                  />
                  <text
                    x={x + 12}
                    y={y + 15.5}
                    textAnchor="middle"
                    fontSize="9.5"
                    fontWeight="700"
                    fontFamily="ui-monospace, monospace"
                    fill={
                      cell.mode === 'active'
                        ? '#FFFFFF'
                        : cell.mode === 'done'
                          ? '#008C80'
                          : '#252D35'
                    }
                  >
                    {cell.n}
                  </text>
                </g>
              );
            })}
            {/* Focus saccade path */}
            <path
              d="M182 40L154 69L126 40L126 98"
              fill="none"
              stroke="#00B9AA"
              strokeWidth="1.6"
              strokeDasharray="3 2"
              opacity="0.7"
            />
            <circle cx="50" cy="70" r="14" fill="none" stroke="#CBD2D9" strokeWidth="1.2" />
            <circle cx="50" cy="70" r="4" fill="#252D35" />
            <circle cx="230" cy="70" r="14" fill="none" stroke="#00B9AA" strokeWidth="1.4" />
            <path d="M230 62v16M222 70h16" stroke="#00B9AA" strokeWidth="1.4" />
          </g>
        );

      case 'warmup':
        return (
          <g>
            {/* Concentric warm-up arcs */}
            <circle cx="176" cy="68" r="42" fill="none" stroke="#E2E6EA" strokeWidth="1.5" />
            <circle cx="176" cy="68" r="28" fill="none" stroke="#00B9AA" strokeWidth="1.4" strokeDasharray="4 3" />
            <circle cx="176" cy="68" r="14" fill="#FF4655" opacity="0.16" />
            <circle cx="176" cy="68" r="7" fill="#FF4655" />
            {/* Pulse readiness waveform */}
            <path
              d="M28 84H68L78 60L90 100L102 48L114 84H142"
              fill="none"
              stroke="#252D35"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Secondary target beads */}
            <circle cx="102" cy="48" r="4" fill="#FF4655" />
            <circle cx="222" cy="40" r="5" fill="#252D35" />
            <path d="M184 62l32-18" stroke="#00B9AA" strokeWidth="1.5" strokeLinecap="round" />
            <path d="M210 42l7 1-3 7" fill="none" stroke="#00B9AA" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        );

      case 'precision':
        return (
          <g>
            {/* Caliper crosshair framing */}
            <circle cx="140" cy="70" r="44" fill="#FFFFFF" stroke="#252D35" strokeWidth="2" />
            <circle cx="140" cy="70" r="36" fill="none" stroke="#E2E6EA" strokeWidth="1" strokeDasharray="2 3" />
            <path d="M140 16v38M140 86v38M86 70h38M156 70h38" stroke="#252D35" strokeWidth="1.3" />
            {/* Micro dots */}
            <circle cx="140" cy="70" r="3.6" fill="#FF4655" />
            <circle cx="122" cy="56" r="2.8" fill="#FF4655" opacity="0.7" />
            <circle cx="158" cy="82" r="2.8" fill="#FF4655" opacity="0.7" />
            <circle cx="155" cy="55" r="2.2" fill="#00B9AA" />
            {/* Teal precision brackets */}
            <path d="M118 48h8M118 48v8M162 48h-8M162 48v8M118 92h8M118 92v-8M162 92h-8M162 92v-8" stroke="#00B9AA" strokeWidth="1.8" strokeLinecap="round" />
            {/* Side scale ticks */}
            <path d="M46 46v48M42 54h8M42 70h11M42 86h8M234 46v48M230 54h8M227 70h11M230 86h8" stroke="#CBD2D9" strokeWidth="1.4" strokeLinecap="round" />
          </g>
        );

      case 'switching':
        return (
          <g>
            {/* 3 chained target nodes */}
            <circle cx="64" cy="90" r="14" fill="#252D35" opacity="0.14" />
            <circle cx="64" cy="90" r="7" fill="#252D35" />

            <circle cx="144" cy="44" r="16" fill="#FF4655" opacity="0.14" />
            <circle cx="144" cy="44" r="8.5" fill="#FF4655" />

            <circle cx="218" cy="88" r="17" fill="none" stroke="#00B9AA" strokeWidth="1.8" strokeDasharray="4 3" />
            <circle cx="218" cy="88" r="8" fill="#FF4655" />

            {/* Crisp directional flick arrows */}
            <path d="M77 82L127 53" stroke="#00B9AA" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M119 50l10 2-4 9" fill="none" stroke="#00B9AA" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />

            <path d="M159 53L202 79" stroke="#252D35" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M198 70l5 10-10 1" fill="none" stroke="#252D35" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />

            {/* Hit spark */}
            <path d="M144 21v6M162 29l-4 4M126 29l4 4" stroke="#FF4655" strokeWidth="1.8" strokeLinecap="round" />
          </g>
        );

      case 'reaction':
        return (
          <g>
            {/* Expanding sonar waves */}
            <circle cx="140" cy="70" r="50" fill="none" stroke="#E5E9ED" strokeWidth="1.3" />
            <circle cx="140" cy="70" r="34" fill="none" stroke="#FF4655" strokeWidth="1.4" opacity="0.35" />
            <circle cx="140" cy="70" r="19" fill="#FF4655" />
            {/* Lightning reflex bolt */}
            <path
              d="M143 56L132 72h8l-3 12 11-16h-8l3-12z"
              fill="#FFFFFF"
            />
            {/* Teal lock brackets */}
            <path d="M102 44h-10v10M178 44h10v10M102 96h-10v-10M178 96h10v-10" fill="none" stroke="#00B9AA" strokeWidth="2.2" strokeLinecap="round" />
            {/* Millisecond bar marks */}
            <text x="52" y="74" textAnchor="middle" fontSize="10" fontWeight="700" fontFamily="ui-monospace, monospace" fill="#252D35">
              145ms
            </text>
            <path d="M208 64h26M208 72h18M208 80h22" stroke="#252D35" strokeWidth="2" strokeLinecap="round" opacity="0.45" />
          </g>
        );

      case 'strafe':
        return (
          <g>
            {/* Ground line */}
            <line x1="36" y1="112" x2="244" y2="112" stroke="#CBD2D9" strokeWidth="1.6" />
            {/* Ghost trail left */}
            <g opacity="0.22" fill="#252D35">
              <circle cx="96" cy="48" r="8" />
              <rect x="85" y="59" width="22" height="28" rx="5" />
              <rect x="87" y="88" width="7" height="22" rx="3" />
              <rect x="98" y="88" width="7" height="22" rx="3" />
            </g>
            {/* Ghost trail right */}
            <g opacity="0.16" fill="#00B9AA">
              <circle cx="184" cy="48" r="8" />
              <rect x="173" y="59" width="22" height="28" rx="5" />
              <rect x="175" y="88" width="7" height="22" rx="3" />
              <rect x="186" y="88" width="7" height="22" rx="3" />
            </g>
            {/* Crisp stopped center agent */}
            <circle cx="140" cy="46" r="9" fill="#FF4655" />
            <rect x="128" y="58" width="24" height="30" rx="5" fill="#252D35" />
            <rect x="130" y="89" width="8" height="23" rx="3" fill="#252D35" />
            <rect x="142" y="89" width="8" height="23" rx="3" fill="#252D35" />
            {/* A / D keycaps */}
            <rect x="44" y="62" width="22" height="22" rx="4" fill="#FFFFFF" stroke="#252D35" strokeWidth="1.6" />
            <text x="55" y="77" textAnchor="middle" fontSize="11" fontWeight="800" fontFamily="ui-monospace, monospace" fill="#252D35">A</text>
            <rect x="214" y="62" width="22" height="22" rx="4" fill="#FFFFFF" stroke="#00B9AA" strokeWidth="1.6" />
            <text x="225" y="77" textAnchor="middle" fontSize="11" fontWeight="800" fontFamily="ui-monospace, monospace" fill="#00B9AA">D</text>
            {/* Stop vertical guide */}
            <line x1="140" y1="20" x2="140" y2="32" stroke="#00B9AA" strokeWidth="2.2" strokeLinecap="round" />
          </g>
        );

      case 'tracking':
        return (
          <g>
            {/* Smooth sinusoidal pursuit ribbon */}
            <path
              d="M28 84 C 66 24, 108 118, 152 60 C 186 16, 218 96, 252 54"
              fill="none"
              stroke="#DCE1E6"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <path
              d="M28 84 C 66 24, 108 118, 152 60 C 186 16, 218 96, 252 54"
              fill="none"
              stroke="#00B9AA"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            {/* Trail echoes */}
            <circle cx="118" cy="84" r="5" fill="#FF4655" opacity="0.25" />
            <circle cx="136" cy="76" r="6.5" fill="#FF4655" opacity="0.45" />
            {/* Locked moving orb */}
            <circle cx="154" cy="58" r="10.5" fill="#FF4655" />
            <circle cx="154" cy="58" r="19" fill="none" stroke="#252D35" strokeWidth="1.8" />
            <path d="M154 33v7M154 76v7M129 58h7M172 58h7" stroke="#252D35" strokeWidth="1.8" strokeLinecap="round" />
          </g>
        );

      case 'sniper':
        return (
          <g>
            {/* Outer dark scope frame */}
            <circle cx="140" cy="70" r="52" fill="#252D35" />
            <circle cx="140" cy="70" r="42" fill="#F8FAFC" />
            {/* Zoomed target silhouette */}
            <circle cx="140" cy="64" r="9.5" fill="#252D35" />
            <path d="M120 100c0-13 8-22 20-22s20 9 20 22" fill="#252D35" />
            {/* Scope crosslines */}
            <line x1="98" y1="70" x2="182" y2="70" stroke="#252D35" strokeWidth="1.2" />
            <line x1="140" y1="28" x2="140" y2="112" stroke="#252D35" strokeWidth="1.2" />
            {/* Stadia ticks */}
            <path d="M114 67v6M126 67v6M154 67v6M166 67v6" stroke="#00B9AA" strokeWidth="1.5" />
            {/* Glowing red sniper dot */}
            <circle cx="140" cy="65" r="3.4" fill="#FF4655" stroke="#FFFFFF" strokeWidth="1.2" />
            {/* Outer zoom indicator */}
            <text x="218" y="42" fontSize="9.5" fontWeight="800" fontFamily="ui-monospace, monospace" fill="#00B9AA">
              2.5×
            </text>
            <path d="M56 70h26M198 70h26" stroke="#CBD2D9" strokeWidth="2" strokeLinecap="round" />
          </g>
        );

      case 'headshot':
        return (
          <g>
            {/* Horizontal head-level datum line */}
            <line x1="22" y1="50" x2="258" y2="50" stroke="#FF4655" strokeWidth="1.8" strokeDasharray="5 3" />
            <line x1="28" y1="112" x2="252" y2="112" stroke="#DCE1E6" strokeWidth="1.5" />
            {/* Three agent silhouettes aligned at head height */}
            {[74, 140, 206].map((cx, idx) => (
              <g key={cx}>
                <path
                  d={`M${cx - 17} 112v-28c0-9 7-15 17-15s17 6 17 15v28z`}
                  fill="#252D35"
                  opacity={idx === 1 ? 1 : 0.72}
                />
                <circle
                  cx={cx}
                  cy="50"
                  r="10"
                  fill={idx === 1 ? '#FF4655' : '#252D35'}
                />
                {idx === 1 && (
                  <>
                    <circle cx={cx} cy="50" r="16" fill="none" stroke="#00B9AA" strokeWidth="1.8" />
                    <path d={`M${cx} 28v7M${cx} 65v7`} stroke="#00B9AA" strokeWidth="1.8" strokeLinecap="round" />
                  </>
                )}
                {idx !== 1 && (
                  <circle cx={cx} cy="50" r="3" fill="#FF4655" />
                )}
              </g>
            ))}
          </g>
        );

      case 'iso':
      default:
        return (
          <g>
            {/* Hex duel domain framing */}
            <polygon
              points="140,14 218,44 218,96 140,126 62,96 62,44"
              fill="rgba(124,92,252,0.06)"
              stroke="#7C5CFC"
              strokeWidth="1.8"
            />
            <polygon
              points="140,28 198,50 198,90 140,112 82,90 82,50"
              fill="none"
              stroke="#CBD2D9"
              strokeWidth="1.1"
              strokeDasharray="3 3"
            />
            {/* Translucent energy barriers */}
            <rect x="86" y="42" width="14" height="58" rx="3" fill="rgba(124,92,252,0.2)" stroke="#7C5CFC" strokeWidth="1.4" />
            <rect x="180" y="42" width="14" height="58" rx="3" fill="rgba(124,92,252,0.2)" stroke="#7C5CFC" strokeWidth="1.4" />
            {/* Duelist opponent peeking center */}
            <circle cx="140" cy="52" r="9.5" fill="#FF4655" />
            <path d="M123 98V78c0-9 7-14 17-14s17 5 17 14v20z" fill="#252D35" />
            {/* Mint-teal reticle corners */}
            <path d="M124 38h-6v6M156 38h6v6M124 66h-6v-6M156 66h6v-6" fill="none" stroke="#00B9AA" strokeWidth="2" strokeLinecap="round" />
            {/* Overhead energy orb */}
            <circle cx="140" cy="24" r="4" fill="#7C5CFC" />
          </g>
        );
    }
  };

  return (
    <div
      className={`relative overflow-hidden rounded-xl border bg-[#FAFBFD] ${className}`}
      style={{ borderColor: 'var(--border-main)' }}
    >
      <svg
        viewBox="0 0 280 140"
        className="block h-full w-full"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        {/* Subtle editorial blueprint dot grid */}
        <defs>
          <pattern id={patternId} width="20" height="20" patternUnits="userSpaceOnUse">
            <circle cx="10" cy="10" r="0.8" fill="#D5DBE2" />
          </pattern>
        </defs>
        <rect width="280" height="140" fill="#FFFFFF" />
        <rect width="280" height="140" fill={`url(#${patternId})`} opacity="0.7" />
        {/* Faint diagonal tactical sash */}
        <line x1="210" y1="0" x2="265" y2="140" stroke="rgba(255,70,85,0.08)" strokeWidth="2" />
        <line x1="24" y1="0" x2="62" y2="140" stroke="rgba(0,185,170,0.07)" strokeWidth="1.5" />
        {renderScene()}
      </svg>
    </div>
  );
}
