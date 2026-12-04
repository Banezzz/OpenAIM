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
import { formatKeyCode } from '../../core/keyLabels';
import { ModalShell } from '../common/ModalShell';

export interface MetricsInfoModalProps {
  open: boolean;
  onClose: () => void;
}

interface TermEntry {
  term: string;
  desc: string;
  formula?: string;
}

const SENS_TERMS: TermEntry[] = [
  {
    term: 'eDPI',
    desc: '等效 DPI，用于同一游戏内不同玩家之间快速横向比较灵敏度快慢（跨游戏因 YAW 不同不可直接对比）。',
    formula: 'eDPI = 游戏内灵敏度 × 鼠标 DPI',
  },
  {
    term: 'cm/360°',
    desc: '角色在游戏内水平旋转完整一圈（360°）时，鼠标在鼠标垫上需要移动的物理厘米数。跨游戏绝对通用标准，数值越小越快。',
    formula: 'cm/360° = (360 ÷ (Sens × DPI × YAW)) × 2.54',
  },
  {
    term: 'YAW',
    desc: '游戏引擎底层每 1 个鼠标计数（count）在灵敏度为 1.0 时对应的水平旋转角度（度）。例如 Valorant 为 0.07、CS2 / Apex 为 0.022、OW2 为 0.0066。',
  },
  {
    term: 'HFOV / VFOV',
    desc: '水平 / 垂直视场角（Field of View）。Valorant 锁定 16:9 下 103° HFOV（约 70.53° VFOV）；CS2 以 4:3 下 90° 为基准按 Hor+ 扩展至 16:9 约 106.26°。',
  },
];

const TRAJECTORY_TERMS: TermEntry[] = [
  {
    term: '过冲率（Overshoot）',
    desc: '拉枪越过目标中心后被迫反向回拉修正的比例，或跟枪时反复在目标两侧越线的频率。长期偏高通常提示灵敏度偏快或末端刹车不足。',
  },
  {
    term: '欠冲率（Undershoot）',
    desc: '首发定位停在目标内侧、需要二次同向补拉的比例，或跟枪变向时持续落后于目标身位。长期偏高通常提示灵敏度偏慢。',
  },
  {
    term: '路径效率（Path Efficiency）',
    desc: '起止两点理想直线夹角与鼠标实际走过累计角距离的比值（越接近 100% 越干脆）。偏低说明存在明显弧线、抖动或多余回拉。',
  },
  {
    term: '平均反应 / TTK',
    desc: '目标刷新到首次有效命中（反应时间）或彻底击杀（Time To Kill）的平均毫秒数。同时记录单局最快反应峰值。',
  },
];

const TACTICAL_TERMS: TermEntry[] = [
  {
    term: '急停合格率',
    desc: '在允许 WASD 移动或急停专项中，开火瞬间角色水平移速处于精准静止窗口内的射击占比，用于纠正“跑打”习惯。',
  },
  {
    term: '预瞄误差（deg）',
    desc: '在掩体预瞄场景中，目标进入视野瞬间准星与目标头线/中心的初始角度偏差。误差越小，出掩体后所需微调越少。',
  },
  {
    term: '背闪角度判定（>95°）',
    desc: '开启闪光弹干扰模式后，当闪光弹引爆瞬间视角朝向与闪光弹方向夹角大于 95° 即判定背闪成功，免受强致盲惩罚。',
  },
];

