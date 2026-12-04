import React, { useEffect, useState } from 'react';
import type { CrosshairLines, CrosshairProfile, SniperDotProfile } from '../../core/types';

export interface CrosshairOverlayProps {
  profile: CrosshairProfile;
  sniper?: SniperDotProfile;
  isScoped?: boolean;
  isSniper?: boolean;
  moveErrorNorm?: number; // 0..1
  fireErrorNorm?: number; // 0..1
  hitMarkerKind?: 'none' | 'body' | 'head' | 'kill';
  hitMarkerSeq?: number;
  previewScale?: number; // default 1
}

interface RectSpec {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
  opacity: number;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function buildLineRects(
  prefix: string,
  lines: CrosshairLines,
  options: {
    cx: number;
    cy: number;
    scale: number;
    moveNorm: number;
    fireNorm: number;
    isOuter: boolean;
    fadeTopOnError: boolean;
    overrideFiringOffset: boolean;
  },
): RectSpec[] {
  if (!lines.show || lines.opacity <= 0) return [];
  const { cx, cy, scale, moveNorm, fireNorm, isOuter, fadeTopOnError, overrideFiringOffset } = options;

  const thickness = Math.max(0.5, lines.thickness) * scale;
  const lenH = Math.max(0, lines.lengthH) * scale;
  const lenV = Math.max(0, lines.independentV ? lines.lengthV : lines.lengthH) * scale;

  const moveSpread = lines.movementError ? moveNorm * (isOuter ? 14 : 9) : 0;
  const fireSpread = lines.firingError
    ? fireNorm * (overrideFiringOffset ? (isOuter ? 18 : 12) : isOuter ? 12 : 8)
    : 0;
  const offset = Math.max(0, lines.offset + moveSpread + fireSpread) * scale;

  const halfT = thickness / 2;
  const baseOpacity = clamp01(lines.opacity);
  const topFade =
    fadeTopOnError && fireNorm > 0.08
      ? Math.max(0, 1 - fireNorm * 1.45)
      : 1;

  const rects: RectSpec[] = [];

  if (lenH > 0) {
    // Left arm
    rects.push({
      key: `${prefix}-l`,
      x: cx - offset - lenH,
      y: cy - halfT,
      w: lenH,
      h: thickness,
      opacity: baseOpacity,
    });
    // Right arm
    rects.push({
      key: `${prefix}-r`,
      x: cx + offset,
      y: cy - halfT,
      w: lenH,
      h: thickness,
      opacity: baseOpacity,
    });
  }

  if (lenV > 0) {
    // Top arm (fades on firing error if enabled)
    if (baseOpacity * topFade > 0.01) {
      rects.push({
        key: `${prefix}-t`,
        x: cx - halfT,
        y: cy - offset - lenV,
        w: thickness,
        h: lenV,
        opacity: baseOpacity * topFade,
      });
    }
    // Bottom arm
    rects.push({
      key: `${prefix}-b`,
      x: cx - halfT,
      y: cy + offset,
      w: thickness,
      h: lenV,
      opacity: baseOpacity,
    });
  }

  return rects;
}

export function CrosshairOverlay({
  profile,
  sniper,
  isScoped = false,
  isSniper = false,
  moveErrorNorm = 0,
  fireErrorNorm = 0,
  hitMarkerKind = 'none',
  hitMarkerSeq = 0,
  previewScale = 1,
}: CrosshairOverlayProps): React.ReactElement {
  const [activeHit, setActiveHit] = useState<{
    kind: 'body' | 'head' | 'kill';
    seq: number;
    fading: boolean;
  } | null>(null);

  useEffect(() => {
    if (hitMarkerKind === 'none' || hitMarkerSeq <= 0) return;
    setActiveHit({ kind: hitMarkerKind, seq: hitMarkerSeq, fading: false });

    const fadeTimer = window.setTimeout(() => {
      setActiveHit((prev) => (prev && prev.seq === hitMarkerSeq ? { ...prev, fading: true } : prev));
    }, 36);

    const clearTimer = window.setTimeout(
      () => {
        setActiveHit((prev) => (prev && prev.seq === hitMarkerSeq ? null : prev));
      },
      hitMarkerKind === 'kill' ? 250 : hitMarkerKind === 'head' ? 210 : 165,
    );

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(clearTimer);
    };
  }, [hitMarkerKind, hitMarkerSeq]);

  const scale = Math.max(0.25, previewScale);
  const moveNorm = clamp01(moveErrorNorm);
  const fireNorm = clamp01(fireErrorNorm);

  const svgSize = Math.ceil(140 * Math.max(1, scale));
  const center = svgSize / 2;
  const outlinePad = profile.outline ? Math.max(0.5, profile.outlineThickness) * scale : 0;
  const outlineOpacity = clamp01(profile.outlineOpacity);

