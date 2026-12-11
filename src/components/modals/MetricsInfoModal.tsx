import type React from 'react';
import {
  Activity,
  Compass,
  Keyboard,
  MousePointerClick,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import { DEFAULT_SETTINGS } from '../../core/defaults';
import type { AppLanguage } from '../../core/types';
import { ModalShell } from '../common/ModalShell';
import { formatKeyLabel, resolveModalLang } from './modalLocale';

export interface MetricsInfoModalProps {
  open: boolean;
  lang?: AppLanguage;
  onClose: () => void;
}

interface TermCopy {
  term: string;
  desc: string;
  formula?: string;
}

interface TermEntry {
  id: string;
  zh: TermCopy;
  en: TermCopy;
}

const SENS_TERMS: TermEntry[] = [
  {
    id: 'edpi',
    zh: {
      term: 'eDPI',
      desc: '等效 DPI，用于同一游戏内不同玩家之间快速横向比较灵敏度快慢（跨游戏因 YAW 不同不可直接对比）。',
      formula: 'eDPI = 游戏内灵敏度 × 鼠标 DPI',
    },
    en: {
      term: 'eDPI',
      desc: 'Effective DPI. Quickly compares how fast two players are within the same game (not comparable across games, because YAW differs).',
      formula: 'eDPI = In-game sensitivity × Mouse DPI',
    },
  },
  {
    id: 'cm360',
    zh: {
      term: 'cm/360°',
      desc: '角色在游戏内水平旋转完整一圈（360°）时，鼠标在鼠标垫上需要移动的物理厘米数。跨游戏绝对通用标准，数值越小越快。',
      formula: 'cm/360° = (360 ÷ (Sens × DPI × YAW)) × 2.54',
    },
    en: {
      term: 'cm/360°',
      desc: 'Physical distance your mouse travels for one full 360° turn. The universal standard across games: lower is faster.',
      formula: 'cm/360° = (360 ÷ (Sens × DPI × YAW)) × 2.54',
    },
  },
  {
    id: 'yaw',
    zh: {
      term: 'YAW',
      desc: '游戏引擎底层每 1 个鼠标计数（count）在灵敏度为 1.0 时对应的水平旋转角度（度）。例如 Valorant 为 0.07、CS2 / Apex 为 0.022、OW2 为 0.0066。',
    },
    en: {
      term: 'YAW',
      desc: 'Degrees the engine rotates per mouse count at sensitivity 1.0. For example 0.07 in Valorant, 0.022 in CS2 / Apex, and 0.0066 in OW2.',
    },
  },
  {
    id: 'fov',
    zh: {
      term: 'HFOV / VFOV',
      desc: '水平 / 垂直视场角（Field of View）。Valorant 锁定 16:9 下 103° HFOV（约 70.53° VFOV）；CS2 以 4:3 下 90° 为基准按 Hor+ 扩展至 16:9 约 106.26°。',
    },
    en: {
      term: 'HFOV / VFOV',
      desc: 'Horizontal / vertical field of view. Valorant locks 103° HFOV at 16:9 (about 70.53° VFOV); CS2 starts from 90° at 4:3 and expands Hor+ to about 106.26° at 16:9.',
    },
  },
];

const TRAJECTORY_TERMS: TermEntry[] = [
  {
    id: 'overshoot',
    zh: {
      term: '过冲率（Overshoot）',
      desc: '拉枪越过目标中心后被迫反向回拉修正的比例，或跟枪时反复在目标两侧越线的频率。长期偏高通常提示灵敏度偏快或末端刹车不足。',
    },
    en: {
      term: 'Overshoot Rate',
      desc: 'How often a flick passes the target center and has to be pulled back, or how often tracking crosses past the target. Consistently high values suggest a fast sensitivity or late braking.',
    },
  },
  {
    id: 'undershoot',
    zh: {
      term: '欠冲率（Undershoot）',
      desc: '首发定位停在目标内侧、需要二次同向补拉的比例，或跟枪变向时持续落后于目标身位。长期偏高通常提示灵敏度偏慢。',
    },
    en: {
      term: 'Undershoot Rate',
      desc: 'How often the first flick stops short and needs a second push, or how often tracking trails behind a direction change. Consistently high values suggest a slow sensitivity.',
    },
  },
  {
    id: 'path',
    zh: {
      term: '路径效率（Path Efficiency）',
      desc: '起止两点理想直线夹角与鼠标实际走过累计角距离的比值（越接近 100% 越干脆）。偏低说明存在明显弧线、抖动或多余回拉。',
    },
    en: {
      term: 'Path Efficiency',
      desc: 'Ideal straight-line angle divided by the angle your mouse actually traveled (closer to 100% is cleaner). Low values mean arcs, jitter, or extra corrections.',
    },
  },
  {
    id: 'ttk',
    zh: {
      term: '平均反应 / TTK',
      desc: '目标刷新到首次有效命中（反应时间）或彻底击杀（Time To Kill）的平均毫秒数。同时记录单局最快反应峰值。',
    },
    en: {
      term: 'Average Reaction / TTK',
      desc: 'Average milliseconds from target spawn to the first valid hit (reaction) or to the kill (Time To Kill). Your fastest reaction of the run is recorded as well.',
    },
  },
];

const TACTICAL_TERMS: TermEntry[] = [
  {
    id: 'counter-strafe',
    zh: {
      term: '急停合格率',
      desc: '在允许 WASD 移动或急停专项中，开火瞬间角色水平移速处于精准静止窗口内的射击占比，用于纠正“跑打”习惯。',
    },
    en: {
      term: 'Clean Counter-Strafe Rate',
      desc: 'Share of shots fired while your horizontal speed is inside the accurate standstill window, in drills that allow WASD movement. Helps break run-and-gun habits.',
    },
  },
  {
    id: 'preaim',
    zh: {
      term: '预瞄误差（deg）',
      desc: '在掩体预瞄场景中，目标进入视野瞬间准星与目标头线/中心的初始角度偏差。误差越小，出掩体后所需微调越少。',
    },
    en: {
      term: 'Pre-Aim Error (deg)',
      desc: 'Angle between your crosshair and the target head line or center at the instant the target becomes visible. Smaller error means less correction after the peek.',
    },
  },
  {
    id: 'flash',
    zh: {
      term: '背闪角度判定（>95°）',
      desc: '开启闪光弹干扰模式后，当闪光弹引爆瞬间视角朝向与闪光弹方向夹角大于 95° 即判定背闪成功，免受强致盲惩罚。',
    },
    en: {
      term: 'Flash Dodge Angle (>95°)',
      desc: 'With Flash Dodge enabled, facing more than 95° away from the flash when it pops counts as a successful dodge and avoids the full blind.',
    },
  },
];

function pickTermCopy(terms: TermEntry[], isEn: boolean): Array<TermCopy & { id: string }> {
  return terms.map((entry) => ({ id: entry.id, ...(isEn ? entry.en : entry.zh) }));
}

export function MetricsInfoModal({
  open,
  lang,
  onClose,
}: MetricsInfoModalProps): React.ReactElement | null {
  if (!open) return null;

  const effectiveLang = resolveModalLang(lang);
  const isEn = effectiveLang === 'en-US';
  const kb = DEFAULT_SETTINGS.controls.keybinds;
  const keys = (...codes: string[]): string =>
    codes.map((code) => formatKeyLabel(code, isEn)).join(' / ');
  const shortcuts: Array<{ id: string; keys: string; action: string }> = [
    {
      id: 'move',
      keys: keys(kb.forward, kb.backward, kb.left, kb.right),
      action: isEn ? 'Move (counter-strafe / duel drills)' : '角色前后左右移动（急停/决斗场景）',
    },
    { id: 'walk', keys: keys(kb.walk), action: isEn ? 'Walk quietly (hold by default)' : '静步慢走（默认按住）' },
    { id: 'crouch', keys: keys(kb.crouch), action: isEn ? 'Crouch (hold by default)' : '蹲下（默认按住）' },
    { id: 'jump', keys: keys(kb.jump), action: isEn ? 'Jump' : '跳跃' },
    {
      id: 'fire',
      keys: isEn ? 'Left Click' : '鼠标左键',
      action: isEn ? 'Fire / lock the range and start' : '开火 / 锁定靶场开始训练',
    },
    {
      id: 'ads',
      keys: isEn ? 'Right Click' : '鼠标右键',
      action: isEn ? 'Scope / ADS (Operator has a second zoom stage)' : '开镜 / ADS 瞄准（冥驹支持二段倍率）',
    },
    {
      id: 'weapons',
      keys: keys(kb.primary, kb.secondary, kb.melee),
      action: isEn ? 'Switch to primary / secondary / melee' : '切换主武器 / 副武器 / 近战',
    },
    { id: 'last', keys: keys(kb.lastWeapon), action: isEn ? 'Switch to last weapon' : '切回上一把武器' },
    { id: 'reload', keys: keys(kb.reload), action: isEn ? 'Reload' : '换弹' },
    { id: 'inspect', keys: keys(kb.inspect), action: isEn ? 'Inspect weapon' : '检视武器' },
    { id: 'restart', keys: keys(kb.restart), action: isEn ? 'Restart the current run' : '立即重开当前训练（再来一局）' },
    {
      id: 'pause',
      keys: 'ESC',
      action: isEn ? 'Pause and release the mouse / close a dialog' : '暂停训练并释放鼠标指针 / 关闭弹窗',
    },
  ];

  const footer = (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[11px] text-[var(--text-muted)]">
        {isEn ? 'Every key can be rebound in Settings → Controls.' : '所有键位均可在「设置 → 控制与键位」中自定义修改。'}
      </span>
      <button
        type="button"
        onClick={onClose}
        className="ms-btn-primary px-5 py-2 text-xs"
      >
        {isEn ? 'Got It' : '知道了'}
      </button>
    </div>
  );

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      lang={effectiveLang}
      eyebrow={isEn ? 'METRICS & REFERENCE' : 'METRICS & REFERENCE · 指标说明'}
      title={isEn ? 'Metrics & Shortcut Reference' : '指标原理与快捷键速查'}
      subtitle={isEn ? 'Sensitivity math, browser raw input, trajectory diagnostics, and default controls' : '理解灵敏度换算、浏览器原始输入、弹道诊断算法与默认控制键位'}
      maxWidthClass="max-w-4xl"
      darkHeader
      footer={footer}
      bodyClassName="p-5 space-y-4"
    >
      {/* Sensitivity & Physical Distance */}
      <section className="rounded-2xl border border-[var(--border-main)] bg-[var(--bg-card)] p-4 shadow-[var(--shadow-card)]">
        <div className="mb-3 flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent-red-soft)] text-[var(--accent-red)]">
            <Compass className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">{isEn ? 'Sensitivity & Physical Distance' : '灵敏度与物理距离'}</h3>
            <p className="text-[11px] text-[var(--text-muted)]">{isEn ? 'The core numbers that keep muscle memory consistent across games and resolutions' : '确保跨游戏、跨分辨率肌肉记忆一致的核心参数'}</p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {pickTermCopy(SENS_TERMS, isEn).map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-[var(--border-main)] bg-[var(--bg-subtle)]/45 p-3"
            >
              <div className="font-mono-num text-xs font-extrabold text-[var(--accent-red)]">{item.term}</div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">{item.desc}</p>
              {item.formula && (
                <div className="font-mono-num mt-2 rounded-md border border-[var(--border-main)] bg-[var(--bg-card)] px-2 py-1 text-[10.5px] text-[var(--text-primary)]">
                  {item.formula}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Raw Input & PSA side-by-side */}
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        <section className="rounded-2xl border border-[var(--border-main)] bg-[var(--bg-card)] p-4 shadow-[var(--shadow-card)]">
          <div className="mb-2.5 flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent-teal-soft)] text-[var(--accent-teal)]">
              <MousePointerClick className="h-4 w-4" />
            </span>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">{isEn ? 'Browser Raw Input' : '浏览器原始输入（Raw Input）'}</h3>
          </div>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            {isEn ? "With raw input on, the range uses the browser's " : '开启原始输入后，靶场会调用浏览器 '}
            <code className="font-mono-num rounded bg-[var(--bg-subtle)] px-1 py-0.5 text-[11px] text-[var(--text-primary)]">
              Pointer Lock (unadjustedMovement: true)
            </code>{' '}
            {isEn ? 'API to bypass OS acceleration and pointer curves and read raw hardware counts.' : '接口，绕过操作系统鼠标加速与指针速度曲线，直接读取硬件移动计数。'}
          </p>
          <div className="mt-2.5 rounded-xl border border-[rgba(245,158,11,0.38)] bg-[rgba(245,158,11,0.1)] p-2.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
            <strong className="text-[var(--accent-amber)]">{isEn ? 'High polling rates: ' : '高回报率提示：'}</strong>
            {isEn ? 'Some browsers drop frames or stutter at 4000Hz / 8000Hz. If aiming feels laggy, temporarily lower your mouse to ' : "部分浏览器在 4000Hz / 8000Hz 鼠标回报率下可能出现掉帧或微卡顿。如遇拖动不跟手，建议临时将鼠标回报率降至 "}
            <span className="font-mono-num font-semibold text-[var(--text-primary)]">1000Hz / 2000Hz</span>
            {isEn
              ? ' or use the latest Chrome / Edge. If your system does not support this flag, the app falls back to standard Pointer Lock automatically.'
              : '，或使用 Chrome / Edge 最新版本。若当前系统不支持该标志，应用会自动回退至标准 Pointer Lock。'}
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--border-main)] bg-[var(--bg-card)] p-4 shadow-[var(--shadow-card)]">
          <div className="mb-2.5 flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent-red-soft)] text-[var(--accent-red)]">
              <SlidersHorizontal className="h-4 w-4" />
            </span>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">{isEn ? 'How PSA Blind Tuning Works' : 'PSA 灵敏度盲测原理'}</h3>
          </div>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            <span className="font-mono-num font-semibold text-[var(--text-primary)]">PSA</span>
            {isEn
              ? ' (Perfect Sensitivity Approximation) narrows an adaptive range by bisection. Each round offers one lower and one higher candidate around the current center and '
              : '（Perfect Sensitivity Approximation）采用自适应区间二分收敛法：每轮围绕当前中心值生成「偏低 / 偏高」两个候选灵敏度，并'}
            <strong className="text-[var(--text-primary)]">
              {isEn ? 'shuffles the A / B order' : '随机交换 A / B 顺序'}
            </strong>
            {isEn ? ' to remove anchoring bias.' : '消除心理锚定偏差。'}
          </p>
          <ul className="mt-2 space-y-1 text-[11px] text-[var(--text-secondary)]">
            <li>{isEn ? '• Just pick whichever feels more controllable. The center moves toward your choice with damping (55%).' : '• 你只需凭手感选出更可控、更跟手的一档，系统会将中心向所选侧阻尼推进（55%）。'}</li>
            <li>{isEn ? '• The step size decays exponentially each round until it converges on a stable value, alongside an objective data winner for reference.' : '• 每轮区间步长按指数衰减，经过多轮对比后收敛出稳定推荐值，并同步给出客观数据胜出参考。'}</li>
            <li>{isEn ? '• Three modes: base sensitivity (starts at ±42%), sniper scope multiplier (±35%), and fine tuning (±14%).' : '• 支持基础全局（±42% 起步）、狙击开镜倍率（±35%）与精细微调（±14%）三种模式。'}</li>
          </ul>
        </section>
      </div>

      {/* Trajectory Diagnostics */}
      <section className="rounded-2xl border border-[var(--border-main)] bg-[var(--bg-card)] p-4 shadow-[var(--shadow-card)]">
        <div className="mb-3 flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent-teal-soft)] text-[var(--accent-teal)]">
            <Activity className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">{isEn ? 'Trajectory Diagnostics' : '弹道轨迹诊断指标'}</h3>
            <p className="text-[11px] text-[var(--text-muted)]">{isEn ? 'Run results and the 5-drill sensitivity recommendation are both based on this telemetry' : '单局结算与五项综合灵敏度推荐均基于以下客观遥测'}</p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {pickTermCopy(TRAJECTORY_TERMS, isEn).map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-[var(--border-main)] bg-[var(--bg-subtle)]/45 p-3"
            >
              <div className="text-xs font-bold text-[var(--text-primary)]">{item.term}</div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Tactical Mechanics */}
      <section className="rounded-2xl border border-[var(--border-main)] bg-[var(--bg-card)] p-4 shadow-[var(--shadow-card)]">
        <div className="mb-3 flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[rgba(245,158,11,0.14)] text-[var(--accent-amber)]">
            <ShieldAlert className="h-4 w-4" />
          </span>
          <h3 className="text-sm font-bold text-[var(--text-primary)]">{isEn ? 'Tactical Mechanics' : '实战专项机制'}</h3>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {pickTermCopy(TACTICAL_TERMS, isEn).map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-[var(--border-main)] bg-[var(--bg-subtle)]/45 p-3"
            >
              <div className="text-xs font-bold text-[var(--text-primary)]">{item.term}</div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Default Shortcuts Cheatsheet */}
      <section className="rounded-2xl border border-[var(--border-main)] bg-[var(--bg-card)] p-4 shadow-[var(--shadow-card)]">
        <div className="mb-3 flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--bg-subtle)] text-[var(--text-primary)]">
            <Keyboard className="h-4 w-4" />
          </span>
          <h3 className="text-sm font-bold text-[var(--text-primary)]">{isEn ? 'Default Shortcuts' : '默认快捷键速查表'}</h3>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {shortcuts.map((sc) => (
            <div
              key={sc.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border-main)] bg-[var(--bg-subtle)]/40 px-3 py-2 text-xs"
            >
              <span className="text-[var(--text-secondary)]">{sc.action}</span>
              <kbd className="font-mono-num shrink-0 rounded-md border border-[var(--border-strong)] bg-[var(--bg-card)] px-2 py-0.5 text-[11px] font-bold text-[var(--text-primary)] shadow-2xs">
                {sc.keys}
              </kbd>
            </div>
          ))}
        </div>
      </section>
    </ModalShell>
  );
}
