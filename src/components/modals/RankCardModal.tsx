import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Play } from 'lucide-react';
import { ModalShell } from '../common/ModalShell';
import { localizeScenarioName } from '../../core/catalogI18n';
import { GAME_PRESETS } from '../../core/defaults';
import { tr } from '../../core/i18n';
import {
  BENCHMARK_TIER_ORDER,
  computeAimRankProfile,
  evaluateBenchmarkLadder,
  RANK_TIERS,
  type AimRankProfile,
  type BenchmarkRankTierId,
  type PillarScoreSummary,
} from '../../core/rankCard';
import { calcCmPer360, calcEdpi, getActiveSens, getYawForGame } from '../../core/sensitivity';
import type { AppLanguage, AppSettings, RunTelemetry, ScenarioConfig } from '../../core/types';

export interface RankCardModalProps {
  open: boolean;
  history: RunTelemetry[];
  scenarios: ScenarioConfig[];
  settings: AppSettings;
  onClose: () => void;
  onPlayScenario: (scenarioId: string) => void;
  onStartBenchmarkScenario?: (scenarioId: string) => void;
  initialTab?: 'overview' | 'benchmarks';
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

const FONT_STACK = '"Inter", "PingFang SC", "Microsoft YaHei", system-ui, -apple-system, sans-serif';
const MONO_STACK = '"JetBrains Mono", "SF Mono", ui-monospace, Menlo, Consolas, monospace';

function pick(lang: AppLanguage, zh: string, en: string): string {
  return lang === 'en-US' ? en : zh;
}

function tierName(lang: AppLanguage, tier: { nameZh: string; nameEn: string }): string {
  return lang === 'en-US' ? tier.nameEn : tier.nameZh;
}

function pillarName(lang: AppLanguage, p: PillarScoreSummary): string {
  return lang === 'en-US' ? p.meta.labelEn : p.meta.labelZh;
}

const CJK_DETECT_RE = /[\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;

const V6_COMBAT_EN_NAMES: Record<string, string> = {
  'val-entry-dash': 'Entry Dash 180° Clearing',
  'val-spray-transfer': 'Dual-Target Spray Transfer',
  'val-double-swing': 'Double-Swing Trade Duel',
  'val-audio-hold': 'Audio Cue Walk/Run Hold',
  'val-smoke-edge': 'Smoke-Edge Fade Reaction',
};

function formatBestRunScenario(
  lang: AppLanguage,
  p: PillarScoreSummary,
  scenarioById: ReadonlyMap<string, ScenarioConfig>,
): string {
  const rawName = p.bestRunScenarioName ?? '';
  const sid = p.bestRunScenarioId ?? '';
  if (lang !== 'en-US') {
    return (sid ? scenarioById.get(sid)?.name : undefined) ?? rawName;
  }
  if (sid) {
    const fromProp = scenarioById.get(sid)?.name;
    if (fromProp && !CJK_DETECT_RE.test(fromProp)) return fromProp;
    if (V6_COMBAT_EN_NAMES[sid]) return V6_COMBAT_EN_NAMES[sid];
    const localized = localizeScenarioName(sid, rawName, 'en-US');
    if (localized && !CJK_DETECT_RE.test(localized)) return localized;
  }
  return CJK_DETECT_RE.test(rawName) ? (sid || 'Custom Drill') : rawName;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function dateStamp(d = new Date()): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Vertex of the n-th axis (clockwise from top) of a regular hexagon. */
function hexPoint(cx: number, cy: number, radius: number, axis: number): [number, number] {
  const angle = -Math.PI / 2 + (axis * Math.PI) / 3;
  return [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius];
}

function hexPoints(cx: number, cy: number, radius: number): string {
  return Array.from({ length: 6 }, (_, i) => hexPoint(cx, cy, radius, i).join(',')).join(' ');
}

function scorePolygon(cx: number, cy: number, maxR: number, pillars: PillarScoreSummary[]): string {
  return pillars
    .map((p, i) => hexPoint(cx, cy, (Math.max(0, Math.min(100, p.score)) / 100) * maxR, i).join(','))
    .join(' ');
}

interface PlayerMeta {
  gameShort: string;
  sens: number;
  dpi: number;
  edpi: number;
  cm360: number;
  mouse: string;
}

function getPlayerMeta(settings: AppSettings): PlayerMeta {
  const game = settings.game;
  const sens = getActiveSens(game);
  const dpi = game.dpi;
  const yaw = getYawForGame(game.activeGame, game.customYaw);
  return {
    gameShort: GAME_PRESETS[game.activeGame].shortName,
    sens,
    dpi,
    edpi: calcEdpi(sens, dpi),
    cm360: calcCmPer360(sens, dpi, yaw),
    mouse: (settings.peripherals?.mouse ?? '').trim(),
  };
}

function formatSensValue(sens: number): string {
  return sens >= 10 ? sens.toFixed(1) : sens.toFixed(sens >= 1 ? 2 : 3);
}

function pointsToNext(profile: AimRankProfile): number {
  return profile.nextTier ? Math.max(1, profile.nextTier.minScore - profile.overallScore) : 0;
}

function buildSummaryText(
  lang: AppLanguage,
  profile: AimRankProfile,
  meta: PlayerMeta,
): string {
  const lines: string[] = [];
  lines.push(`**OpenAim · ${tr(lang, 'rank.title')}** (${dateStamp()})`);
  lines.push(
    `${pick(lang, '综合段位', 'Overall')}: ${tierName(lang, profile.overallTier)} · ${profile.overallScore}/100 · ${profile.ratedPillars}/6 ${pick(lang, '维已评级', 'pillars rated')}`,
  );
  if (profile.nextTier) {
    lines.push(
      `${pick(lang, '距离', 'To')} ${tierName(lang, profile.nextTier)}: ${profile.progressToNextPct}% (${pick(lang, `还差 ${pointsToNext(profile)} 分`, `${pointsToNext(profile)} pts to go`)})`,
    );
  }
  lines.push('');
  for (const p of profile.pillars) {
    const body =
      p.runCount > 0
        ? `${p.score}/100 · ${tierName(lang, p.tier)} · ${p.runCount} ${pick(lang, '局', 'runs')}`
        : pick(lang, '未测试', 'Unrated');
    lines.push(`- ${pillarName(lang, p)}: ${body}`);
  }
  lines.push('');
  lines.push(
    `${pick(lang, '命中率', 'Accuracy')} ${profile.avgAccuracyPct.toFixed(1)}% · ${pick(lang, '反应', 'Reaction')} ${Math.round(profile.avgReactionMs)}ms · ${pick(lang, '路径效率', 'Efficiency')} ${profile.avgEfficiencyPct.toFixed(0)}% · ${pick(lang, '击杀', 'Kills')} ${profile.totalKills} · ${pick(lang, '总局数', 'Runs')} ${profile.totalRuns}`,
  );
  const gear = [
    `${meta.gameShort} ${formatSensValue(meta.sens)}`,
    `${meta.dpi} DPI`,
    `eDPI ${Math.round(meta.edpi)}`,
    `${meta.cm360.toFixed(1)} cm/360°`,
  ];
  if (meta.mouse) gear.push(meta.mouse);
  lines.push(gear.join(' · '));
  lines.push('OpenAim · Open-Source Web Aim Lab');
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Canvas share card (1200x675 logical, rendered at 2x)
// ---------------------------------------------------------------------------

const CARD_W = 1200;
const CARD_H = 675;
const CARD_SCALE = 2;

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function hexPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const [x, y] = hexPoint(cx, cy, r, i);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function withAlpha(hex: string, alpha: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

function drawShareCard(
  canvas: HTMLCanvasElement,
  lang: AppLanguage,
  profile: AimRankProfile,
  meta: PlayerMeta,
): void {
  canvas.width = CARD_W * CARD_SCALE;
  canvas.height = CARD_H * CARD_SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.scale(CARD_SCALE, CARD_SCALE);
  ctx.textBaseline = 'alphabetic';

  const tierColor = profile.overallTier.colorHex;

  // Background
  const bg = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
  bg.addColorStop(0, '#070B14');
  bg.addColorStop(0.55, '#0F172A');
  bg.addColorStop(1, '#0B1020');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // Subtle grid
  ctx.strokeStyle = 'rgba(148,163,184,0.05)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= CARD_W; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, CARD_H);
    ctx.stroke();
  }
  for (let y = 0; y <= CARD_H; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(CARD_W, y);
    ctx.stroke();
  }

  // Diagonal accent glow
  ctx.save();
  const glow = ctx.createLinearGradient(0, CARD_H, CARD_W, 0);
  glow.addColorStop(0, withAlpha(tierColor, 0));
  glow.addColorStop(0.5, withAlpha(tierColor, 0.16));
  glow.addColorStop(1, withAlpha(tierColor, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.moveTo(CARD_W * 0.38, CARD_H);
  ctx.lineTo(CARD_W * 0.62, CARD_H);
  ctx.lineTo(CARD_W * 0.98, 0);
  ctx.lineTo(CARD_W * 0.74, 0);
  ctx.closePath();
  ctx.fill();
  const radial = ctx.createRadialGradient(150, 200, 10, 150, 200, 320);
  radial.addColorStop(0, withAlpha(tierColor, 0.22));
  radial.addColorStop(1, withAlpha(tierColor, 0));
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, 560, 560);
  ctx.restore();

  // Border
  roundRectPath(ctx, 10, 10, CARD_W - 20, CARD_H - 20, 20);
  ctx.strokeStyle = withAlpha(tierColor, 0.6);
  ctx.lineWidth = 2;
  ctx.stroke();

  // Header: brand badge + title + date
  roundRectPath(ctx, 40, 34, 112, 30, 8);
  ctx.fillStyle = '#FF4655';
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 17px ${FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.fillText('OpenAim', 96, 55);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(226,232,240,0.85)';
  ctx.font = `600 15px ${FONT_STACK}`;
  ctx.fillText(tr(lang, 'rank.title').toUpperCase(), 168, 55);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(148,163,184,0.9)';
  ctx.font = `500 15px ${MONO_STACK}`;
  ctx.fillText(dateStamp(), CARD_W - 40, 55);
  ctx.textAlign = 'left';

  // Overall emblem
  const emX = 112;
  const emY = 178;
  hexPath(ctx, emX, emY, 66);
  ctx.save();
  ctx.shadowColor = tierColor;
  ctx.shadowBlur = 28;
  const emFill = ctx.createLinearGradient(emX, emY - 66, emX, emY + 66);
  emFill.addColorStop(0, withAlpha(tierColor, 0.38));
  emFill.addColorStop(1, withAlpha(tierColor, 0.08));
  ctx.fillStyle = emFill;
  ctx.fill();
  ctx.restore();
  hexPath(ctx, emX, emY, 66);
  ctx.strokeStyle = tierColor;
  ctx.lineWidth = 3;
  ctx.stroke();
  hexPath(ctx, emX, emY, 52);
  ctx.strokeStyle = withAlpha(tierColor, 0.4);
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${profile.overallTier.badgeText.length > 2 ? 32 : 42}px ${FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(profile.overallTier.badgeText, emX, emY + 2);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  // Tier name / score
  const tx = 205;
  ctx.fillStyle = tierColor;
  ctx.font = `800 28px ${FONT_STACK}`;
  ctx.fillText(tierName(lang, profile.overallTier), tx, 148);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 64px ${MONO_STACK}`;
  ctx.fillText(String(profile.overallScore), tx, 212);
  const scoreW = ctx.measureText(String(profile.overallScore)).width;
  ctx.fillStyle = 'rgba(148,163,184,0.9)';
  ctx.font = `600 22px ${MONO_STACK}`;
  ctx.fillText('/ 100', tx + scoreW + 8, 212);
  ctx.fillStyle = 'rgba(203,213,225,0.9)';
  ctx.font = `500 15px ${FONT_STACK}`;
  ctx.fillText(
    `${profile.ratedPillars}/6 ${pick(lang, '维已评级', 'pillars rated')}`,
    tx,
    238,
  );

  // Progress bar
  const barX = 40;
  const barY = 292;
  const barW = 350;
  ctx.fillStyle = 'rgba(203,213,225,0.9)';
  ctx.font = `600 14px ${FONT_STACK}`;
  const progressLabel = profile.nextTier
    ? `${pick(lang, '距', 'To')} ${tierName(lang, profile.nextTier)} · ${pick(lang, `还差 ${pointsToNext(profile)} 分`, `${pointsToNext(profile)} pts to go`)}`
    : pick(lang, '已达最高段位', 'Top tier reached');
  ctx.fillText(progressLabel, barX, barY - 10);
  ctx.textAlign = 'right';
  ctx.fillStyle = tierColor;
  ctx.font = `700 14px ${MONO_STACK}`;
  ctx.fillText(`${profile.progressToNextPct}%`, barX + barW, barY - 10);
  ctx.textAlign = 'left';
  roundRectPath(ctx, barX, barY, barW, 10, 5);
  ctx.fillStyle = 'rgba(148,163,184,0.18)';
  ctx.fill();
  const fillW = Math.max(profile.progressToNextPct > 0 ? 10 : 0, (barW * profile.progressToNextPct) / 100);
  if (fillW > 0) {
    roundRectPath(ctx, barX, barY, fillW, 10, 5);
    const pg = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    pg.addColorStop(0, withAlpha(tierColor, 0.65));
    pg.addColorStop(1, tierColor);
    ctx.fillStyle = pg;
    ctx.fill();
  }

  // KPI rows
  const kpis: Array<[string, string]> = [
    [pick(lang, '平均命中率', 'Avg Accuracy'), `${profile.avgAccuracyPct.toFixed(1)}%`],
    [
      pick(lang, '平均反应', 'Avg Reaction'),
      profile.avgReactionMs > 0 ? `${Math.round(profile.avgReactionMs)} ms` : '—',
    ],
    [
      pick(lang, '路径效率', 'Path Efficiency'),
      profile.avgEfficiencyPct > 0 ? `${profile.avgEfficiencyPct.toFixed(0)}%` : '—',
    ],
    [pick(lang, '总击杀', 'Total Kills'), profile.totalKills.toLocaleString('en-US')],
    [pick(lang, '总局数', 'Total Runs'), profile.totalRuns.toLocaleString('en-US')],
  ];
  kpis.forEach(([label, value], i) => {
    const y = 360 + i * 40;
    roundRectPath(ctx, 40, y - 24, 350, 32, 8);
    ctx.fillStyle = 'rgba(30,41,59,0.55)';
    ctx.fill();
    ctx.fillStyle = 'rgba(148,163,184,0.95)';
    ctx.font = `500 15px ${FONT_STACK}`;
    ctx.fillText(label, 54, y - 3);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#F8FAFC';
    ctx.font = `700 17px ${MONO_STACK}`;
    ctx.fillText(value, 376, y - 3);
    ctx.textAlign = 'left';
  });

  // Radar
  const rcx = 645;
  const rcy = 330;
  const rR = 150;
  [25, 50, 75, 100].forEach((lvl) => {
    hexPath(ctx, rcx, rcy, (lvl / 100) * rR);
    ctx.strokeStyle = lvl === 100 ? 'rgba(148,163,184,0.5)' : 'rgba(148,163,184,0.22)';
    ctx.lineWidth = lvl === 100 ? 1.5 : 1;
    ctx.stroke();
  });
  for (let i = 0; i < 6; i++) {
    const [x, y] = hexPoint(rcx, rcy, rR, i);
    ctx.beginPath();
    ctx.moveTo(rcx, rcy);
    ctx.lineTo(x, y);
    ctx.strokeStyle = 'rgba(148,163,184,0.2)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.save();
  ctx.shadowColor = tierColor;
  ctx.shadowBlur = 18;
  ctx.beginPath();
  profile.pillars.forEach((p, i) => {
    const [x, y] = hexPoint(rcx, rcy, (Math.max(0, p.score) / 100) * rR, i);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  const rf = ctx.createRadialGradient(rcx, rcy, 0, rcx, rcy, rR);
  rf.addColorStop(0, withAlpha(tierColor, 0.55));
  rf.addColorStop(1, withAlpha(tierColor, 0.18));
  ctx.fillStyle = rf;
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  profile.pillars.forEach((p, i) => {
    const [x, y] = hexPoint(rcx, rcy, (Math.max(0, p.score) / 100) * rR, i);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.strokeStyle = tierColor;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  profile.pillars.forEach((p, i) => {
    const [x, y] = hexPoint(rcx, rcy, (Math.max(0, p.score) / 100) * rR, i);
    ctx.beginPath();
    ctx.arc(x, y, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = p.meta.colorHex;
    ctx.fill();
    ctx.strokeStyle = '#0B1020';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const [lx, ly] = hexPoint(rcx, rcy, rR + 26, i);
    ctx.textAlign = i === 0 || i === 3 ? 'center' : i < 3 ? 'left' : 'right';
    const dx = i === 1 || i === 2 ? 4 : i === 4 || i === 5 ? -4 : 0;
    ctx.fillStyle = 'rgba(226,232,240,0.95)';
    ctx.font = `700 15px ${FONT_STACK}`;
    ctx.fillText(pillarName(lang, p), lx + dx, ly + (i === 3 ? 12 : i === 0 ? -4 : 0));
    ctx.fillStyle = p.runCount > 0 ? p.meta.colorHex : 'rgba(100,116,139,0.9)';
    ctx.font = `700 14px ${MONO_STACK}`;
    ctx.fillText(p.runCount > 0 ? String(p.score) : '—', lx + dx, ly + 17 + (i === 3 ? 12 : i === 0 ? -4 : 0));
  });
  ctx.textAlign = 'left';

  // Pillar bars (right column)
  const px = 880;
  const pw = 280;
  profile.pillars.forEach((p, i) => {
    const y = 120 + i * 68;
    roundRectPath(ctx, px - 12, y - 24, pw + 24, 58, 10);
    ctx.fillStyle = 'rgba(30,41,59,0.5)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px + 4, y - 4, 5, 0, Math.PI * 2);
    ctx.fillStyle = p.meta.colorHex;
    ctx.fill();
    ctx.fillStyle = '#F1F5F9';
    ctx.font = `700 16px ${FONT_STACK}`;
    ctx.fillText(pillarName(lang, p), px + 16, y + 1);
    // tier label
    const label = p.runCount > 0 ? tierName(lang, p.tier) : pick(lang, '未测试', 'Unrated');
    ctx.textAlign = 'right';
    ctx.fillStyle = p.runCount > 0 ? p.tier.colorHex : 'rgba(100,116,139,0.95)';
    ctx.font = `700 14px ${FONT_STACK}`;
    ctx.fillText(label, px + pw - 52, y + 1);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = `800 16px ${MONO_STACK}`;
    ctx.fillText(p.runCount > 0 ? String(p.score) : '—', px + pw, y + 1);
    ctx.textAlign = 'left';
    // bar
    roundRectPath(ctx, px, y + 12, pw, 8, 4);
    ctx.fillStyle = 'rgba(148,163,184,0.18)';
    ctx.fill();
    if (p.runCount > 0 && p.score > 0) {
      const w = Math.max(8, (pw * p.score) / 100);
      roundRectPath(ctx, px, y + 12, w, 8, 4);
      const g = ctx.createLinearGradient(px, 0, px + pw, 0);
      g.addColorStop(0, withAlpha(p.meta.colorHex, 0.6));
      g.addColorStop(1, p.meta.colorHex);
      ctx.fillStyle = g;
      ctx.fill();
    }
  });

  // Footer
  ctx.beginPath();
  ctx.moveTo(40, 595);
  ctx.lineTo(CARD_W - 40, 595);
  ctx.strokeStyle = 'rgba(148,163,184,0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();
  const gear = [
    `${meta.gameShort} ${formatSensValue(meta.sens)}`,
    `${meta.dpi} DPI`,
    `eDPI ${Math.round(meta.edpi)}`,
    `${meta.cm360.toFixed(1)} cm/360°`,
  ];
  if (meta.mouse) gear.push(meta.mouse);
  ctx.fillStyle = 'rgba(226,232,240,0.9)';
  ctx.font = `600 16px ${FONT_STACK}`;
  ctx.fillText(gear.join('  ·  '), 40, 628);
  ctx.fillStyle = 'rgba(148,163,184,0.85)';
  ctx.font = `500 13px ${FONT_STACK}`;
  ctx.fillText(
    `${profile.totalRuns} ${pick(lang, '局', 'runs')} · ${profile.totalMinutes} ${pick(lang, '分钟', 'min')}`,
    40,
    650,
  );
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(148,163,184,0.9)';
  ctx.font = `600 14px ${FONT_STACK}`;
  ctx.fillText('OpenAim · Open-Source Web Aim Lab', CARD_W - 40, 640);
  ctx.textAlign = 'left';
}

function downloadShareCard(
  lang: AppLanguage,
  profile: AimRankProfile,
  meta: PlayerMeta,
): void {
  const canvas = document.createElement('canvas');
  drawShareCard(canvas, lang, profile, meta);
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `openaim-rank-card-${dateStamp()}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  }, 'image/png');
}

// ---------------------------------------------------------------------------
// UI
// ---------------------------------------------------------------------------

function TierBadge({
  text,
  color,
  glow,
  size = 88,
}: {
  text: string;
  color: string;
  glow: string;
  size?: number;
}): React.ReactElement {
  const r = size / 2 - 4;
  const c = size / 2;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      aria-hidden="true"
      style={{ filter: `drop-shadow(0 0 12px ${glow})`, flexShrink: 0 }}
    >
      <defs>
        <linearGradient id="rank-badge-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.45" />
          <stop offset="100%" stopColor={color} stopOpacity="0.08" />
        </linearGradient>
      </defs>
      <polygon points={hexPoints(c, c, r)} fill="url(#rank-badge-fill)" stroke={color} strokeWidth="3" />
      <polygon points={hexPoints(c, c, r * 0.78)} fill="none" stroke={color} strokeOpacity="0.4" />
      <text
        x={c}
        y={c}
        textAnchor="middle"
        dominantBaseline="central"
        fill="#FFFFFF"
        fontWeight={800}
        fontSize={text.length > 2 ? 24 : 32}
        fontFamily={FONT_STACK}
      >
        {text}
      </text>
    </svg>
  );
}

function RadarChart({
  lang,
  profile,
  hoverId,
  onHover,
}: {
  lang: AppLanguage;
  profile: AimRankProfile;
  hoverId: string | null;
  onHover: (id: string | null) => void;
}): React.ReactElement {
  const W = 400;
  const H = 340;
  const cx = W / 2;
  const cy = H / 2 + 4;
  const R = 112;
  const color = profile.overallTier.colorHex;
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="h-auto w-full"
      role="img"
      aria-label={tr(lang, 'rank.title')}
    >
      <defs>
        <radialGradient id="rank-radar-fill" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={color} stopOpacity="0.6" />
          <stop offset="100%" stopColor={color} stopOpacity="0.18" />
        </radialGradient>
        <filter id="rank-radar-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="5" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      {[25, 50, 75, 100].map((lvl) => (
        <g key={lvl}>
          <polygon
            points={hexPoints(cx, cy, (lvl / 100) * R)}
            fill="none"
            stroke="rgba(148,163,184,0.5)"
            strokeOpacity={lvl === 100 ? 0.9 : 0.45}
            strokeWidth={lvl === 100 ? 1.4 : 1}
          />
          <text
            x={cx + 3}
            y={cy - (lvl / 100) * R + 10}
            fontSize="8"
            fill="rgba(148,163,184,0.7)"
            fontFamily={MONO_STACK}
          >
            {lvl}
          </text>
        </g>
      ))}
      {profile.pillars.map((p, i) => {
        const [x, y] = hexPoint(cx, cy, R, i);
        return (
          <line
            key={p.meta.id}
            x1={cx}
            y1={cy}
            x2={x}
            y2={y}
            stroke="rgba(148,163,184,0.35)"
            strokeWidth="1"
          />
        );
      })}
      <polygon
        points={scorePolygon(cx, cy, R, profile.pillars)}
        fill="url(#rank-radar-fill)"
        stroke={color}
        strokeWidth="2.4"
        strokeLinejoin="round"
        filter="url(#rank-radar-glow)"
      />
      {profile.pillars.map((p, i) => {
        const [x, y] = hexPoint(cx, cy, (Math.max(0, p.score) / 100) * R, i);
        const [lx, ly] = hexPoint(cx, cy, R + 24, i);
        const active = hoverId === p.meta.id;
        const anchor = i === 0 || i === 3 ? 'middle' : i < 3 ? 'start' : 'end';
        const dx = i === 1 || i === 2 ? -6 : i === 4 || i === 5 ? 6 : 0;
        const dy = i === 0 ? -6 : i === 3 ? 12 : 0;
        return (
          <g
            key={p.meta.id}
            onMouseEnter={() => onHover(p.meta.id)}
            onMouseLeave={() => onHover(null)}
            style={{ cursor: 'default' }}
          >
            <circle cx={x} cy={y} r={14} fill="transparent" />
            <circle
              cx={x}
              cy={y}
              r={active ? 7 : 4.5}
              fill={p.meta.colorHex}
              stroke="#0F172A"
              strokeWidth="1.5"
              style={{ transition: 'r 120ms ease' }}
            />
            <text
              x={lx + dx}
              y={ly + dy}
              textAnchor={anchor}
              fontSize="12"
              fontWeight={700}
              fill={active ? '#FFFFFF' : 'rgba(226,232,240,0.92)'}
              fontFamily={FONT_STACK}
            >
              {pillarName(lang, p)}
            </text>
            <text
              x={lx + dx}
              y={ly + dy + 14}
              textAnchor={anchor}
              fontSize="12"
              fontWeight={700}
              fill={p.runCount > 0 ? p.meta.colorHex : 'rgba(100,116,139,0.9)'}
              fontFamily={MONO_STACK}
            >
              {p.runCount > 0 ? p.score : '—'}
            </text>
            <title>
              {`${pillarName(lang, p)}: ${p.runCount > 0 ? `${p.score} / 100` : pick(lang, '未测试', 'Unrated')}`}
            </title>
          </g>
        );
      })}
    </svg>
  );
}