  const outerRects = buildLineRects('outer', profile.outer, {
    cx: center,
    cy: center,
    scale,
    moveNorm,
    fireNorm,
    isOuter: true,
    fadeTopOnError: profile.fadeTopOnError,
    overrideFiringOffset: profile.overrideFiringOffset,
  });

  const innerRects = buildLineRects('inner', profile.inner, {
    cx: center,
    cy: center,
    scale,
    moveNorm,
    fireNorm,
    isOuter: false,
    fadeTopOnError: profile.fadeTopOnError,
    overrideFiringOffset: profile.overrideFiringOffset,
  });

  const dotSize = profile.centerDot ? Math.max(1, profile.centerDotThickness) * scale : 0;
  const dotOpacity = clamp01(profile.centerDotOpacity);

  const showSniperScope = isScoped && isSniper;
  const scopeLinesOpacity = clamp01(sniper?.scopeLinesOpacity ?? 0.72);
  const sniperDotShow = sniper?.show ?? true;
  const sniperDotColor = sniper?.color ?? '#FF4655';
  const sniperDotOpacity = clamp01(sniper?.opacity ?? 1);
  const sniperDotRadius = Math.max(1, (sniper?.thickness ?? 2.5) * 0.6) * scale;
  const sniperDotOutline = sniper?.outline ?? true;

