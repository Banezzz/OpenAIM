import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Keyboard, AlertTriangle } from 'lucide-react';
import { GAME_PRESETS, WEAPON_SPECS } from '../../../core/defaults';
import { tr } from '../../../core/i18n';
import { formatKeyCode } from '../../../core/keyLabels';
import {
  calcCmPer360,
  calcEdpi,
  computeActualFov,
  getActiveSens,
  getYawForGame,
} from '../../../core/sensitivity';
import {
  ALL_SCOPE_MODE_OPTIONS,
  getScopeModeOption,
  type ScopeInputMode,
} from '../../../core/sniperScope';
import type {
  AppLanguage,
  AppSettings,
  ControlSettings,
  GameConfig,
  GameId,
  Keybinds,
  TrainingSettings,
  WeaponId,
} from '../../../core/types';
import { SegmentGroup, SettingsCard, SliderRow, ToggleRow } from './settingsUi';

const GAME_ORDER: GameId[] = ['valorant', 'cs2', 'apex', 'delta', 'ow2', 'custom'];
const WEAPON_ORDER: WeaponId[] = [
  'vandal',
  'phantom',
  'guardian',
  'stinger',
  'sheriff',
  'marshal',
  'operator',
  'odin',
];
const DPI_CHIPS = [400, 800, 1600, 3200];
const DURATION_PRESETS = [15, 30, 45, 60, 90];
const COUNTDOWN_PRESETS = [0, 1, 2, 3];
const METRONOME_BPM_PRESETS = [90, 110, 130, 150];

const WEAPON_CATEGORY_LABELS: Record<string, string> = {
  rifle: '步枪',
  smg: '冲锋枪',
  pistol: '手枪',
  sniper: '狙击枪',
  lmg: '机枪',
};

const KEYBIND_ROWS: Array<{ key: keyof Keybinds; label: string; group: string }> = [
  { key: 'forward', label: '向前移动', group: '移动' },
  { key: 'backward', label: '向后移动', group: '移动' },
  { key: 'left', label: '向左横移', group: '移动' },
  { key: 'right', label: '向右横移', group: '移动' },
  { key: 'walk', label: '静步', group: '移动' },
  { key: 'crouch', label: '下蹲', group: '移动' },
  { key: 'jump', label: '跳跃', group: '移动' },
  { key: 'primary', label: '主武器', group: '武器' },
  { key: 'secondary', label: '副武器', group: '武器' },
  { key: 'melee', label: '近战刀具', group: '武器' },
  { key: 'lastWeapon', label: '切回上次武器', group: '武器' },
  { key: 'inspect', label: '检视武器', group: '武器' },
  { key: 'reload', label: '换弹', group: '武器' },
  { key: 'restart', label: '快速重开本局', group: '训练' },
];