function Chip({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium"
      style={{
        borderColor: 'rgba(148,163,184,0.28)',
        backgroundColor: 'rgba(30,41,59,0.6)',
        color: 'rgba(226,232,240,0.92)',
      }}
    >
      {children}
    </span>
  );
}

function benchmarkTierShortLabel(lang: AppLanguage, tid: BenchmarkRankTierId): string {
  const tier = RANK_TIERS.find((t) => t.id === tid);
  if (!tier) return tid;
  if (lang === 'en-US') {
    switch (tid) {
      case 'bronze':
        return 'BRZ';
      case 'silver':
        return 'SLV';
      case 'gold':
        return 'GLD';
      case 'platinum':
        return 'PLT';
      case 'diamond':
        return 'DIA';
      case 'ascendant':
        return 'ASC';
      case 'immortal':
        return 'IMM';
      case 'radiant':
        return 'RAD';
    }
  }
  return tier.nameZh;
}

function RankCardModalInner({
  open,
  history,
  scenarios,
  settings,
  onClose,
  onPlayScenario,
  onStartBenchmarkScenario,
  initialTab = 'overview',
}: RankCardModalProps): React.ReactElement | null {
  const lang: AppLanguage = settings.display.language;
  const profile = useMemo(() => computeAimRankProfile(history, scenarios), [history, scenarios]);
  const ladder = useMemo(() => evaluateBenchmarkLadder(history), [history]);
  const meta = useMemo(() => getPlayerMeta(settings), [settings]);
  const [activeTab, setActiveTab] = useState<'overview' | 'benchmarks'>(initialTab);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<number | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, open]);

  useEffect(
    () => () => {
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    },
    [],
  );

  const scenarioIds = useMemo(() => new Set(scenarios.map((s) => s.id)), [scenarios]);
  const scenarioById = useMemo(() => new Map(scenarios.map((s) => [s.id, s])), [scenarios]);

  const drills = profile.weakestPillars.map((p) => {
    const id = p.meta.recommendedIds.find((rid) => scenarioIds.has(rid)) ?? null;
    return { pillar: p, scenario: id ? scenarioById.get(id)! : null };
  });

  const handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(buildSummaryText(lang, profile, meta));
      setCopied(true);
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const tierColor = profile.overallTier.colorHex;
  const totalMinutes = profile.totalMinutes;

  const footer = (
    <div className="flex flex-wrap items-center justify-end gap-2.5">
      <button
        type="button"
        onClick={() => downloadShareCard(lang, profile, meta)}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-opacity hover:opacity-90"
        style={{ backgroundColor: 'var(--accent-red)', color: 'var(--on-accent)' }}
      >
        <Download className="h-3.5 w-3.5" />
        {tr(lang, 'rank.exportPng')}
      </button>
      <button
        type="button"
        onClick={() => void handleCopy()}
        className="inline-flex min-w-[8.5rem] cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors"
        style={{
          borderColor: 'var(--border-main)',
          backgroundColor: 'var(--bg-panel)',
          color: copied ? '#10B981' : 'var(--text-primary)',
        }}
      >
        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        {copied ? pick(lang, '已复制!', 'Copied!') : tr(lang, 'rank.copySummary')}
      </button>
      <button
        type="button"
        onClick={onClose}
        className="cursor-pointer rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors"
        style={{
          borderColor: 'var(--border-main)',
          backgroundColor: 'var(--bg-panel)',
          color: 'var(--text-secondary)',
        }}
      >
        {tr(lang, 'rank.close')}
      </button>
    </div>
  );

  const launchBenchmark = (scenarioId: string): void => {
    const fn = onStartBenchmarkScenario ?? onPlayScenario;
    fn(scenarioId);
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      lang={lang}
      darkHeader
      eyebrow={tr(lang, 'rank.eyebrow')}
      title={tr(lang, 'rank.title')}
      subtitle={tr(lang, 'rank.subtitle')}
      maxWidthClass="max-w-5xl"
      bodyClassName="p-4 sm:p-5"
      footer={footer}
    >
      <div className="flex flex-col gap-4">
        {/* Segmented Tab Switcher: Overview & Radar vs 6-Pillar Benchmarks */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label={pick(lang, '段位卡视图切换', 'Rank card view switcher')}
            className="inline-flex rounded-xl border p-1"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-main)',
            }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'overview'}
              onClick={() => setActiveTab('overview')}
              className="cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors"
              style={
                activeTab === 'overview'
                  ? {
                      backgroundColor: 'var(--bg-dark)',
                      color: '#FFFFFF',
                    }
                  : {
                      backgroundColor: 'transparent',
                      color: 'var(--text-secondary)',
                    }
              }
            >
              {pick(lang, '段位总览与雷达图', 'Overview & Radar')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'benchmarks'}
              data-testid="rank-tab-benchmarks"
              onClick={() => setActiveTab('benchmarks')}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors"
              style={
                activeTab === 'benchmarks'
                  ? {
                      backgroundColor: 'var(--bg-dark)',
                      color: '#FFFFFF',
                    }
                  : {
                      backgroundColor: 'transparent',
                      color: 'var(--text-secondary)',
                    }
              }
            >
              <span>{pick(lang, '六维晋级考核表', '6-Pillar Benchmarks')}</span>
              <span
                className="rounded-full px-1.5 py-0.5 text-[10px] font-extrabold"
                style={{
                  fontFamily: MONO_STACK,
                  backgroundColor:
                    activeTab === 'benchmarks'
                      ? 'rgba(45, 212, 191, 0.22)'
                      : 'var(--bg-card)',
                  color: activeTab === 'benchmarks' ? '#5EEAD4' : 'var(--text-muted)',
                }}
              >
                {ladder.completedDrills}/{ladder.totalDrills}
              </span>
            </button>
          </div>

          {activeTab === 'benchmarks' && (
            <div className="flex flex-wrap items-center gap-2 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              <span>
                {pick(lang, '考核综合评级:', 'Benchmark Rank:')}{' '}
                <strong style={{ color: ladder.overallTier.colorHex }}>
                  {tierName(lang, ladder.overallTier)}
                </strong>
              </span>
              <span>·</span>
              <span style={{ fontFamily: MONO_STACK }}>
                {pick(
                  lang,
                  `已达青铜线 ${ladder.rankedDrills}/${ladder.totalDrills} 项 (${ladder.completionPct}% 已测)`,
                  `Bronze+ ${ladder.rankedDrills}/${ladder.totalDrills} (${ladder.completionPct}% tested)`,
                )}
              </span>
            </div>
          )}
        </div>

        {activeTab === 'overview' ? (
          <>
            {/* Hero banner */}
        <section
          className="relative overflow-hidden rounded-xl border p-4 sm:p-5"
          style={{
            background: 'linear-gradient(135deg, #070B14 0%, #0F172A 55%, #111B2E 100%)',
            borderColor: tierColor,
            boxShadow: `0 0 0 1px ${tierColor}33, 0 0 28px ${profile.overallTier.glowHex}`,
          }}
        >
          <div
            className="pointer-events-none absolute -left-16 -top-16 h-56 w-56 rounded-full"
            style={{ background: `radial-gradient(circle, ${profile.overallTier.glowHex}, transparent 70%)` }}
          />
          <div className="relative flex flex-wrap items-center gap-x-5 gap-y-3">
            <TierBadge text={profile.overallTier.badgeText} color={tierColor} glow={profile.overallTier.glowHex} />
            <div className="min-w-[10rem]">
              <div className="text-2xl font-extrabold leading-tight" style={{ color: tierColor }}>
                {tierName(lang, profile.overallTier)}
              </div>
              <div className="mt-0.5 flex items-baseline gap-1.5 text-white">
                <span className="text-4xl font-extrabold" style={{ fontFamily: MONO_STACK }}>
                  {profile.overallScore}
                </span>
                <span className="text-sm text-slate-400" style={{ fontFamily: MONO_STACK }}>
                  / 100
                </span>
              </div>
              <div className="mt-1">
                <Chip>
                  {profile.ratedPillars} / 6 {pick(lang, '维已评级', 'pillars rated')}
                </Chip>
              </div>
            </div>
            <div className="min-w-[14rem] flex-1">
              <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-300">
                <span>
                  {profile.nextTier
                    ? `${pick(lang, '距', 'To')} ${tierName(lang, profile.nextTier)} · ${pick(lang, `还差 ${pointsToNext(profile)} 分`, `${pointsToNext(profile)} pts to go`)}`
                    : profile.ratedPillars > 0
                      ? pick(lang, '已达最高段位', 'Top tier reached')
                      : tr(lang, 'rank.noDataHint')}
                </span>
                {profile.nextTier && (
                  <span style={{ color: tierColor, fontFamily: MONO_STACK }}>{profile.progressToNextPct}%</span>
                )}
              </div>
              <div className="h-2.5 overflow-hidden rounded-full" style={{ backgroundColor: 'rgba(148,163,184,0.18)' }}>
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${profile.progressToNextPct}%`,
                    background: `linear-gradient(90deg, ${tierColor}99, ${tierColor})`,
                  }}
                />
              </div>
            </div>
          </div>
          <div className="relative mt-3.5 flex flex-wrap gap-1.5">
            <Chip>{meta.gameShort}</Chip>
            <Chip>
              {pick(lang, '灵敏度', 'Sens')} {formatSensValue(meta.sens)}
            </Chip>
            <Chip>{meta.dpi} DPI</Chip>
            <Chip>eDPI {Math.round(meta.edpi)}</Chip>
            <Chip>{meta.cm360.toFixed(1)} cm/360°</Chip>
            {meta.mouse && <Chip>🖱 {meta.mouse}</Chip>}
            <Chip>
              {profile.totalRuns} {pick(lang, '局', 'runs')}
            </Chip>
            <Chip>
              {totalMinutes} {pick(lang, '分钟', 'min')}
            </Chip>
            <Chip>
              {profile.totalKills.toLocaleString('en-US')} {pick(lang, '击杀', 'kills')}
            </Chip>
          </div>
        </section>

        {/* Radar + pillar cards */}
        <section className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <div
            className="flex items-center justify-center rounded-xl border p-2"
            style={{
              background: 'linear-gradient(160deg, #0B1020, #111827)',
              borderColor: 'rgba(148,163,184,0.2)',
            }}
          >
            <RadarChart lang={lang} profile={profile} hoverId={hoverId} onHover={setHoverId} />
          </div>

          <div className="flex flex-col gap-2">
            {profile.pillars.map((p) => {
              const rated = p.runCount > 0;
              const active = hoverId === p.meta.id;
              return (
                <div
                  key={p.meta.id}
                  onMouseEnter={() => setHoverId(p.meta.id)}
                  onMouseLeave={() => setHoverId(null)}
                  className="rounded-lg border px-3 py-2 transition-colors"
                  style={{
                    backgroundColor: 'var(--bg-card)',
                    borderColor: active ? p.meta.colorHex : 'var(--border-main)',
                    opacity: rated ? 1 : 0.7,
                  }}
                >
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: p.meta.colorHex }} />
                    <span className="text-[13px] font-bold" style={{ color: 'var(--text-primary)' }}>
                      {pillarName(lang, p)}
                    </span>
                    <span
                      className="rounded px-1.5 py-px text-[10px] font-bold"
                      style={{
                        color: rated ? '#FFFFFF' : 'var(--text-secondary)',
                        backgroundColor: rated ? p.tier.colorHex : 'transparent',
                        border: rated ? 'none' : '1px dashed var(--border-main)',
                      }}
                    >
                      {rated ? tierName(lang, p.tier) : pick(lang, '未测试', 'Unrated')}
                    </span>
                    <span
                      className="ml-auto text-[13px] font-bold"
                      style={{ color: 'var(--text-primary)', fontFamily: MONO_STACK }}
                    >
                      {rated ? p.score : '—'}
                      <span className="text-[10px] font-normal" style={{ color: 'var(--text-secondary)' }}>
                        {' '}
                        / 100
                      </span>
                    </span>
                  </div>
                  <div
                    className="mt-1.5 h-1.5 overflow-hidden rounded-full"
                    style={{ backgroundColor: 'var(--border-main)' }}
                  >
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${rated ? p.score : 0}%`, backgroundColor: p.meta.colorHex }}
                    />
                  </div>
                  <div
                    className="mt-1 flex items-center justify-between gap-2 text-[10.5px]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <span className="truncate">
                      {rated
                        ? `${pick(lang, '最佳', 'Best')}: ${formatBestRunScenario(lang, p, scenarioById)} · ${p.bestRunScore?.toLocaleString('en-US')}`
                        : pick(lang, '尚无该维度成绩', 'No runs yet')}
                    </span>
                    <span className="shrink-0">
                      {p.runCount} {pick(lang, '局', 'runs')}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Weakest pillars */}
        <section
          className="rounded-xl border p-3.5"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-main)' }}
        >
          <div className="mb-2.5 text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
            {tr(lang, 'rank.weakestTitle')}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {drills.map(({ pillar, scenario }) => (
              <div
                key={pillar.meta.id}
                className="flex items-center gap-2 rounded-lg border px-2.5 py-2"
                style={{ borderColor: 'var(--border-main)', backgroundColor: 'var(--bg-panel)' }}
              >
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: pillar.meta.colorHex }} />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                    {pillarName(lang, pillar)}
                    <span className="ml-1.5 font-normal" style={{ color: 'var(--text-secondary)', fontFamily: MONO_STACK }}>
                      {pillar.runCount > 0 ? pillar.score : '—'}
                    </span>
                  </div>
                  <div className="truncate text-[10.5px]" style={{ color: 'var(--text-secondary)' }}>
                    {scenario ? scenario.name : '—'}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!scenario}
                  onClick={() => scenario && onPlayScenario(scenario.id)}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                  style={{ backgroundColor: pillar.meta.colorHex }}
                >
                  <Play className="h-3 w-3" fill="currentColor" />
                  {tr(lang, 'rank.practiceNow')}
                </button>
              </div>
            ))}
          </div>
        </section>
          </>
        ) : (
          /* Voltaic-Style 6-Pillar Benchmark Ladder (12 Canonical Drills) */
          <div className="flex flex-col gap-3" data-testid="rank-benchmark-ladder">
            {/* Benchmark Summary Header Card */}
            <section
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3"
              style={{
                background: 'linear-gradient(135deg, #070B14 0%, #0F172A 65%, #111B2E 100%)',
                borderColor: `${ladder.overallTier.colorHex}88`,
              }}
            >
              <div className="flex items-center gap-3">
                <TierBadge
                  text={ladder.overallTier.badgeText}
                  color={ladder.overallTier.colorHex}
                  glow={ladder.overallTier.glowHex}
                  size={56}
                />
                <div>
                  <div className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                    {pick(lang, '六维标准考核段位', '6-PILLAR BENCHMARK LADDER')}
                  </div>
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span
                      className="text-lg font-extrabold"
                      style={{ color: ladder.overallTier.colorHex }}
                    >
                      {tierName(lang, ladder.overallTier)}
                    </span>
                    <span className="text-xs text-slate-300" style={{ fontFamily: MONO_STACK }}>
                      {ladder.completedDrills} / {ladder.totalDrills}{' '}
                      {pick(lang, '项已完成', 'drills completed')}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {BENCHMARK_TIER_ORDER.map((tid) => {
                  const tInfo = RANK_TIERS.find((t) => t.id === tid)!;
                  return (
                    <span
                      key={tid}
                      className="rounded border px-2 py-0.5 text-[10px] font-bold"
                      style={{
                        borderColor: `${tInfo.colorHex}66`,
                        backgroundColor: `${tInfo.colorHex}18`,
                        color: tInfo.colorHex,
                      }}
                    >
                      {tierName(lang, tInfo)}
                    </span>
                  );
                })}
              </div>
            </section>

            {/* 6 Pillar Groups x 2 Canonical Drills = 12 Rows */}
            <div className="grid grid-cols-1 gap-3">
              {ladder.pillars.map((pGroup) => (
                <section
                  key={pGroup.pillar}
                  className="overflow-hidden rounded-xl border"
                  style={{
                    backgroundColor: 'var(--bg-card)',
                    borderColor: 'var(--border-main)',
                  }}
                >
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-main)',
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: pGroup.meta.colorHex }}
                      />
                      <span className="text-xs font-extrabold" style={{ color: 'var(--text-primary)' }}>
                        {lang === 'en-US' ? pGroup.meta.labelEn : pGroup.meta.labelZh}
                      </span>
                      <span
                        className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                        style={{
                          backgroundColor:
                            pGroup.completedDrills > 0 ? pGroup.tier.colorHex : 'transparent',
                          color: pGroup.completedDrills > 0 ? '#FFFFFF' : 'var(--text-muted)',
                          border:
                            pGroup.completedDrills > 0 ? 'none' : '1px dashed var(--border-strong)',
                        }}
                      >
                        {pGroup.completedDrills > 0
                          ? tierName(lang, pGroup.tier)
                          : pick(lang, '未定级', 'Unranked')}
                      </span>
                    </div>
                    <span
                      className="text-[10.5px] font-semibold"
                      style={{ color: 'var(--text-muted)', fontFamily: MONO_STACK }}
                    >
                      {pGroup.completedDrills}/2 {pick(lang, '已测', 'tested')}
                    </span>
                  </div>

                  <div className="divide-y" style={{ borderColor: 'var(--border-main)' }}>
                    {pGroup.drills.map((d) => {
                      const localizedScen = scenarioById.get(d.spec.scenarioId);
                      const displayName =
                        lang === 'en-US'
                          ? d.spec.nameEn
                          : (localizedScen?.name ?? d.spec.nameZh);
                      const hasRun = d.runCount > 0;
                      const achievedOrderIdx =
                        d.achievedBenchmarkTier !== null
                          ? BENCHMARK_TIER_ORDER.indexOf(d.achievedBenchmarkTier)
                          : -1;

                      return (
                        <div
                          key={d.spec.scenarioId}
                          className="flex flex-col gap-2 px-3.5 py-2.5 lg:flex-row lg:items-center lg:justify-between"
                        >
                          {/* Drill title, PB, current tier & delta */}
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className="truncate text-xs font-bold"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                {displayName}
                              </span>
                              <span
                                className="rounded border px-1.5 py-0.5 text-[9.5px] font-semibold"
                                style={{
                                  borderColor: 'var(--border-main)',
                                  color: 'var(--text-muted)',
                                  fontFamily: MONO_STACK,
                                }}
                              >
                                {d.spec.durationSec}s
                              </span>
                              <span
                                className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                                style={{
                                  backgroundColor: hasRun
                                    ? `${d.currentTier.colorHex}22`
                                    : 'var(--bg-subtle)',
                                  color: hasRun ? d.currentTier.colorHex : 'var(--text-muted)',
                                  border: `1px solid ${hasRun ? `${d.currentTier.colorHex}66` : 'var(--border-main)'}`,
                                }}
                              >
                                {tierName(lang, d.currentTier)}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                              <span style={{ color: 'var(--text-secondary)' }}>
                                PB:{' '}
                                <strong
                                  style={{
                                    color: 'var(--text-primary)',
                                    fontFamily: MONO_STACK,
                                  }}
                                >
                                  {hasRun ? d.pbScore.toLocaleString('en-US') : '—'}
                                </strong>
                              </span>
                              <span style={{ color: 'var(--text-muted)' }}>·</span>
                              {d.nextTier && d.nextThreshold !== null ? (
                                <span style={{ color: 'var(--text-secondary)' }}>
                                  {pick(
                                    lang,
                                    `距 ${tierName(lang, d.nextTier)} (${d.nextThreshold.toLocaleString('en-US')}) 还差 `,
                                    `To ${tierName(lang, d.nextTier)} (${d.nextThreshold.toLocaleString('en-US')}): `,
                                  )}
                                  <strong
                                    style={{
                                      color: d.nextTier.colorHex,
                                      fontFamily: MONO_STACK,
                                    }}
                                  >
                                    +{d.deltaPointsNeeded.toLocaleString('en-US')}
                                  </strong>
                                </span>
                              ) : (
                                <span className="font-bold text-amber-400">
                                  {pick(lang, '已通关赋能线!', 'Radiant Threshold Cleared!')}
                                </span>
                              )}
                            </div>

                            {/* Progress bar toward next tier */}
                            <div
                              className="h-1.5 w-full max-w-md overflow-hidden rounded-full"
                              style={{ backgroundColor: 'var(--bg-subtle)' }}
                            >
                              <div
                                className="h-full rounded-full transition-all duration-300"
                                style={{
                                  width: `${d.progressToNextPct}%`,
                                  backgroundColor:
                                    d.nextTier?.colorHex ?? d.currentTier.colorHex,
                                }}
                              />
                            </div>
                          </div>

                          {/* 8-Tier Threshold Ladder + Play CTA */}
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="grid grid-cols-4 gap-1 sm:grid-cols-8">
                              {BENCHMARK_TIER_ORDER.map((tid, idx) => {
                                const tInfo = RANK_TIERS.find((t) => t.id === tid)!;
                                const cleared = achievedOrderIdx >= idx;
                                const isNext = achievedOrderIdx + 1 === idx;
                                return (
                                  <div
                                    key={tid}
                                    className="flex min-w-[48px] flex-col items-center rounded border px-1.5 py-0.5 text-center"
                                    style={
                                      cleared
                                        ? {
                                            backgroundColor: `${tInfo.colorHex}20`,
                                            borderColor: tInfo.colorHex,
                                            color: tInfo.colorHex,
                                          }
                                        : isNext
                                          ? {
                                              backgroundColor: 'var(--bg-panel)',
                                              borderColor: `${tInfo.colorHex}88`,
                                              color: 'var(--text-primary)',
                                            }
                                          : {
                                              backgroundColor: 'var(--bg-panel)',
                                              borderColor: 'var(--border-main)',
                                              color: 'var(--text-muted)',
                                              opacity: 0.72,
                                            }
                                    }
                                  >
                                    <span className="text-[8.5px] font-bold leading-tight">
                                      {benchmarkTierShortLabel(lang, tid)}
                                    </span>
                                    <span
                                      className="text-[9.5px] font-extrabold leading-tight"
                                      style={{ fontFamily: MONO_STACK }}
                                    >
                                      {d.spec.thresholds[tid]}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>

                            <button
                              type="button"
                              data-testid={`benchmark-play-${d.spec.scenarioId}`}
                              disabled={!scenarioIds.has(d.spec.scenarioId) && !onStartBenchmarkScenario}
                              onClick={() => launchBenchmark(d.spec.scenarioId)}
                              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                              style={{ backgroundColor: pGroup.meta.colorHex }}
                            >
                              <Play className="h-3 w-3" fill="currentColor" />
                              <span>{pick(lang, '去考核', 'Play')}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
}

export function RankCardModal(props: RankCardModalProps): React.ReactElement | null {
  if (!props.open) return null;
  return <RankCardModalInner {...props} />;
}