  const hitColor =
    activeHit?.kind === 'kill'
      ? '#00E5CE'
      : activeHit?.kind === 'head'
        ? '#FF4655'
        : '#FFFFFF';
  const hitInnerGap = (activeHit?.kind === 'kill' ? 6 : 5) * scale;
  const hitLen = (activeHit?.kind === 'kill' ? 10 : activeHit?.kind === 'head' ? 8.5 : 7) * scale;
  const hitStroke = (activeHit?.kind === 'body' ? 1.75 : 2.15) * scale;

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center overflow-hidden select-none">
      {showSniperScope ? (
        <div className="relative h-full w-full">
          {/* Full black vignette scope mask with optical inner glass rim */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle closest-side at 50% 50%, transparent 0%, transparent 85.2%, rgba(0, 0, 0, 0.25) 85.6%, rgba(255, 255, 255, 0.1) 86.2%, rgba(0, 0, 0, 0.48) 90.2%, rgba(0, 0, 0, 0.96) 93.4%, #000000 95%)',
            }}
          />

          {/* Edge-to-edge scope crosslines */}
          {scopeLinesOpacity > 0 && (
            <>
              <div
                className="absolute left-0 right-0 top-1/2 -translate-y-1/2"
                style={{
                  height: '1px',
                  backgroundColor: `rgba(0, 0, 0, ${scopeLinesOpacity})`,
                }}
              />
              <div
                className="absolute bottom-0 left-1/2 top-0 -translate-x-1/2"
                style={{
                  width: '1px',
                  backgroundColor: `rgba(0, 0, 0, ${scopeLinesOpacity})`,
                }}
              />
              {/* Subtle stadia range ticks */}
              <svg
                className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
                width={200}
                height={200}
                viewBox="0 0 200 200"
              >
                {[-64, -40, -20, 20, 40, 64].map((d) => (
                  <g key={d} stroke={`rgba(0, 0, 0, ${scopeLinesOpacity * 0.85})`} strokeWidth={1}>
                    <line x1={100 + d} y1={97} x2={100 + d} y2={103} />
                    <line x1={97} y1={100 + d} x2={103} y2={100 + d} />
                  </g>
                ))}
              </svg>
            </>
          )}

          {/* Sniper center dot */}
          {sniperDotShow && (
            <svg
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
              width={48}
              height={48}
              viewBox="0 0 48 48"
            >
              {sniperDotOutline && (
                <circle
                  cx={24}
                  cy={24}
                  r={sniperDotRadius + 1.1 * scale}
                  fill="rgba(0, 0, 0, 0.78)"
                  opacity={sniperDotOpacity}
                />
              )}
              <circle
                cx={24}
                cy={24}
                r={sniperDotRadius}
                fill={sniperDotColor}
                opacity={sniperDotOpacity}
              />
              {/* Faint glow halo on bright dot */}
              <circle
                cx={24}
                cy={24}
                r={sniperDotRadius * 2.2}
                fill={sniperDotColor}
                opacity={sniperDotOpacity * 0.16}
              />
            </svg>
          )}
        </div>
      ) : (
        <svg
          width={svgSize}
          height={svgSize}
          viewBox={`0 0 ${svgSize} ${svgSize}`}
          shapeRendering="geometricPrecision"
          className="overflow-visible"
        >
          {/* Outer lines outlines then fills */}
          {profile.outline && outlinePad > 0 && outlineOpacity > 0 && (
            <g fill="#000000">
              {outerRects.map((r) => (
                <rect
                  key={`${r.key}-o`}
                  x={r.x - outlinePad}
                  y={r.y - outlinePad}
                  width={r.w + outlinePad * 2}
                  height={r.h + outlinePad * 2}
                  opacity={outlineOpacity * r.opacity}
                />
              ))}
            </g>
          )}
          <g fill={profile.color}>
            {outerRects.map((r) => (
              <rect
                key={r.key}
                x={r.x}
                y={r.y}
                width={r.w}
                height={r.h}
                opacity={r.opacity}
              />
            ))}
          </g>

          {/* Inner lines outlines then fills */}
          {profile.outline && outlinePad > 0 && outlineOpacity > 0 && (
            <g fill="#000000">
              {innerRects.map((r) => (
                <rect
                  key={`${r.key}-o`}
                  x={r.x - outlinePad}
                  y={r.y - outlinePad}
                  width={r.w + outlinePad * 2}
                  height={r.h + outlinePad * 2}
                  opacity={outlineOpacity * r.opacity}
                />
              ))}
            </g>
          )}
          <g fill={profile.color}>
            {innerRects.map((r) => (
              <rect
                key={r.key}
                x={r.x}
                y={r.y}
                width={r.w}
                height={r.h}
                opacity={r.opacity}
              />
            ))}
          </g>

          {/* Center dot */}
          {profile.centerDot && dotSize > 0 && dotOpacity > 0 && (
            <g>
              {profile.outline && outlinePad > 0 && outlineOpacity > 0 && (
                <rect
                  x={center - dotSize / 2 - outlinePad}
                  y={center - dotSize / 2 - outlinePad}
                  width={dotSize + outlinePad * 2}
                  height={dotSize + outlinePad * 2}
                  fill="#000000"
                  opacity={outlineOpacity * dotOpacity}
                />
              )}
              <rect
                x={center - dotSize / 2}
                y={center - dotSize / 2}
                width={dotSize}
                height={dotSize}
                fill={profile.color}
                opacity={dotOpacity}
              />
            </g>
          )}
        </svg>
      )}

      {/* Animated X hitmarker */}
      {activeHit && (
        <svg
          key={activeHit.seq}
          width={svgSize}
          height={svgSize}
          viewBox={`0 0 ${svgSize} ${svgSize}`}
          className="pointer-events-none absolute left-1/2 top-1/2 overflow-visible"
          style={{
            opacity: activeHit.fading ? 0 : 1,
            transform: `translate(-50%, -50%) scale(${activeHit.fading ? (activeHit.kind === 'kill' ? 1.28 : 1.15) : 0.92})`,
            transition: `opacity ${activeHit.kind === 'kill' ? 200 : 135}ms ease-out, transform ${activeHit.kind === 'kill' ? 200 : 135}ms ease-out`,
          }}
        >
          {/* Subtle dark backing stroke for visibility on bright flash/targets */}
          <g
            stroke="rgba(0, 0, 0, 0.55)"
            strokeWidth={hitStroke + 1.6}
            strokeLinecap="round"
          >
            <line x1={center - hitInnerGap - hitLen} y1={center - hitInnerGap - hitLen} x2={center - hitInnerGap} y2={center - hitInnerGap} />
            <line x1={center + hitInnerGap} y1={center - hitInnerGap} x2={center + hitInnerGap + hitLen} y2={center - hitInnerGap - hitLen} />
            <line x1={center - hitInnerGap - hitLen} y1={center + hitInnerGap + hitLen} x2={center - hitInnerGap} y2={center + hitInnerGap} />
            <line x1={center + hitInnerGap} y1={center + hitInnerGap} x2={center + hitInnerGap + hitLen} y2={center + hitInnerGap + hitLen} />
          </g>
          <g
            stroke={hitColor}
            strokeWidth={hitStroke}
            strokeLinecap="round"
          >
            <line x1={center - hitInnerGap - hitLen} y1={center - hitInnerGap - hitLen} x2={center - hitInnerGap} y2={center - hitInnerGap} />
            <line x1={center + hitInnerGap} y1={center - hitInnerGap} x2={center + hitInnerGap + hitLen} y2={center - hitInnerGap - hitLen} />
            <line x1={center - hitInnerGap - hitLen} y1={center + hitInnerGap + hitLen} x2={center - hitInnerGap} y2={center + hitInnerGap} />
            <line x1={center + hitInnerGap} y1={center + hitInnerGap} x2={center + hitInnerGap + hitLen} y2={center + hitInnerGap + hitLen} />
          </g>
          {activeHit.kind === 'kill' && (
            <circle
              cx={center}
              cy={center}
              r={(hitInnerGap + hitLen) * 1.05}
              fill="none"
              stroke="#00E5CE"
              strokeWidth={1.1 * scale}
              opacity={0.45}
            />
          )}
        </svg>
      )}
    </div>
  );
}