export function GameTab({
  game,
  aspectRatio,
  onChange,
  onOpenConverter,
}: {
  game: GameConfig;
  aspectRatio: AppSettings['display']['aspectRatio'];
  onChange: (next: GameConfig) => void;
  onOpenConverter: () => void;
}): React.ReactElement {
  const activeSens = getActiveSens(game);
  const yaw = getYawForGame(game.activeGame, game.customYaw);
  const cm360 = calcCmPer360(activeSens, game.dpi, yaw);
  const edpi = calcEdpi(activeSens, game.dpi);
  const fov = computeActualFov(game.activeGame, aspectRatio, game.customHfov, 1);

  const setActiveSens = (val: number) => {
    const safe = Number.isFinite(val) ? Math.max(0.001, Math.min(50, val)) : activeSens;
    onChange({
      ...game,
      sensByGame: {
        ...game.sensByGame,
        [game.activeGame]: safe,
      },
    });
  };

  return (
    <div className="space-y-4">
      <SettingsCard
        title="游戏预设"
        right={
          <button
            type="button"
            onClick={onOpenConverter}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[var(--accent-teal-soft)] text-[var(--accent-teal)] hover:brightness-95 cursor-pointer transition"
          >
            <span>灵敏度计算器</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        }
      >
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {GAME_ORDER.map((id) => {
            const preset = GAME_PRESETS[id];
            const active = game.activeGame === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChange({ ...game, activeGame: id })}
                className={`text-left px-3 py-2.5 rounded-xl border transition cursor-pointer ${
                  active
                    ? 'bg-[var(--bg-dark)] text-white border-[#00B9AA] ring-1 ring-[#00B9AA]/40'
                    : 'bg-[var(--bg-panel)] text-[var(--text-primary)] border-[var(--border-main)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`text-[10px] font-bold tracking-wider uppercase ${
                      active ? 'text-[#2DD4BF]' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {preset.shortName}
                  </span>
                  {preset.badge ? (
                    <span
                      className={`text-[9px] font-semibold px-1.5 py-0.5 rounded ${
                        active
                          ? 'bg-[#00B9AA]/20 text-[#2DD4BF]'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {preset.badge}
                    </span>
                  ) : null}
                </div>
                <div className="mt-0.5 text-xs font-bold">{preset.name}</div>
                <div
                  className={`mt-1 text-[10px] font-mono-num ${
                    active ? 'text-white/60' : 'text-[var(--text-muted)]'
                  }`}
                >
                  Sens {(game.sensByGame[id] ?? preset.defaultSens).toFixed(3)} · YAW{' '}
                  {getYawForGame(id, game.customYaw).toFixed(4)}
                </div>
              </button>
            );
          })}
        </div>

        {/* Live Telemetry Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2">
          <div className="px-3 py-2 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-main)]">
            <div className="text-[10px] text-[var(--text-muted)] uppercase">cm/360°</div>
            <div className="text-sm font-bold font-mono-num text-[var(--text-primary)]">
              {cm360.toFixed(1)} cm
            </div>
          </div>
          <div className="px-3 py-2 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-main)]">
            <div className="text-[10px] text-[var(--text-muted)] uppercase">eDPI</div>
            <div className="text-sm font-bold font-mono-num text-[var(--text-primary)]">
              {Math.round(edpi)}
            </div>
          </div>
          <div className="px-3 py-2 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-main)]">
            <div className="text-[10px] text-[var(--text-muted)] uppercase">YAW</div>
            <div className="text-sm font-bold font-mono-num text-[var(--text-primary)]">
              {yaw.toFixed(4)}°
            </div>
          </div>
          <div className="px-3 py-2 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-main)]">
            <div className="text-[10px] text-[var(--text-muted)] uppercase">HFOV / VFOV</div>
            <div className="text-sm font-bold font-mono-num text-[var(--text-primary)]">
              {fov.hfov.toFixed(1)}° / {fov.vfov.toFixed(1)}°
            </div>
          </div>
        </div>
      </SettingsCard>

      <SettingsCard title="灵敏度与鼠标 DPI">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--text-secondary)]">
              {game.separateXY ? '水平灵敏度（X 轴）' : '基础灵敏度'}（{GAME_PRESETS[game.activeGame].name}）
            </label>
            <input
              type="number"
              step="0.001"
              min="0.001"
              max="50"
              value={activeSens}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v > 0) setActiveSens(v);
              }}
              className="w-full px-3 py-2 text-base font-bold font-mono-num rounded-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-red)]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--text-secondary)]">鼠标 DPI</label>
            <input
              type="number"
              step="50"
              min="50"
              max="32000"
              value={game.dpi}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 50) {
                  onChange({ ...game, dpi: Math.min(32000, Math.round(v)) });
                }
              }}
              className="w-full px-3 py-2 text-base font-bold font-mono-num rounded-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-teal)]"
            />
            <div className="flex gap-1.5">
              {DPI_CHIPS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onChange({ ...game, dpi: d })}
                  className={`flex-1 py-0.5 text-[10px] font-mono-num font-semibold rounded border cursor-pointer ${
                    game.dpi === d
                      ? 'bg-[var(--bg-dark)] text-white border-[var(--bg-dark)]'
                      : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-transparent hover:border-[var(--border-strong)]'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="pt-2 border-t border-[var(--border-main)] space-y-2">
          <ToggleRow
            label="独立 X / Y 轴灵敏度"
            description="开启后垂直灵敏度 = 水平灵敏度 × 比例系数，常用于 4:3 拉伸手感补偿"
            checked={game.separateXY}
            onChange={(checked) => onChange({ ...game, separateXY: checked })}
            compact
          />
          {game.separateXY ? (
            <div className="p-3 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-main)]">
              <SliderRow
                label={`Y 轴比例系数（实际垂直：${(activeSens * game.sensYRatio).toFixed(3)}）`}
                value={game.sensYRatio}
                min={0.5}
                max={1.8}
                step={0.01}
                displayValue={`${game.sensYRatio.toFixed(2)}×`}
                onChange={(v) => onChange({ ...game, sensYRatio: v })}
              />
            </div>
          ) : null}
        </div>

        {game.activeGame === 'custom' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[var(--border-main)]">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                自定义 YAW（°/count）
              </label>
              <input
                type="number"
                step="0.0005"
                min="0.0005"
                max="1"
                value={game.customYaw}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v) && v >= 0.0005) {
                    onChange({ ...game, customYaw: Math.min(1, v) });
                  }
                }}
                className="w-full px-3 py-2 text-xs font-bold font-mono-num rounded-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] text-[var(--text-primary)]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                自定义基准 HFOV（16:9，60°–135°）
              </label>
              <input
                type="number"
                step="0.5"
                min="60"
                max="135"
                value={game.customHfov}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) {
                    onChange({ ...game, customHfov: Math.max(60, Math.min(135, v)) });
                  }
                }}
                className="w-full px-3 py-2 text-xs font-bold font-mono-num rounded-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] text-[var(--text-primary)]"
              />
            </div>
          </div>
        ) : null}
      </SettingsCard>

      <SettingsCard title="武器与开镜倍率">
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[var(--text-secondary)]">默认主武器</label>
          <select
            value={game.weapon}
            onChange={(e) => onChange({ ...game, weapon: e.target.value as WeaponId })}
            className="w-full px-3 py-2 text-xs font-semibold rounded-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-red)]"
          >
            {WEAPON_ORDER.map((id) => {
              const w = WEAPON_SPECS[id];
              return (
                <option key={id} value={id}>
                  [{WEAPON_CATEGORY_LABELS[w.category] ?? w.category}] {w.name}（头 {w.headDamage} / 身{' '}
                  {w.bodyDamage} · 射速 {Math.round(60000 / w.fireRateMs)} RPM）
                </option>
              );
            })}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
          <SliderRow
            label="开镜 ADS 灵敏度倍率"
            value={game.adsMultiplier}
            min={0.2}
            max={2.0}
            step={0.01}
            displayValue={`${game.adsMultiplier.toFixed(2)}×`}
            onChange={(v) => onChange({ ...game, adsMultiplier: v })}
          />
          <SliderRow
            label="狙击镜灵敏度倍率"
            value={game.sniperMultiplier}
            min={0.2}
            max={2.0}
            step={0.01}
            displayValue={`${game.sniperMultiplier.toFixed(2)}×`}
            onChange={(v) => onChange({ ...game, sniperMultiplier: v })}
          />
        </div>

        <div className="pt-2 border-t border-[var(--border-main)]">
          <ToggleRow
            label="启用 Raw Input（原始鼠标输入）"
            description="使用 unadjustedMovement 请求绕过系统鼠标加速曲线（需浏览器支持）"
            checked={game.useRawInput}
            onChange={(checked) => onChange({ ...game, useRawInput: checked })}
            compact
          />
        </div>
      </SettingsCard>
    </div>
  );
}

