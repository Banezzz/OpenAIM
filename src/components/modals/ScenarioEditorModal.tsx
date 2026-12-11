import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Download, Link2, Play, Save, Upload } from 'lucide-react';
import { localizeScenario } from '../../core/catalogI18n';
import { WEAPON_SPECS } from '../../core/defaults';
import { formatTag } from '../../core/i18n';
import { createBlankCustomScenario } from '../../core/scenarios';
import { calcSphereAngularDiameterDeg } from '../../core/sensitivity';
import {
  buildScenarioShareUrl,
  decodeScenarioShareCode,
  sanitizeSharedScenario,
} from '../../core/share';
import type {
  AppLanguage,
  ArenaLayout,
  MovementPattern,
  ScenarioConfig,
  ScenarioTag,
  SceneSettings,
  ScoringMode,
  SpawnStyle,
  TargetShape,
  WeaponId,
} from '../../core/types';
import { ModalShell } from '../common/ModalShell';
import { ScenarioIcon } from '../common/ScenarioIcon';
import { LocalizedScenarioPreview } from './LocalizedScenarioPreview';
import { formatWeaponName, resolveModalLang } from './modalLocale';

export interface ScenarioEditorModalProps {
  open: boolean;
  lang?: AppLanguage;
  initialScenario: ScenarioConfig | null;
  sceneSettings: SceneSettings;
  onClose: () => void;
  onSave: (scenario: ScenarioConfig, playImmediately: boolean) => void;
}

const ALL_TAGS: ScenarioTag[] = [
  '定位',
  '跟枪',
  '微调',
  '反应',
  '动态',
  '急停',
  '架枪',
  '狙击',
  '专注',
  '360°',
  'AimLab',
  '自定义',
];

const ICON_OPTIONS = [
  'grid4',
  'diamond3',
  'dot',
  'two',
  'six',
  'sixdyn',
  'return',
  'micro',
  'h_micro',
  'head',
  'pistol',
  'burst',
  'jiggle',
  'track',
  'switch',
  'reactive',
  'kinetic',
  'orbit',
  'strafe',
  'duel',
  'hold',
  'preaim',
  'sniper',
  'spark',
  'iso_atk',
  'numbers',
  'windows',
  'ring360',
  'headglitch',
  'drop',
  'slope',
  'decision',
  'multishot',
  'popcorn',
  'detection',
  'linetrace',
];

interface EditorOption<T extends string> {
  value: T;
  zh: string;
  en: string;
}

/** Keeps the raw config value visible because shared JSON uses the same identifiers. */
function formatOption(opt: EditorOption<string>, isEn: boolean): string {
  return isEn ? `${opt.en} (${opt.value})` : `${opt.zh}（${opt.value}）`;
}

const SCORING_MODES: Array<EditorOption<ScoringMode>> = [
  { value: 'clicking', zh: '点击定位', en: 'Clicking' },
  { value: 'tracking', zh: '持续跟枪', en: 'Tracking' },
  { value: 'switching', zh: '多目标转火', en: 'Target Switching' },
  { value: 'reaction', zh: '视觉反应', en: 'Reaction' },
  { value: 'schulte', zh: '舒尔特选数', en: 'Schulte Numbers' },
  { value: 'duel', zh: '战术对枪', en: 'Tactical Duel' },
];

const ARENA_LAYOUTS: Array<EditorOption<ArenaLayout>> = [
  { value: 'range', zh: '标准靶场', en: 'Standard Range' },
  { value: 'peek_corner', zh: '掩体拉出角', en: 'Peek Corner' },
  { value: 'iso_duel', zh: '紫罗兰决斗场', en: 'Violet Duel Arena' },
  { value: 'preaim_corridor', zh: '预瞄清点走廊', en: 'Pre-Aim Corridor' },
  { value: 'five_windows', zh: '五窗口狙击墙', en: 'Five-Window Sniper Wall' },
  { value: 'head_glitch', zh: '头皮颗秒半身矮墙', en: 'Head-Glitch Half Wall' },
  { value: 'slope_ramp', zh: '斜坡定位坡道', en: 'Slope Ramp' },
];

const SPAWN_STYLES: Array<EditorOption<SpawnStyle>> = [
  { value: 'default', zh: '标准随机分布', en: 'Standard Random' },
  { value: 'preaim_corridor', zh: '预瞄清点走廊', en: 'Pre-Aim Corridor' },
  { value: 'peek_corner', zh: '掩体角探头', en: 'Corner Peek' },
  { value: 'iso_duel', zh: '双侧护盾决斗', en: 'Two-Sided Shield Duel' },
  { value: 'grid_4x4', zh: '4×4 网格', en: '4×4 Grid' },
  { value: 'ring_360', zh: '360° 环形', en: '360° Ring' },
  { value: 'five_windows', zh: '五窗口狙击墙', en: 'Five-Window Sniper Wall' },
  { value: 'head_glitch', zh: '头皮颗秒矮墙', en: 'Head-Glitch Wall' },
  { value: 'slope_ramp', zh: '斜坡定位坡道', en: 'Slope Ramp' },
];

const TARGET_SHAPES: Array<EditorOption<TargetShape>> = [
  { value: 'sphere', zh: '球体靶', en: 'Sphere' },
  { value: 'bot', zh: '人形机器人', en: 'Humanoid Bot' },
  { value: 'grid_number', zh: '数字方格', en: 'Number Tile' },
];

const MOVEMENT_PATTERNS: Array<EditorOption<MovementPattern>> = [
  { value: 'static', zh: '静止', en: 'Static' },
  { value: 'strafe', zh: '平滑横移', en: 'Smooth Strafe' },
  { value: 'erratic', zh: '高频疾变', en: 'Erratic' },
  { value: 'kinetic', zh: '变速拉扯跳跃', en: 'Variable Speed & Jumps' },
  { value: 'orbit', zh: '3D 弧线环绕', en: '3D Orbit' },
  { value: 'floating', zh: '缓慢飘移折返', en: 'Slow Float' },
  { value: 'peek', zh: '掩体探头拉出', en: 'Cover Peek' },
  { value: 'center_return', zh: '中心往返', en: 'Center Return' },
  { value: 'motion_return', zh: '动态往返 Motionshot', en: 'Motionshot Return' },
  { value: 'iso_peek', zh: '双侧护盾闪身', en: 'Two-Sided Shield Peek' },
  { value: 'bounce', zh: '上下弹跳', en: 'Vertical Bounce' },
  { value: 'parabolic', zh: '重力抛物线 Popcorn', en: 'Popcorn Arc' },
  { value: 'falling', zh: '高空下坠 Drop-Track', en: 'Drop-Track Fall' },
];