export function MetricsInfoModal({ open, onClose }: MetricsInfoModalProps): React.ReactElement | null {
  if (!open) return null;

  const kb = DEFAULT_SETTINGS.controls.keybinds;
  const shortcuts: Array<{ keys: string; action: string }> = [
    { keys: `${formatKeyCode(kb.forward)} / ${formatKeyCode(kb.backward)} / ${formatKeyCode(kb.left)} / ${formatKeyCode(kb.right)}`, action: '角色前后左右移动（急停/决斗场景）' },
    { keys: formatKeyCode(kb.walk), action: '静步慢走（默认按住）' },
    { keys: formatKeyCode(kb.crouch), action: '蹲下（默认按住）' },
    { keys: formatKeyCode(kb.jump), action: '跳跃' },
    { keys: '鼠标左键', action: '开火 / 锁定靶场开始训练' },
    { keys: '鼠标右键', action: '开镜 / ADS 瞄准（冥驹支持二段倍率）' },
    { keys: `${formatKeyCode(kb.primary)} / ${formatKeyCode(kb.secondary)} / ${formatKeyCode(kb.melee)}`, action: '切换主武器 / 副武器 / 近战' },
    { keys: formatKeyCode(kb.lastWeapon), action: '切回上一把武器' },
    { keys: formatKeyCode(kb.reload), action: '换弹' },
    { keys: formatKeyCode(kb.inspect), action: '检视武器' },
    { keys: formatKeyCode(kb.restart), action: '立即重开当前训练（再来一局）' },
    { keys: 'ESC', action: '暂停训练并释放鼠标指针 / 关闭弹窗' },
  ];

  const footer = (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[11px] text-[var(--text-muted)]">
        所有键位均可在「设置 → 控制与键位」中自定义修改。
      </span>
      <button
        type="button"
        onClick={onClose}
        className="ms-btn-primary px-5 py-2 text-xs"
      >
        知道了
      </button>
    </div>
  );

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      eyebrow="METRICS & REFERENCE · 指标说明"
      title="指标原理与快捷键速查"
      subtitle="理解灵敏度换算、浏览器原始输入、弹道诊断算法与默认控制键位"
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
            <h3 className="text-sm font-bold text-[var(--text-primary)]">灵敏度与物理距离</h3>
            <p className="text-[11px] text-[var(--text-muted)]">确保跨游戏、跨分辨率肌肉记忆一致的核心参数</p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {SENS_TERMS.map((item) => (
            <div
              key={item.term}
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
            <h3 className="text-sm font-bold text-[var(--text-primary)]">浏览器原始输入（Raw Input）</h3>
          </div>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            开启原始输入后，靶场会调用浏览器{' '}
            <code className="font-mono-num rounded bg-[var(--bg-subtle)] px-1 py-0.5 text-[11px] text-[var(--text-primary)]">
              Pointer Lock (unadjustedMovement: true)
            </code>{' '}
            接口，绕过操作系统鼠标加速与指针速度曲线，直接读取硬件移动计数。
          </p>
          <div className="mt-2.5 rounded-xl border border-[rgba(245,158,11,0.38)] bg-[rgba(245,158,11,0.1)] p-2.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
            <strong className="text-[var(--accent-amber)]">高回报率提示：</strong>
            部分浏览器在 4000Hz / 8000Hz 鼠标回报率下可能出现掉帧或微卡顿。如遇拖动不跟手，建议临时将鼠标回报率降至{' '}
            <span className="font-mono-num font-semibold text-[var(--text-primary)]">1000Hz / 2000Hz</span>，或使用 Chrome / Edge 最新版本。若当前系统不支持该标志，应用会自动回退至标准 Pointer Lock。
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--border-main)] bg-[var(--bg-card)] p-4 shadow-[var(--shadow-card)]">
          <div className="mb-2.5 flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent-red-soft)] text-[var(--accent-red)]">
              <SlidersHorizontal className="h-4 w-4" />
            </span>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">PSA 灵敏度盲测原理</h3>
          </div>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            <span className="font-mono-num font-semibold text-[var(--text-primary)]">PSA</span>（Perfect Sensitivity Approximation）采用自适应区间二分收敛法：每轮围绕当前中心值生成「偏低 / 偏高」两个候选灵敏度，并
            <strong className="text-[var(--text-primary)]">随机交换 A / B 顺序</strong>消除心理锚定偏差。
          </p>
          <ul className="mt-2 space-y-1 text-[11px] text-[var(--text-secondary)]">
            <li>• 你只需凭手感选出更可控、更跟手的一档，系统会将中心向所选侧阻尼推进（55%）。</li>
            <li>• 每轮区间步长按指数衰减，经过多轮对比后收敛出稳定推荐值，并同步给出客观数据胜出参考。</li>
            <li>• 支持基础全局（±42% 起步）、狙击开镜倍率（±35%）与精细微调（±14%）三种模式。</li>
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
            <h3 className="text-sm font-bold text-[var(--text-primary)]">弹道轨迹诊断指标</h3>
            <p className="text-[11px] text-[var(--text-muted)]">单局结算与五项综合灵敏度推荐均基于以下客观遥测</p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {TRAJECTORY_TERMS.map((item) => (
            <div
              key={item.term}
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
          <h3 className="text-sm font-bold text-[var(--text-primary)]">实战专项机制</h3>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {TACTICAL_TERMS.map((item) => (
            <div
              key={item.term}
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
          <h3 className="text-sm font-bold text-[var(--text-primary)]">默认快捷键速查表</h3>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {shortcuts.map((sc) => (
            <div
              key={sc.action}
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