export function ControlsTab({
  lang = 'zh-CN',
  controls,
  onChange,
  onCapturingChange,
}: {
  lang?: AppLanguage;
  controls: ControlSettings;
  onChange: (next: ControlSettings) => void;
  onCapturingChange: (capturing: boolean) => void;
}): React.ReactElement {
  const isEn = lang === 'en-US';
  const activeScopeMeta = getScopeModeOption(controls.adsMode);
  const [capturingKey, setCapturingKey] = useState<keyof Keybinds | null>(null);

  useEffect(() => {
    onCapturingChange(capturingKey !== null);
    return () => onCapturingChange(false);
  }, [capturingKey, onCapturingChange]);

  useEffect(() => {
    if (!capturingKey) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setCapturingKey(null);
        return;
      }
      if (e.code === 'Backspace') {
        onChange({
          ...controls,
          keybinds: {
            ...controls.keybinds,
            [capturingKey]: '',
          },
        });
        setCapturingKey(null);
        return;
      }
      onChange({
        ...controls,
        keybinds: {
          ...controls.keybinds,
          [capturingKey]: e.code,
        },
      });
      setCapturingKey(null);
    };
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', handleKeyDown, { capture: true });
  }, [capturingKey, controls, onChange]);

  const duplicateCodes = useMemo(() => {
    const counts = new Map<string, number>();
    for (const val of Object.values(controls.keybinds)) {
      if (!val) continue;
      counts.set(val, (counts.get(val) ?? 0) + 1);
    }
    const dups = new Set<string>();
    for (const [code, cnt] of counts.entries()) {
      if (cnt > 1) dups.add(code);
    }
    return dups;
  }, [controls.keybinds]);

  return (
    <div className="space-y-4">
      <SettingsCard title="鼠标轴向与按键触发方式">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 divide-y sm:divide-y-0 divide-[var(--border-main)]">
          <ToggleRow
            label="反转 X 轴（水平）"
            checked={controls.invertX}
            onChange={(checked) => onChange({ ...controls, invertX: checked })}
            compact
          />
          <ToggleRow
            label="反转 Y 轴（垂直）"
            checked={controls.invertY}
            onChange={(checked) => onChange({ ...controls, invertY: checked })}
            compact
          />
        </div>

        <div className="space-y-3 pt-2 border-t border-[var(--border-main)]">
          <div className="flex flex-col gap-2 p-3 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-main)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                {isEn ? 'Sniper / ADS Scope Mode' : '狙击 / 开镜 ADS 模式'}
              </span>
              <SegmentGroup<ScopeInputMode>
                value={controls.adsMode}
                onChange={(v) => onChange({ ...controls, adsMode: v })}
                options={ALL_SCOPE_MODE_OPTIONS.map((opt) => ({
                  value: opt.value,
                  label: isEn ? opt.labelEn : opt.labelZh,
                }))}
              />
            </div>
            <p className="text-[11px] leading-snug text-[var(--text-muted)]">
              {isEn ? activeScopeMeta.descEn : activeScopeMeta.descZh}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex items-center justify-between sm:flex-col sm:items-start gap-2 p-2.5 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-main)]">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                {isEn ? 'Crouch Mode' : '下蹲模式'}
              </span>
              <SegmentGroup
                value={controls.crouchMode}
                onChange={(v) => onChange({ ...controls, crouchMode: v })}
                options={[
                  { value: 'hold', label: isEn ? 'Hold' : '长按' },
                  { value: 'toggle', label: isEn ? 'Toggle' : '切换' },
                ]}
              />
            </div>
            <div className="flex items-center justify-between sm:flex-col sm:items-start gap-2 p-2.5 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-main)]">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                {isEn ? 'Walk Mode' : '静步模式'}
              </span>
              <SegmentGroup
                value={controls.walkMode}
                onChange={(v) => onChange({ ...controls, walkMode: v })}
                options={[
                  { value: 'hold', label: isEn ? 'Hold' : '长按' },
                  { value: 'toggle', label: isEn ? 'Toggle' : '切换' },
                ]}
              />
            </div>
          </div>
        </div>
      </SettingsCard>

      <SettingsCard
        title="自定义键位绑定"
        right={
          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
            <Keyboard className="w-3.5 h-3.5" />
            点击键帽录入 · ESC 取消 · Backspace 清除
          </span>
        }
      >
        {duplicateCodes.size > 0 ? (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs bg-amber-500/10 border border-amber-500/35 text-[var(--accent-amber)]">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>检测到重复按键绑定，高亮项在实际训练中可能相互冲突。</span>
          </div>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {KEYBIND_ROWS.map((row) => {
            const code = controls.keybinds[row.key];
            const isCapturing = capturingKey === row.key;
            const isDup = code !== '' && duplicateCodes.has(code);
            return (
              <div
                key={row.key}
                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border transition ${
                  isCapturing
                    ? 'bg-[var(--accent-red-soft)] border-[var(--accent-red)]'
                    : isDup
                      ? 'bg-amber-500/5 border-amber-500/45'
                      : 'bg-[var(--bg-panel)] border-[var(--border-main)]'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">{row.label}</div>
                  <div className="text-[10px] text-[var(--text-muted)]">{row.group}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setCapturingKey(isCapturing ? null : row.key)}
                  className={`min-w-[88px] px-2.5 py-1.5 rounded-md text-xs font-mono-num font-bold border transition cursor-pointer ${
                    isCapturing
                      ? 'bg-[var(--accent-red)] text-white border-[var(--accent-red)] animate-pulse'
                      : code
                        ? 'bg-[var(--bg-card)] text-[var(--text-primary)] border-[var(--border-strong)] shadow-[0_1px_0_var(--border-strong)] hover:border-[var(--accent-red)]'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-muted)] border-dashed border-[var(--border-strong)]'
                  }`}
                >
                  {isCapturing ? '请按键...' : formatKeyCode(code)}
                </button>
              </div>
            );
          })}
        </div>
      </SettingsCard>
    </div>
  );
}