const WEAPON_IDS = Object.keys(WEAPON_SPECS) as WeaponId[];

function ensureCustomTag(tags: ScenarioTag[]): ScenarioTag[] {
  const unique = Array.from(new Set(tags));
  return unique.includes('自定义') ? unique : [...unique, '自定义'];
}

function createBlankDraft(isEn: boolean): ScenarioConfig {
  return createBlankCustomScenario(
    isEn
      ? {
          name: 'My Custom Drill',
          subtitle: 'Custom training settings',
          description:
            'A personal drill created in the editor. Adjust size, speed, distance, and movement anytime.',
        }
      : undefined,
  );
}

function buildInitialDraft(initial: ScenarioConfig | null, isEn: boolean): ScenarioConfig {
  if (!initial) {
    return createBlankDraft(isEn);
  }
  if (initial.builtIn) {
    const fresh = createBlankDraft(isEn);
    const cloned = structuredClone(localizeScenario(initial, isEn ? 'en-US' : 'zh-CN'));
    return {
      ...cloned,
      id: fresh.id,
      name: isEn ? `${cloned.name} (Custom)` : `${cloned.name}（自定义）`,
      builtIn: false,
      isNew: false,
      tags: ensureCustomTag(cloned.tags),
    };
  }
  const cloned = structuredClone(initial);
  return {
    ...cloned,
    builtIn: false,
    isNew: false,
    tags: ensureCustomTag(cloned.tags),
  };
}

function NumField({
  label,
  value,
  min,
  max,
  step = 0.1,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (next: number) => void;
}): React.ReactElement {
  return (
    <div className="space-y-1">
      <label className="flex items-center justify-between text-[11px] font-medium text-[var(--text-secondary)]">
        <span>{label}</span>
        {unit ? <span className="text-[10px] text-[var(--text-muted)]">{unit}</span> : null}
      </label>
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v)) {
            onChange(Math.max(min, Math.min(max, v)));
          }
        }}
        className="w-full px-2.5 py-1.5 text-xs font-mono-num font-bold rounded-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-red)]"
      />
    </div>
  );
}

export function ScenarioEditorModal(
  props: ScenarioEditorModalProps,
): React.ReactElement | null {
  if (!props.open) return null;
  return <ScenarioEditorModalInner {...props} />;
}

function ScenarioEditorModalInner({
  open,
  lang,
  initialScenario,
  sceneSettings,
  onClose,
  onSave,
}: ScenarioEditorModalProps): React.ReactElement {
  const effectiveLang = resolveModalLang(lang);
  const isEn = effectiveLang === 'en-US';
  const [draft, setDraft] = useState<ScenarioConfig>(() =>
    buildInitialDraft(initialScenario, isEn),
  );
  const [bpmText, setBpmText] = useState<string>(() =>
    initialScenario?.recommendedBpm !== undefined ? String(initialScenario.recommendedBpm) : '',
  );
  const [showAdvancedRules, setShowAdvancedRules] = useState<boolean>(true);
  const [jsonPaste, setJsonPaste] = useState<string>('');
  const [jsonFeedback, setJsonFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedJson, setCopiedJson] = useState<boolean>(false);
  const [copiedShare, setCopiedShare] = useState<boolean>(false);
  const jsonTimerRef = useRef<number | null>(null);
  const shareTimerRef = useRef<number | null>(null);
  const prevInitialRef = useRef<ScenarioConfig | null>(initialScenario);

  useEffect(() => {
    if (prevInitialRef.current === initialScenario) return;
    prevInitialRef.current = initialScenario;
    const nextDraft = buildInitialDraft(initialScenario, isEn);
    setDraft(nextDraft);
    setBpmText(nextDraft.recommendedBpm !== undefined ? String(nextDraft.recommendedBpm) : '');
    setJsonPaste('');
    setJsonFeedback(null);
    setCopiedJson(false);
    setCopiedShare(false);
  }, [initialScenario, isEn]);

  useEffect(() => {
    return () => {
      if (jsonTimerRef.current !== null) window.clearTimeout(jsonTimerRef.current);
      if (shareTimerRef.current !== null) window.clearTimeout(shareTimerRef.current);
    };
  }, []);

  const sanitizedForSave = useMemo((): ScenarioConfig => {
    const cleanName = draft.name.trim() || (isEn ? 'Untitled Custom Drill' : '未命名自定义项目');
    const cleanSubtitle = draft.subtitle.trim() || (isEn ? 'Custom training settings' : '自定义参数训练');
    const dMin = Math.min(draft.distanceMin, draft.distanceMax);
    const dMax = Math.max(draft.distanceMin, draft.distanceMax);
    const sMin = Math.min(draft.speedMin, draft.speedMax);
    const sMax = Math.max(draft.speedMin, draft.speedMax);
    const iMin = Math.min(draft.strafeIntervalMin, draft.strafeIntervalMax);
    const iMax = Math.max(draft.strafeIntervalMin, draft.strafeIntervalMax);
    const rMin = Math.min(draft.spawnDelayMinMs, draft.spawnDelayMaxMs);
    const rMax = Math.max(draft.spawnDelayMinMs, draft.spawnDelayMaxMs);
    const cleanBpm =
      typeof draft.recommendedBpm === 'number' && Number.isFinite(draft.recommendedBpm)
        ? Math.round(Math.max(60, Math.min(220, draft.recommendedBpm)))
        : undefined;
    return {
      ...draft,
      name: cleanName,
      subtitle: cleanSubtitle,
      builtIn: false,
      isNew: false,
      tags: ensureCustomTag(draft.tags),
      spawnStyle: draft.spawnStyle && draft.spawnStyle !== 'default' ? draft.spawnStyle : undefined,
      measurePreaim: draft.measurePreaim ? true : undefined,
      botCounterStrafePause: draft.botCounterStrafePause ? true : undefined,
      enableRecoilPattern: draft.enableRecoilPattern ? true : undefined,
      shrinkOverLifetime: draft.shrinkOverLifetime ? true : undefined,
      growAndPop: draft.growAndPop ? true : undefined,
      decisionMode: draft.decisionMode ? true : undefined,
      detectionMode: draft.detectionMode ? true : undefined,
      lineTraceGuide: draft.lineTraceGuide ? true : undefined,
      recommendedBpm: cleanBpm,
      distanceMin: dMin,
      distanceMax: dMax,
      speedMin: sMin,
      speedMax: sMax,
      strafeIntervalMin: iMin,
      strafeIntervalMax: iMax,
      spawnDelayMinMs: rMin,
      spawnDelayMaxMs: rMax,
    };
  }, [draft, isEn]);

  const toggleTag = (tag: ScenarioTag) => {
    if (tag === '自定义') return; // Always keep '自定义'
    setDraft((prev) => {
      const exists = prev.tags.includes(tag);
      const next = exists ? prev.tags.filter((t) => t !== tag) : [...prev.tags, tag];
      return { ...prev, tags: ensureCustomTag(next) };
    });
  };

  const handleCopyJson = () => {
    const text = JSON.stringify(sanitizedForSave, null, 2);
    void navigator.clipboard?.writeText(text).catch(() => undefined);
    setCopiedJson(true);
    if (jsonTimerRef.current !== null) window.clearTimeout(jsonTimerRef.current);
    jsonTimerRef.current = window.setTimeout(() => setCopiedJson(false), 1500);
  };

  const handleCopyShareUrl = () => {
    const url = buildScenarioShareUrl(sanitizedForSave);
    const markCopied = () => {
      setCopiedShare(true);
      setJsonFeedback({
        ok: true,
        text: isEn
          ? 'Share link copied. Anyone who opens it can import this drill.'
          : '已复制 #scenario= 分享链接，可直接发给好友一键打开导入。',
      });
      if (shareTimerRef.current !== null) window.clearTimeout(shareTimerRef.current);
      shareTimerRef.current = window.setTimeout(() => setCopiedShare(false), 1500);
    };
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard
        .writeText(url)
        .then(markCopied)
        .catch(() => {
          setJsonPaste(url);
          setJsonFeedback({
            ok: true,
            text: isEn
              ? 'Your browser blocked clipboard access. The share link is in the box below so you can copy it.'
              : '浏览器限制自动写入剪贴板，已将分享链接填入下方文本框供手动复制。',
          });
        });
    } else {
      setJsonPaste(url);
      setJsonFeedback({
        ok: true,
        text: isEn
          ? 'Clipboard access is not available here. The share link is in the box below so you can copy it.'
          : '当前环境不支持剪贴板 API，已将分享链接填入下方文本框供手动复制。',
      });
    }
  };

  const handleDownloadJson = () => {
    const text = JSON.stringify(sanitizedForSave, null, 2);
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sanitizedForSave.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleApplyPasteJson = () => {
    const raw = jsonPaste.trim();
    if (!raw) return;

    const applyDecoded = (decoded: ScenarioConfig, sourceLabel: string) => {
      setDraft((prev) => ({
        ...decoded,
        id: prev.id,
        builtIn: false,
        isNew: false,
        tags: ensureCustomTag(decoded.tags),
      }));
      setBpmText(decoded.recommendedBpm !== undefined ? String(decoded.recommendedBpm) : '');
      setJsonFeedback({
        ok: true,
        text: isEn
          ? `Imported settings from the ${sourceLabel}. Adjust anything you like, then save.`
          : `已导入${sourceLabel}参数到当前表单，可继续微调后保存。`,
      });
    };

    if (raw.includes('#scenario=')) {
      const fromUrl = decodeScenarioShareCode(raw);
      if (fromUrl) {
        applyDecoded(fromUrl, isEn ? 'share link' : '分享链接');
      } else {
        setJsonFeedback({
          ok: false,
          text: isEn
            ? 'Could not read this share link. Check that the full link was pasted.'
            : '分享链接解码失败，请确认链接完整未被截断。',
        });
      }
      return;
    }

    try {
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setJsonFeedback({
          ok: false,
          text: isEn ? 'The JSON must be a single object.' : 'JSON 根节点必须是对象。',
        });
        return;
      }
      const obj = parsed as Record<string, unknown>;
      const hasName = typeof obj.name === 'string' && obj.name.trim().length > 0;
      const sanitized = sanitizeSharedScenario(hasName ? obj : { ...draft, ...obj });
      if (!sanitized) {
        setJsonFeedback({
          ok: false,
          text: isEn
            ? 'This JSON is missing a drill name or has invalid fields.'
            : 'JSON 缺少有效的项目名称或字段格式不正确。',
        });
        return;
      }
      applyDecoded(sanitized, 'JSON');
    } catch {
      const fromCode = decodeScenarioShareCode(raw);
      if (fromCode) {
        applyDecoded(fromCode, isEn ? 'share code' : '分享码');
      } else {
        setJsonFeedback({
          ok: false,
          text: isEn
            ? 'Could not read this. Paste valid drill JSON or a #scenario=... share link.'
            : '解析失败，请确认粘贴的是有效的项目 JSON 或 #scenario=... 分享链接。',
        });
      }
    }
  };

  const isEditingExisting = initialScenario !== null && !initialScenario.builtIn;
  const isCloning = initialScenario !== null && initialScenario.builtIn;

  const isMoving = draft.movement !== 'static' && draft.movement !== 'center_return';
  const sphereAngularDeg =
    draft.targetShape === 'sphere'
      ? calcSphereAngularDiameterDeg(
          draft.targetRadius,
          sanitizedForSave.distanceMin,
          sanitizedForSave.distanceMax,
        )
      : null;

  const footer = (
    <div className="flex flex-wrap items-center justify-between gap-2 w-full">
      <span className="text-[11px] text-[var(--text-muted)]">
        ID: <code className="font-mono-num">{draft.id}</code> ·{' '}
        {isEn ? 'Always tagged "Custom"' : '自动归入「自定义」标签'}
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 text-xs font-semibold rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer transition"
        >
          {isEn ? 'Cancel' : '取消'}
        </button>
        <button
          type="button"
          onClick={() => onSave(sanitizedForSave, false)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--bg-dark)] text-white hover:brightness-110 cursor-pointer transition"
        >
          <Save className="w-3.5 h-3.5 text-[#00B9AA]" />
          {isEn ? 'Save Drill' : '保存项目'}
        </button>
        <button
          type="button"
          onClick={() => onSave(sanitizedForSave, true)}
          className="ms-btn-primary inline-flex items-center gap-1.5 px-5 py-2 text-xs"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          {isEn ? 'Save & Play' : '保存并立即游玩'}
        </button>
      </div>
    </div>
  );

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      lang={effectiveLang}
      darkHeader
      eyebrow="SCENARIO EDITOR"
      title={
        isEditingExisting
          ? isEn
            ? 'Edit Custom Drill'
            : '编辑自定义项目'
          : isCloning
            ? isEn
              ? `Clone: ${localizeScenario(initialScenario, 'en-US').name}`
              : `克隆项目：${initialScenario.name}`
            : isEn
              ? 'New Custom Drill'
              : '新建自定义训练项目'
      }
      subtitle={isEn ? 'Customize targets, spawn area, movement, and counter-strafe rules, then share by link or JSON' : '自由定制目标形态、刷新空间、移动轨迹、急停惩罚与链接 / JSON 分享配置'}
      maxWidthClass="max-w-6xl"
      bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden! p-0"
      footer={footer}
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto ms-scroll lg:flex-row lg:overflow-hidden max-h-[min(700px,calc(92vh-148px))]">
        {/* Left Scrollable Form */}
        <div className="min-h-0 shrink-0 lg:w-7/12 lg:shrink lg:overflow-y-auto ms-scroll p-4 sm:p-5 space-y-4 bg-[var(--bg-panel)]">
          {/* Basic Info */}
          <section className="p-4 rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)] space-y-3">
            <h3 className="text-xs font-bold text-[var(--text-primary)] pb-1.5 border-b border-[var(--border-main)]">
              {isEn ? 'Basics & Tags' : '基础信息与标签'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--text-secondary)]">{isEn ? 'Drill Name' : '项目名称'}</label>
                <input
                  type="text"
                  maxLength={40}
                  value={draft.name}
                  onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder={isEn ? 'e.g. Tiny Six-Sphere Micro' : '例如：极小六球微调'}
                  className="w-full px-3 py-1.5 text-xs font-semibold rounded-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-red)]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--text-secondary)]">{isEn ? 'Subtitle' : '副标题'}</label>
                <input
                  type="text"
                  maxLength={60}
                  value={draft.subtitle}
                  onChange={(e) => setDraft((prev) => ({ ...prev, subtitle: e.target.value }))}
                  placeholder={isEn ? 'What this drill trains, in one line' : '一句话概括训练重点'}
                  className="w-full px-3 py-1.5 text-xs rounded-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-red)]"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[var(--text-secondary)]">{isEn ? 'Description' : '详细说明'}</label>
              <textarea
                rows={2}
                maxLength={220}
                value={draft.description}
                onChange={(e) => setDraft((prev) => ({ ...prev, description: e.target.value }))}
                className="w-full px-3 py-1.5 text-xs rounded-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] text-[var(--text-primary)] resize-none focus:outline-none focus:border-[var(--accent-red)]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-[var(--text-secondary)]">
                {isEn ? 'Tags (pick any; "Custom" is always on)' : '分类标签（多选，「自定义」必选）'}
              </label>
              <div className="flex flex-wrap gap-1.5">
                {ALL_TAGS.map((tag) => {
                  const active = draft.tags.includes(tag);
                  const locked = tag === '自定义';
                  return (
                    <button
                      key={tag}
                      type="button"
                      disabled={locked}
                      onClick={() => toggleTag(tag)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition ${
                        locked
                          ? 'bg-[var(--accent-teal)] text-white border-[var(--accent-teal)] cursor-not-allowed'
                          : active
                            ? 'bg-[var(--bg-dark)] text-white border-[var(--bg-dark)] cursor-pointer'
                            : 'bg-[var(--bg-panel)] text-[var(--text-secondary)] border-[var(--border-main)] hover:border-[var(--border-strong)] cursor-pointer'
                      }`}
                    >
                      {formatTag(effectiveLang, tag)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-[var(--text-secondary)]">{isEn ? 'Icon' : '项目图标'}</label>
              <div className="flex flex-wrap gap-1.5">
                {ICON_OPTIONS.map((ic) => {
                  const active = draft.icon === ic;
                  return (
                    <button
                      key={ic}
                      type="button"
                      title={ic}
                      onClick={() => setDraft((prev) => ({ ...prev, icon: ic }))}
                      className={`w-7 h-7 rounded-md border flex items-center justify-center cursor-pointer transition ${
                        active
                          ? 'bg-[var(--bg-dark)] text-[var(--accent-red)] border-[var(--accent-red)]'
                          : 'bg-[var(--bg-panel)] text-[var(--text-secondary)] border-[var(--border-main)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <ScenarioIcon icon={ic} className="w-3.5 h-3.5" />
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Mode, Arena & Target Shape */}
          <section className="p-4 rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)] space-y-3">
            <h3 className="text-xs font-bold text-[var(--text-primary)] pb-1.5 border-b border-[var(--border-main)]">
              {isEn ? 'Mode, Arena & Targets' : '模式、场地与目标属性'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--text-secondary)]">{isEn ? 'Scoring Mode' : '计分模式'}</label>
                <select
                  value={draft.scoringMode}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, scoringMode: e.target.value as ScoringMode }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] text-[var(--text-primary)]"
                >
                  {SCORING_MODES.map((m) => (
                    <option key={m.value} value={m.value}>
                      {formatOption(m, isEn)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--text-secondary)]">{isEn ? 'Arena Layout' : '场地布局'}</label>
                <select
                  value={draft.arena}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, arena: e.target.value as ArenaLayout }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] text-[var(--text-primary)]"
                >
                  {ARENA_LAYOUTS.map((a) => (
                    <option key={a.value} value={a.value}>
                      {formatOption(a, isEn)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--text-secondary)]">{isEn ? 'Target Shape' : '目标形态'}</label>
                <select
                  value={draft.targetShape}
                  onChange={(e) => {
                    const shape = e.target.value as TargetShape;
                    setDraft((prev) => ({
                      ...prev,
                      targetShape: shape,
                      targetRadius: shape === 'bot' ? 1.0 : shape === 'grid_number' ? 0.85 : 0.36,
                      spawnCenterY: shape === 'bot' ? 0 : 2.4,
                      spawnHeight: shape === 'bot' ? 0 : 4.5,
                    }));
                  }}
                  className="w-full px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] text-[var(--text-primary)]"
                >
                  {TARGET_SHAPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {formatOption(t, isEn)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <NumField
                label={isEn ? 'Targets at Once' : '同时数量'}
                value={draft.targetCount}
                min={1}
                max={24}
                step={1}
                unit={isEn ? undefined : '个'}
                onChange={(v) => setDraft((prev) => ({ ...prev, targetCount: Math.round(v) }))}
              />
              <div className="space-y-1">
                <NumField
                  label={
                    draft.targetShape === 'bot'
                      ? isEn
                        ? 'Body Scale'
                        : '体型比例'
                      : isEn
                        ? 'Target Radius'
                        : '目标半径'
                  }
                  value={draft.targetRadius}
                  min={draft.targetShape === 'bot' ? 0.4 : 0.06}
                  max={draft.targetShape === 'bot' ? 1.8 : 1.2}
                  step={draft.targetShape === 'bot' ? 0.02 : 0.01}
                  unit={
                    sphereAngularDeg !== null
                      ? `m · ${sphereAngularDeg.toFixed(2)}°`
                      : draft.targetShape === 'bot'
                        ? '×'
                        : 'm'
                  }
                  onChange={(v) => setDraft((prev) => ({ ...prev, targetRadius: v }))}
                />
                {sphereAngularDeg !== null ? (
                  <div className="flex items-center justify-between text-[10px] font-mono-num text-[var(--accent-teal)] px-0.5">
                    <span>{isEn ? 'Angular Size' : '角直径'}</span>
                    <span className="font-bold">{sphereAngularDeg.toFixed(2)}°</span>
                  </div>
                ) : null}
              </div>
              <NumField
                label={isEn ? 'Health' : '生命值 HP'}
                value={draft.targetHp}
                min={1}
                max={99999}
                step={1}
                unit="HP"
                onChange={(v) => setDraft((prev) => ({ ...prev, targetHp: Math.round(v) }))}
              />
              <NumField
                label={isEn ? 'Default Duration' : '默认时长'}
                value={draft.defaultDurationSec}
                min={10}
                max={180}
                step={5}
                unit={isEn ? 'sec' : '秒'}
                onChange={(v) =>
                  setDraft((prev) => ({ ...prev, defaultDurationSec: Math.round(v) }))
                }
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1.5 text-[10px]">
                <span className="text-[var(--text-muted)]">{isEn ? 'HP presets:' : 'HP 快捷：'}</span>
                {[
                  { v: 1, l: isEn ? '1 (one shot)' : '1 (一枪)' },
                  { v: 100, l: '100' },
                  { v: 150, l: '150' },
                  { v: 99999, l: isEn ? 'Endless tracking' : '无限跟枪' },
                ].map((p) => (
                  <button
                    key={p.v}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, targetHp: p.v }))}
                    className={`px-2 py-0.5 rounded border font-mono-num cursor-pointer ${
                      draft.targetHp === p.v
                        ? 'bg-[var(--bg-dark)] text-white border-[var(--bg-dark)]'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-transparent hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {p.l}
                  </button>
                ))}
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.headshotOnly}
                  onChange={(e) => setDraft((prev) => ({ ...prev, headshotOnly: e.target.checked }))}
                  className="w-3.5 h-3.5 accent-[var(--accent-red)]"
                />
                <span>{isEn ? 'Headshots only' : '仅爆头有效'}</span>
              </label>
            </div>
          </section>

          {/* Spatial Spawn Bounds */}
          <section className="p-4 rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)] space-y-3">
            <h3 className="text-xs font-bold text-[var(--text-primary)] pb-1.5 border-b border-[var(--border-main)]">
              {isEn ? 'Spawn Area & Spacing' : '刷新空间与间距'}
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <NumField
                label={isEn ? 'Min Distance' : '最小距离'}
                value={draft.distanceMin}
                min={5}
                max={45}
                step={0.5}
                unit="m"
                onChange={(v) =>
                  setDraft((prev) => ({
                    ...prev,
                    distanceMin: v,
                    distanceMax: Math.max(v, prev.distanceMax),
                  }))
                }
              />
              <NumField
                label={isEn ? 'Max Distance' : '最大距离'}
                value={draft.distanceMax}
                min={5}
                max={45}
                step={0.5}
                unit="m"
                onChange={(v) =>
                  setDraft((prev) => ({
                    ...prev,
                    distanceMin: Math.min(prev.distanceMin, v),
                    distanceMax: v,
                  }))
                }
              />
              <NumField
                label={isEn ? 'Min Spacing' : '最小间距'}
                value={draft.minSpacing}
                min={0.3}
                max={12}
                step={0.1}
                unit="m"
                onChange={(v) => setDraft((prev) => ({ ...prev, minSpacing: v }))}
              />
              <NumField
                label={isEn ? 'Spawn Width' : '刷新宽度'}
                value={draft.spawnWidth}
                min={1}
                max={28}
                step={0.5}
                unit="m"
                onChange={(v) => setDraft((prev) => ({ ...prev, spawnWidth: v }))}
              />
              <NumField
                label={isEn ? 'Spawn Height' : '刷新高度'}
                value={draft.spawnHeight}
                min={0}
                max={12}
                step={0.2}
                unit="m"
                onChange={(v) => setDraft((prev) => ({ ...prev, spawnHeight: v }))}
              />
              <NumField
                label={isEn ? 'Center Height (Y)' : '中心高度 Y'}
                value={draft.spawnCenterY}
                min={0}
                max={8}
                step={0.1}
                unit="m"
                onChange={(v) => setDraft((prev) => ({ ...prev, spawnCenterY: v }))}
              />
            </div>
          </section>

          {/* Movement & Timing */}
          <section className="p-4 rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)] space-y-3">
            <h3 className="text-xs font-bold text-[var(--text-primary)] pb-1.5 border-b border-[var(--border-main)]">
              {isEn ? 'Movement & Spawn Timing' : '运动轨迹与刷新节奏'}
            </h3>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[var(--text-secondary)]">
                {isEn
                  ? `Movement Pattern (${MOVEMENT_PATTERNS.length} available)`
                  : `运动模式（全部 ${MOVEMENT_PATTERNS.length} 种）`}
              </label>
              <select
                value={draft.movement}
                onChange={(e) => {
                  const mv = e.target.value as MovementPattern;
                  setDraft((prev) => ({
                    ...prev,
                    movement: mv,
                    speedMin:
                      mv !== 'static' && mv !== 'center_return' && prev.speedMax === 0
                        ? 2.8
                        : prev.speedMin,
                    speedMax:
                      mv !== 'static' && mv !== 'center_return' && prev.speedMax === 0
                        ? 4.8
                        : prev.speedMax,
                  }));
                }}
                className="w-full px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] text-[var(--text-primary)]"
              >
                {MOVEMENT_PATTERNS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {formatOption(p, isEn)}
                  </option>
                ))}
              </select>
            </div>

            <div className={`grid grid-cols-2 sm:grid-cols-4 gap-3 ${isMoving ? '' : 'opacity-50'}`}>
              <NumField
                label={isEn ? 'Min Speed' : '速度 Min'}
                value={draft.speedMin}
                min={0}
                max={14}
                step={0.2}
                unit="m/s"
                onChange={(v) =>
                  setDraft((prev) => ({
                    ...prev,
                    speedMin: v,
                    speedMax: Math.max(v, prev.speedMax),
                  }))
                }
              />
              <NumField
                label={isEn ? 'Max Speed' : '速度 Max'}
                value={draft.speedMax}
                min={0}
                max={14}
                step={0.2}
                unit="m/s"
                onChange={(v) =>
                  setDraft((prev) => ({
                    ...prev,
                    speedMin: Math.min(prev.speedMin, v),
                    speedMax: v,
                  }))
                }
              />
              <NumField
                label={isEn ? 'Min Turn Interval' : '变向间隔 Min'}
                value={draft.strafeIntervalMin}
                min={0}
                max={6}
                step={0.05}
                unit="s"
                onChange={(v) =>
                  setDraft((prev) => ({
                    ...prev,
                    strafeIntervalMin: v,
                    strafeIntervalMax: Math.max(v, prev.strafeIntervalMax),
                  }))
                }
              />
              <NumField
                label={isEn ? 'Max Turn Interval' : '变向间隔 Max'}
                value={draft.strafeIntervalMax}
                min={0}
                max={6}
                step={0.05}
                unit="s"
                onChange={(v) =>
                  setDraft((prev) => ({
                    ...prev,
                    strafeIntervalMin: Math.min(prev.strafeIntervalMin, v),
                    strafeIntervalMax: v,
                  }))
                }
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <NumField
                label={isEn ? 'Min Spawn Delay' : '反应刷新延迟 Min'}
                value={draft.spawnDelayMinMs}
                min={0}
                max={4000}
                step={50}
                unit="ms"
                onChange={(v) =>
                  setDraft((prev) => ({
                    ...prev,
                    spawnDelayMinMs: Math.round(v),
                    spawnDelayMaxMs: Math.max(Math.round(v), prev.spawnDelayMaxMs),
                  }))
                }
              />
              <NumField
                label={isEn ? 'Max Spawn Delay' : '反应刷新延迟 Max'}
                value={draft.spawnDelayMaxMs}
                min={0}
                max={4000}
                step={50}
                unit="ms"
                onChange={(v) =>
                  setDraft((prev) => ({
                    ...prev,
                    spawnDelayMinMs: Math.min(prev.spawnDelayMinMs, Math.round(v)),
                    spawnDelayMaxMs: Math.round(v),
                  }))
                }
              />
              <NumField
                label={isEn ? 'Target Lifetime (0 = forever)' : '目标存活超时（0=永久）'}
                value={draft.targetLifetimeSec}
                min={0}
                max={15}
                step={0.1}
                unit="s"
                onChange={(v) => setDraft((prev) => ({ ...prev, targetLifetimeSec: v }))}
              />
            </div>
          </section>

          {/* Tactical Rules & Weapon Lock */}
          <section className="p-4 rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)] space-y-3">
            <h3 className="text-xs font-bold text-[var(--text-primary)] pb-1.5 border-b border-[var(--border-main)]">
              {isEn ? 'Tactical Rules & Weapon Lock' : '战术规则与武器限制'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-main)] cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">{isEn ? 'Allow WASD Movement' : '允许 WASD 移动'}</div>
                  <div className="text-[10px] text-[var(--text-muted)]">{isEn ? 'Lets you move and strafe in the range' : '解锁玩家靶场走位与横拉'}</div>
                </div>
                <input
                  type="checkbox"
                  checked={draft.allowPlayerMove}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, allowPlayerMove: e.target.checked }))
                  }
                  className="w-4 h-4 accent-[var(--accent-red)]"
                />
              </label>

              <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-main)] cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">{isEn ? 'Movement Spread Penalty' : '启用急停弹道惩罚'}</div>
                  <div className="text-[10px] text-[var(--text-muted)]">{isEn ? 'Shots fired while moving spread realistically' : '移动中开火产生真实跑打扩散'}</div>
                </div>
                <input
                  type="checkbox"
                  checked={draft.requireCounterStrafe}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, requireCounterStrafe: e.target.checked }))
                  }
                  className="w-4 h-4 accent-[var(--accent-red)]"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--text-secondary)]">{isEn ? 'Weapon Lock' : '锁定武器'}</label>
                <select
                  value={draft.forcedWeapon ?? ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDraft((prev) => ({
                      ...prev,
                      forcedWeapon: val ? (val as WeaponId) : undefined,
                    }));
                  }}
                  className="w-full px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] text-[var(--text-primary)]"
                >
                  <option value="">{isEn ? 'None (use your current weapon)' : '不锁定（使用玩家当前武器）'}</option>
                  {WEAPON_IDS.map((wId) => (
                    <option key={wId} value={wId}>
                      {formatWeaponName(wId, isEn)}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-main)] cursor-pointer">
                <span className="text-xs font-semibold text-[var(--text-primary)]">{isEn ? 'Require Scope (Sniper / ADS)' : '强制开镜（狙击/ADS）'}</span>
                <input
                  type="checkbox"
                  checked={Boolean(draft.requireScope)}
                  onChange={(e) => setDraft((prev) => ({ ...prev, requireScope: e.target.checked }))}
                  className="w-4 h-4 accent-[var(--accent-teal)]"
                />
              </label>
            </div>
          </section>

          {/* v2 Declarative Scenario Behavior (Collapsible) */}
          <section className="rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowAdvancedRules((prev) => !prev)}
              className="w-full flex items-center justify-between gap-2 px-4 py-3 text-left hover:bg-[var(--bg-subtle)]/60 cursor-pointer transition"
            >
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-bold text-[var(--text-primary)]">
                  {isEn ? 'Advanced Spawns & Behavior (v2/v3)' : '进阶刷点与战术行为（v2/v3）'}
                </h3>
                <span className="px-1.5 py-0.5 rounded bg-[var(--accent-teal-soft)] text-[var(--accent-teal)] text-[10px] font-semibold">
                  {isEn ? 'Optional' : '可选配置'}
                </span>
              </div>
              {showAdvancedRules ? (
                <ChevronUp className="w-4 h-4 text-[var(--text-muted)]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[var(--text-muted)]" />
              )}
            </button>

            {showAdvancedRules ? (
              <div className="px-4 pb-4 pt-2 border-t border-[var(--border-main)] space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-[var(--text-secondary)]">
                      {isEn ? 'Spawn Layout (spawnStyle)' : '刷点布局（spawnStyle）'}
                    </label>
                    <select
                      value={draft.spawnStyle ?? 'default'}
                      onChange={(e) => {
                        const val = e.target.value as SpawnStyle;
                        setDraft((prev) => ({
                          ...prev,
                          spawnStyle: val === 'default' ? undefined : val,
                        }));
                      }}
                      className="w-full px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] text-[var(--text-primary)]"
                    >
                      {SPAWN_STYLES.map((st) => (
                        <option key={st.value} value={st.value}>
                          {formatOption(st, isEn)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="flex items-center justify-between text-[11px] font-medium text-[var(--text-secondary)]">
                      <span>{isEn ? 'Suggested BPM' : '推荐节拍 BPM'}</span>
                      <span className="text-[10px] text-[var(--text-muted)]">{isEn ? 'Optional, 60–220' : '可选 60–220'}</span>
                    </label>
                    <input
                      type="number"
                      min={60}
                      max={220}
                      step={1}
                      value={bpmText}
                      placeholder={isEn ? 'Blank = none' : '留空 = 不指定'}
                      onChange={(e) => {
                        const val = e.target.value;
                        setBpmText(val);
                        if (!val.trim()) {
                          setDraft((prev) => ({ ...prev, recommendedBpm: undefined }));
                          return;
                        }
                        const num = Number(val);
                        if (Number.isFinite(num)) {
                          setDraft((prev) => ({ ...prev, recommendedBpm: Math.round(num) }));
                        }
                      }}
                      onBlur={() => {
                        if (!bpmText.trim()) {
                          setBpmText('');
                          setDraft((prev) => ({ ...prev, recommendedBpm: undefined }));
                          return;
                        }
                        const num = Number(bpmText);
                        if (!Number.isFinite(num)) {
                          setBpmText(
                            draft.recommendedBpm !== undefined ? String(draft.recommendedBpm) : '',
                          );
                          return;
                        }
                        const clamped = Math.round(Math.max(60, Math.min(220, num)));
                        setBpmText(String(clamped));
                        setDraft((prev) => ({ ...prev, recommendedBpm: clamped }));
                      }}
                      className="w-full px-2.5 py-1.5 text-xs font-mono-num font-bold rounded-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] text-[var(--text-primary)] placeholder:font-normal placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-teal)]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-main)] cursor-pointer">
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-[var(--text-primary)]">
                        {isEn ? 'Measure Pre-Aim Error' : '统计出掩体预瞄误差'}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">{isEn ? 'Records crosshair offset on first sight' : '记录首帧准星偏角'}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(draft.measurePreaim)}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, measurePreaim: e.target.checked }))
                      }
                      className="w-3.5 h-3.5 shrink-0 accent-[var(--accent-teal)]"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-main)] cursor-pointer">
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-[var(--text-primary)]">
                        {isEn ? 'Bot Counter-Strafe Pause' : '机器人急停停顿'}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">{isEn ? 'Bots pause briefly when turning' : '变向时短暂停顿对枪'}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(draft.botCounterStrafePause)}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, botCounterStrafePause: e.target.checked }))
                      }
                      className="w-3.5 h-3.5 shrink-0 accent-[var(--accent-teal)]"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-main)] cursor-pointer">
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-[var(--text-primary)]">
                        {isEn ? 'Burst Recoil' : '启用短点射后坐力'}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">{isEn ? '2–4 round rifle kick and recovery' : '2–4 发步枪上跳回正'}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(draft.enableRecoilPattern)}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, enableRecoilPattern: e.target.checked }))
                      }
                      className="w-3.5 h-3.5 shrink-0 accent-[var(--accent-red)]"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-main)] cursor-pointer">
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-[var(--text-primary)]">
                        {isEn ? 'Shrink Over Time' : '限时收缩'}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">
                        shrinkOverLifetime
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(draft.shrinkOverLifetime)}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, shrinkOverLifetime: e.target.checked }))
                      }
                      className="w-3.5 h-3.5 shrink-0 accent-[var(--accent-teal)]"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-main)] cursor-pointer">
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-[var(--text-primary)]">
                        {isEn ? 'Grow & Pop' : '波次膨胀爆裂'}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">growAndPop</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(draft.growAndPop)}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, growAndPop: e.target.checked }))
                      }
                      className="w-3.5 h-3.5 shrink-0 accent-[var(--accent-teal)]"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-main)] cursor-pointer">
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-[var(--text-primary)]">
                        {isEn ? 'Two-Color Decision' : '双色决策'}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">decisionMode</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(draft.decisionMode)}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, decisionMode: e.target.checked }))
                      }
                      className="w-3.5 h-3.5 shrink-0 accent-[var(--accent-red)]"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-main)] cursor-pointer">
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-[var(--text-primary)]">
                        {isEn ? 'Visual Detection' : '视觉检测纯反应'}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">detectionMode</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(draft.detectionMode)}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, detectionMode: e.target.checked }))
                      }
                      className="w-3.5 h-3.5 shrink-0 accent-[var(--accent-red)]"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-main)] cursor-pointer">
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-[var(--text-primary)]">
                        {isEn ? '3D Laser Guide' : '3D 激光引导线'}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">lineTraceGuide</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(draft.lineTraceGuide)}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, lineTraceGuide: e.target.checked }))
                      }
                      className="w-3.5 h-3.5 shrink-0 accent-[var(--accent-teal)]"
                    />
                  </label>
                </div>
              </div>
            ) : null}
          </section>
        </div>

        {/* Right Sticky Live Preview + Summary + JSON & Share Tools */}
        <aside className="min-h-0 shrink-0 lg:w-5/12 lg:shrink border-t lg:border-t-0 lg:border-l border-[var(--border-main)] bg-[var(--bg-subtle)] p-4 sm:p-5 lg:overflow-y-auto ms-scroll space-y-4">
          <div className="rounded-xl overflow-hidden border border-[var(--border-strong)] bg-[var(--bg-card)] shadow-[var(--shadow-card)]">
            <div className="relative bg-[var(--bg-range)]">
              <LocalizedScenarioPreview
                isEn={isEn}
                scenario={sanitizedForSave}
                sceneSettings={sceneSettings}
                animate
                height={186}
                className="w-full block"
              />
              <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded text-[10px] font-bold bg-[#00B9AA] text-white shadow-xs">
                LIVE PREVIEW
              </span>
            </div>
            <div className="p-3.5 space-y-2">
              <div className="flex items-center gap-2">
                <ScenarioIcon icon={draft.icon} className="w-4 h-4 text-[var(--accent-red)]" />
                <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                  {sanitizedForSave.name}
                </div>
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                {sanitizedForSave.subtitle}
              </div>
              <div className="flex flex-wrap gap-1 pt-1">
                {sanitizedForSave.tags.map((t) => (
                  <span
                    key={t}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                      t === '自定义'
                        ? 'bg-[var(--accent-teal-soft)] text-[var(--accent-teal)]'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {formatTag(effectiveLang, t)}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Quick Parameter Summary */}
          <div className="p-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)] space-y-2">
            <div className="text-[11px] font-bold text-[var(--text-primary)]">{isEn ? 'Summary' : '参数速览'}</div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">{isEn ? 'Mode' : '模式'}</span>
                <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                  {draft.scoringMode}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">{isEn ? 'Shape' : '形态'}</span>
                <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                  {draft.targetShape} × {draft.targetCount}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">{isEn ? 'Distance' : '距离'}</span>
                <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                  {sanitizedForSave.distanceMin}–{sanitizedForSave.distanceMax}m
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">{isEn ? 'Movement' : '运动'}</span>
                <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                  {draft.movement}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">{isEn ? 'Speed' : '速度'}</span>
                <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                  {isMoving ? `${sanitizedForSave.speedMin}–${sanitizedForSave.speedMax} m/s` : isEn ? 'Static' : '静止'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">{isEn ? 'HP / Time' : 'HP / 时长'}</span>
                <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                  {draft.targetHp >= 99999 ? '∞' : draft.targetHp} / {draft.defaultDurationSec}s
                </span>
              </div>
              {sphereAngularDeg !== null ? (
                <div className="flex justify-between col-span-2 pt-1 border-t border-[var(--border-main)]">
                  <span className="text-[var(--text-muted)]">{isEn ? 'Radius / Angular Size' : '球体半径 / 角直径'}</span>
                  <span className="font-mono-num font-semibold text-[var(--accent-teal)]">
                    {draft.targetRadius.toFixed(2)}m · {sphereAngularDeg.toFixed(2)}°
                  </span>
                </div>
              ) : null}
            </div>
          </div>

          {/* Share Link & JSON Export / Paste Import */}
          <div className="p-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-main)] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-[var(--text-primary)]">
                {isEn ? 'Share Link / JSON' : '分享链接 / JSON 导入导出'}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCopyShareUrl}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold border border-[var(--accent-teal)]/45 bg-[var(--accent-teal-soft)] text-[var(--accent-teal)] hover:brightness-95 cursor-pointer"
                >
                  {copiedShare ? (
                    <>
                      <Check className="w-3 h-3" />
                      {isEn ? 'Link Copied' : '已复制链接'}
                    </>
                  ) : (
                    <>
                      <Link2 className="w-3 h-3" />
                      {isEn ? 'Copy Share Link' : '复制分享链接'}
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleCopyJson}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold border border-[var(--border-main)] bg-[var(--bg-panel)] text-[var(--text-primary)] hover:border-[var(--accent-teal)] cursor-pointer"
                >
                  {copiedJson ? (
                    <>
                      <Check className="w-3 h-3 text-[var(--accent-teal)]" />
                      {isEn ? 'Copied' : '已复制'}
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      {isEn ? 'Copy JSON' : '复制 JSON'}
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadJson}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold border border-[var(--border-main)] bg-[var(--bg-panel)] text-[var(--text-primary)] hover:border-[var(--accent-red)] cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  {isEn ? 'Download JSON' : '下载 JSON'}
                </button>
              </div>
            </div>

            <textarea
              rows={4}
              value={jsonPaste}
              onChange={(e) => setJsonPaste(e.target.value)}
              placeholder={isEn ? 'Paste drill JSON or a #scenario=... share link here' : '在此粘贴他人分享的项目 JSON 代码或 #scenario=... 分享链接...'}
              className="w-full px-2.5 py-1.5 text-[10px] font-mono-num rounded-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] text-[var(--text-primary)] resize-none focus:outline-none focus:border-[var(--accent-teal)]"
            />
            <button
              type="button"
              disabled={!jsonPaste.trim()}
              onClick={handleApplyPasteJson}
              className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold border border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:border-[var(--accent-teal)] disabled:opacity-45 cursor-pointer transition"
            >
              <Upload className="w-3.5 h-3.5" />
              {isEn ? 'Import into This Form' : '粘贴导入到当前表单'}
            </button>

            {jsonFeedback ? (
              <div
                className={`text-[11px] px-2.5 py-1.5 rounded-lg font-medium ${
                  jsonFeedback.ok
                    ? 'bg-[var(--accent-teal-soft)] text-[var(--accent-teal)]'
                    : 'bg-[var(--accent-red-soft)] text-[var(--accent-red)]'
                }`}
              >
                {jsonFeedback.text}
              </div>
            ) : null}
          </div>
        </aside>
      </div>
    </ModalShell>
  );
}