export function TrainingTab({
  lang,
  training,
  onChange,
}: {
  lang?: AppLanguage;
  training: TrainingSettings;
  onChange: (next: TrainingSettings) => void;
}): React.ReactElement {
  const effectiveLang: AppLanguage =
    lang ??
    (typeof document !== 'undefined' && document.documentElement.lang === 'en-US'
      ? 'en-US'
      : 'zh-CN');
  const isEn = effectiveLang === 'en-US';

  return (
    <div className="space-y-4">
      <SettingsCard title={isEn ? 'Duration & Start Flow' : '时长与开局倒计时'}>
        <div className="space-y-3">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--text-secondary)]">
                {isEn ? 'Default Run Duration' : '默认单局时长'}
              </span>
              <span className="font-mono-num font-bold text-[var(--text-primary)]">
                {training.freeplayMode
                  ? isEn
                    ? 'Infinite (Freeplay)'
                    : '无限（自由练习）'
                  : isEn
                    ? `${training.defaultDurationSec} sec`
                    : `${training.defaultDurationSec} 秒`}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {DURATION_PRESETS.map((sec) => {
                const active = !training.freeplayMode && training.defaultDurationSec === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    disabled={training.freeplayMode}
                    onClick={() => onChange({ ...training, defaultDurationSec: sec })}
                    className={`px-3 py-1.5 text-xs font-mono-num font-semibold rounded-lg border transition cursor-pointer disabled:opacity-45 ${
                      active
                        ? 'bg-[var(--bg-dark)] text-white border-[var(--bg-dark)]'
                        : 'bg-[var(--bg-panel)] text-[var(--text-secondary)] border-[var(--border-main)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {sec}s
                  </button>
                );
              })}
            </div>
            <input
              type="range"
              className="ms-slider"
              min={10}
              max={180}
              step={5}
              disabled={training.freeplayMode}
              value={training.defaultDurationSec}
              onChange={(e) => onChange({ ...training, defaultDurationSec: Number(e.target.value) })}
            />
          </div>

          <div className="pt-2 border-t border-[var(--border-main)]">
            <ToggleRow
              label={tr(effectiveLang, 'settings.clickToStart')}
              description={tr(effectiveLang, 'settings.clickToStartDesc')}
              checked={training.clickToStart ?? true}
              onChange={(checked) => onChange({ ...training, clickToStart: checked })}
            />
          </div>

          <div className="pt-2 border-t border-[var(--border-main)] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--text-secondary)]">
                {isEn ? 'Classic Countdown Fallback' : '开局倒计时（跟枪/走廊或关闭启动球时生效）'}
              </span>
            </div>
            <div className="flex gap-2">
              {COUNTDOWN_PRESETS.map((sec) => {
                const active = training.countdownSec === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => onChange({ ...training, countdownSec: sec })}
                    className={`flex-1 py-2 text-xs font-mono-num font-semibold rounded-lg border transition cursor-pointer ${
                      active
                        ? 'bg-[var(--bg-dark)] text-white border-[var(--bg-dark)]'
                        : 'bg-[var(--bg-panel)] text-[var(--text-secondary)] border-[var(--border-main)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {sec === 0 ? (isEn ? '0s (Instant)' : '0s（立即）') : `${sec}s`}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </SettingsCard>

      <SettingsCard title="视觉反馈与全局规则">
        <div className="divide-y divide-[var(--border-main)]">
          <ToggleRow
            label="显示子弹曳光弹道"
            description="开火时绘制从枪口飞向落点的曳光轨迹，便于观察跑打扩散"
            checked={training.showTracers}
            onChange={(checked) => onChange({ ...training, showTracers: checked })}
          />
          <ToggleRow
            label="命中准星反馈（Hitmarker）"
            description="命中身体、爆头或击杀时在准星四周短暂弹出对应颜色标记"
            checked={training.showHitFeedback}
            onChange={(checked) => onChange({ ...training, showHitFeedback: checked })}
          />
          <ToggleRow
            label="击杀碎裂粒子特效"
            description="击破目标时生成轻量 3D 碎裂粒子，关闭可略微提升极低配设备帧率"
            checked={training.showKillParticles}
            onChange={(checked) => onChange({ ...training, showKillParticles: checked })}
          />
          <ToggleRow
            label="全局「仅爆头有效」覆盖"
            description="强制所有人形机器人项目仅计算头部命中伤害，强化头线纪律"
            checked={training.headshotOnlyOverride}
            onChange={(checked) => onChange({ ...training, headshotOnlyOverride: checked })}
          />
          <ToggleRow
            label="自由练习（无限时长）"
            description="关闭倒计时自动结算，适合热身放松或自定义手感摸索（随时按 ESC 结束）"
            checked={training.freeplayMode}
            onChange={(checked) => onChange({ ...training, freeplayMode: checked })}
          />
        </div>
      </SettingsCard>

      <SettingsCard title="进阶配速、控枪与节奏辅助">
        <div className="divide-y divide-[var(--border-main)]">
          <ToggleRow
            label="PB 实时幽灵配速"
            description="对局中按当前进度对比历史最高分，实时显示超前或落后分差"
            checked={training.showPbGhost}
            onChange={(checked) => onChange({ ...training, showPbGhost: checked })}
          />
          <ToggleRow
            label="战术短点射后坐力"
            description="全局开启 2–4 发步枪上跳与回正（也可仅在场景内单独开启）"
            checked={training.tacticalRecoilMode}
            onChange={(checked) => onChange({ ...training, tacticalRecoilMode: checked })}
          />
          <ToggleRow
            label="跟枪贴靶柔和提示音"
            description="持续跟枪贴靶时播放低刺激节拍确认，强化平滑锁定反馈"
            checked={training.trackingAudioFeedback}
            onChange={(checked) => onChange({ ...training, trackingAudioFeedback: checked })}
          />
          <div className="py-2.5 space-y-2.5">
            <ToggleRow
              label="节奏节拍器 (Metronome)"
              description="对局期间按设定 BPM 播放轻量节拍提示音，辅助稳定点射与急停节奏"
              checked={training.metronomeEnabled}
              onChange={(checked) => onChange({ ...training, metronomeEnabled: checked })}
              compact
            />
            <div
              className={`p-3 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-main)] space-y-2.5 transition ${
                training.metronomeEnabled ? '' : 'opacity-50'
              }`}
            >
              <SliderRow
                label="节拍速度 (BPM)"
                value={training.metronomeBpm}
                min={60}
                max={220}
                step={1}
                disabled={!training.metronomeEnabled}
                displayValue={`${training.metronomeBpm} BPM`}
                onChange={(v) =>
                  onChange({
                    ...training,
                    metronomeBpm: Math.max(60, Math.min(220, Math.round(v))),
                  })
                }
              />
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] text-[var(--text-muted)] mr-0.5">常用节拍：</span>
                {METRONOME_BPM_PRESETS.map((bpm) => {
                  const active = training.metronomeBpm === bpm;
                  return (
                    <button
                      key={bpm}
                      type="button"
                      disabled={!training.metronomeEnabled}
                      onClick={() => onChange({ ...training, metronomeBpm: bpm })}
                      className={`px-2.5 py-1 text-[11px] font-mono-num font-semibold rounded-md border transition cursor-pointer disabled:cursor-not-allowed ${
                        active
                          ? 'bg-[var(--bg-dark)] text-white border-[var(--bg-dark)]'
                          : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border-[var(--border-main)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {bpm} BPM
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </SettingsCard>
    </div>
  );
}
