import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Clock,
  Copy,
  Download,
  Edit3,
  Layers,
  MapPin,
  Play,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { formatTag } from '../../core/i18n';
import { formatDurationClock } from '../../core/keyLabels';
import { resolvePlaylistLocale } from '../../core/playlists';
import { PREAIM_ROUTE_CATALOG } from '../../core/preaimCatalog';
import type { PreaimRouteId, PreaimSpawnMode, PreaimThreatLevel } from '../../core/preaimTypes';
import { buildWeaknessPrescription } from '../../core/prescription';
import type {
  AppLanguage,
  PlaylistItem,
  PlaylistTier,
  RunTelemetry,
  ScenarioConfig,
  TrainingPlaylist,
  WeaponId,
} from '../../core/types';
import { ModalShell } from '../common/ModalShell';
import { PlaylistArtwork } from '../common/PlaylistArtwork';
import { ScenarioIcon } from '../common/ScenarioIcon';

export interface PlaylistsModalProps {
  open: boolean;
  lang?: AppLanguage;
  playlists: TrainingPlaylist[];
  scenarios: ScenarioConfig[];
  history?: RunTelemetry[];
  onClose: () => void;
  onStartPlaylist: (playlist: TrainingPlaylist) => void;
  onSaveCustomPlaylist: (playlist: TrainingPlaylist) => void;
  onDeleteCustomPlaylist: (playlistId: string) => void;
}

type IllustrationKind = TrainingPlaylist['illustration'];
type PlaylistFilterTab = 'all' | PlaylistTier | 'custom';

const PLAYLIST_TIER_TABS: Array<{ id: PlaylistFilterTab; label: string; labelEn: string }> = [
  { id: 'all', label: '全部', labelEn: 'All' },
  { id: 'beginner', label: '新手入门', labelEn: 'Beginner' },
  { id: 'intermediate', label: '进阶突破', labelEn: 'Intermediate' },
  { id: 'advanced', label: '高手精修', labelEn: 'Advanced' },
  { id: 'aimlab', label: 'AimLab 经典', labelEn: 'AimLab Classic' },
  { id: 'specialty', label: '专项训练', labelEn: 'Specialty' },
  { id: 'custom', label: '自建', labelEn: 'Custom' },
];

const WEAPON_OPTIONS: Array<{ id: WeaponId; zh: string; en: string }> = [
  { id: 'vandal', zh: '狂徒 Vandal', en: 'Vandal' },
  { id: 'phantom', zh: '幻影 Phantom', en: 'Phantom' },
  { id: 'guardian', zh: '戍卫 Guardian', en: 'Guardian' },
  { id: 'stinger', zh: '蜂刺 Stinger', en: 'Stinger' },
  { id: 'sheriff', zh: '正义 Sheriff', en: 'Sheriff' },
  { id: 'marshal', zh: '飞将 Marshal', en: 'Marshal' },
  { id: 'operator', zh: '冥驹 Operator', en: 'Operator' },
  { id: 'odin', zh: '奥丁 Odin', en: 'Odin' },
];

const VALID_WEAPONS = new Set<string>(WEAPON_OPTIONS.map((w) => w.id));

const THREAT_OPTIONS: Array<{ id: PreaimThreatLevel; zh: string; en: string }> = [
  { id: 'off', zh: '无反制', en: 'Off' },
  { id: 'normal', zh: '黄金反制', en: 'Gold' },
  { id: 'hard', zh: '神话反制', en: 'Immortal' },
  { id: 'radiant', zh: '赋能反制', en: 'Radiant' },
];

const EXTRA_V6_ROUTE_LABELS: Record<string, { zh: string; en: string }> = {
  'ascent-mid-attack': { zh: '亚海悬城 · 中路控图进攻', en: 'Ascent · Mid Control Attack' },
  'split-mid-attack': { zh: '霓虹町 · 中路邮件室进攻', en: 'Split · Mid Mailroom Attack' },
  'breeze-mid-attack': { zh: '微风岛屿 · 中路石柱进攻', en: 'Breeze · Mid Pillar Attack' },
  'sunset-mid-attack': { zh: '日落之城 · 中路庭院进攻', en: 'Sunset · Mid Courtyard Attack' },
  'haven-b-attack': { zh: '隐世修所 · B 点正面进攻', en: 'Haven · B Site Entry' },
  'lotus-b-attack': { zh: '莲华古城 · B 柱正面突破', en: 'Lotus · B Pillars Entry' },
};

function formatWeaponBadge(weaponId: WeaponId, isEn: boolean): string {
  const found = WEAPON_OPTIONS.find((w) => w.id === weaponId);
  if (!found) return weaponId.toUpperCase();
  return isEn ? found.en : found.zh;
}

function formatThreatBadge(threat: PreaimThreatLevel, isEn: boolean): string | null {
  if (threat === 'off') return null;
  const found = THREAT_OPTIONS.find((t) => t.id === threat);
  if (!found) return null;
  return isEn ? `Threat: ${found.en}` : found.zh;
}

function formatRouteBadge(routeId: PreaimRouteId, isEn: boolean): string {
  const live = PREAIM_ROUTE_CATALOG.find((r) => r.id === routeId);
  if (live) {
    return isEn ? live.nameEn : live.nameZh;
  }
  const fallback = EXTRA_V6_ROUTE_LABELS[routeId];
  if (fallback) return isEn ? fallback.en : fallback.zh;
  return routeId;
}

function getRankBadgeClass(tier?: PlaylistTier, builtIn = true): string {
  if (!builtIn) {
    return 'bg-[var(--accent-teal-soft)] text-[var(--accent-teal)] border-[var(--accent-teal)]/35';
  }
  switch (tier) {
    case 'beginner':
      return 'bg-emerald-500/14 text-emerald-500 border-emerald-500/35';
    case 'intermediate':
      return 'bg-sky-500/14 text-sky-500 border-sky-500/35';
    case 'advanced':
      return 'bg-[var(--accent-red-soft)] text-[var(--accent-red)] border-[var(--accent-red-border)]';
    case 'aimlab':
      return 'bg-[var(--bg-dark)] text-[#5EEAD4] border-[#00B9AA]/45';
    case 'specialty':
    default:
      return 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-main)]';
  }
}

function matchesPlaylistTab(pl: TrainingPlaylist, tab: PlaylistFilterTab): boolean {
  if (tab === 'all') return true;
  if (tab === 'custom') return !pl.builtIn;
  return pl.builtIn && pl.tier === tab;
}

const ILLUSTRATION_OPTIONS: Array<{ kind: IllustrationKind; label: string; labelEn: string }> = [
  { kind: 'comprehensive', label: '综合', labelEn: 'All-Round' },
  { kind: 'warmup', label: '热身', labelEn: 'Warmup' },
  { kind: 'precision', label: '定位', labelEn: 'Precision' },
  { kind: 'tracking', label: '跟枪', labelEn: 'Tracking' },
  { kind: 'switching', label: '转火', labelEn: 'Switching' },
  { kind: 'reaction', label: '反应', labelEn: 'Reflex' },
  { kind: 'strafe', label: '急停', labelEn: 'Strafe' },
  { kind: 'headshot', label: '头线', labelEn: 'Headshot' },
  { kind: 'sniper', label: '狙击', labelEn: 'Sniper' },
  { kind: 'numbers', label: '专注', labelEn: 'Cognition' },
  { kind: 'iso', label: '决斗', labelEn: 'Duel' },
];

const VALID_ILLUSTRATIONS = new Set<string>(ILLUSTRATION_OPTIONS.map((o) => o.kind));

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function sanitizePlaylistItem(it: PlaylistItem): PlaylistItem {
  const out: PlaylistItem = {
    scenarioId: it.scenarioId,
    durationSec: clamp(Math.round(it.durationSec || 45), 15, 300),
    reps: clamp(Math.round(it.reps || 1), 1, 5),
  };
  if (it.preaimRouteId) out.preaimRouteId = it.preaimRouteId;
  if (it.preaimSpawnMode === 'full' || it.preaimSpawnMode === 'random') {
    out.preaimSpawnMode = it.preaimSpawnMode;
  }
  if (
    it.preaimThreatLevel === 'off' ||
    it.preaimThreatLevel === 'normal' ||
    it.preaimThreatLevel === 'hard' ||
    it.preaimThreatLevel === 'radiant'
  ) {
    out.preaimThreatLevel = it.preaimThreatLevel;
  }
  if (it.weaponOverride && VALID_WEAPONS.has(it.weaponOverride)) {
    out.weaponOverride = it.weaponOverride;
  }
  if (typeof it.flashEnabledOverride === 'boolean') {
    out.flashEnabledOverride = it.flashEnabledOverride;
  }
  if (typeof it.goalReps === 'number' && it.goalReps > 0) {
    out.goalReps = clamp(Math.round(it.goalReps), 1, 10);
  }
  if (typeof it.goalKills === 'number' && it.goalKills > 0) {
    out.goalKills = clamp(Math.round(it.goalKills), 1, 200);
  }
  if (it.noteZh) out.noteZh = it.noteZh;
  if (it.noteEn) out.noteEn = it.noteEn;
  return out;
}

function getPlaylistTotals(items: PlaylistItem[]): {
  drillCount: number;
  totalRounds: number;
  totalSec: number;
} {
  let totalRounds = 0;
  let totalSec = 0;
  for (const item of items) {
    const reps = Math.max(1, Math.round(item.reps));
    const dur = Math.max(5, Math.round(item.durationSec));
    totalRounds += reps;
    totalSec += reps * dur;
  }
  return {
    drillCount: items.length,
    totalRounds,
    totalSec,
  };
}

function formatEstimatedMinutes(totalSec: number, isEn = false): string {
  if (totalSec < 60) return isEn ? `${totalSec}s` : `${totalSec} 秒`;
  const mins = totalSec / 60;
  const num = Number.isInteger(mins) ? String(mins) : mins.toFixed(1);
  return isEn ? `${num} min` : `${num} 分钟`;
}

function downloadJsonFile(filename: string, payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function createPlaylistId(): string {
  return `pl-custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

interface BuilderDraft {
  id: string | null;
  name: string;
  subtitle: string;
  description: string;
  illustration: IllustrationKind;
  items: PlaylistItem[];
}

export function PlaylistsModal({
  open,
  lang,
  playlists,
  scenarios,
  history = [],
  onClose,
  onStartPlaylist,
  onSaveCustomPlaylist,
  onDeleteCustomPlaylist,
}: PlaylistsModalProps): React.ReactElement | null {
  const effectiveLang: AppLanguage = lang === 'en-US' ? 'en-US' : 'zh-CN';
  const isEn = effectiveLang === 'en-US';
  const [tierFilter, setTierFilter] = useState<PlaylistFilterTab>('all');
  const [selectedId, setSelectedId] = useState<string>('');
  const [builderOpen, setBuilderOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [scenarioQuery, setScenarioQuery] = useState('');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [draft, setDraft] = useState<BuilderDraft>({
    id: null,
    name: '',
    subtitle: '',
    description: '',
    illustration: 'warmup',
    items: [],
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const scenarioMap = useMemo(() => new Map(scenarios.map((s) => [s.id, s])), [scenarios]);

  const localizedPlaylists = useMemo(
    () => playlists.map((pl) => resolvePlaylistLocale(pl, effectiveLang)),
    [playlists, effectiveLang],
  );

  const prescription = useMemo(
    () => buildWeaknessPrescription(history, scenarios, effectiveLang),
    [history, scenarios, effectiveLang],
  );

  const allRouteOptions = useMemo(() => {
    const seen = new Set<string>();
    const out: Array<{ id: PreaimRouteId; label: string }> = [];
    for (const r of PREAIM_ROUTE_CATALOG) {
      seen.add(r.id);
      out.push({ id: r.id, label: isEn ? r.nameEn : r.nameZh });
    }
    for (const [id, copy] of Object.entries(EXTRA_V6_ROUTE_LABELS)) {
      if (!seen.has(id)) {
        out.push({ id: id as PreaimRouteId, label: isEn ? copy.en : copy.zh });
      }
    }
    return out;
  }, [isEn]);

  const tierCounts = useMemo(() => {
    const counts: Record<PlaylistFilterTab, number> = {
      all: localizedPlaylists.length,
      beginner: 0,
      intermediate: 0,
      advanced: 0,
      aimlab: 0,
      specialty: 0,
      custom: 0,
    };
    for (const pl of localizedPlaylists) {
      if (!pl.builtIn) {
        counts.custom += 1;
      } else if (pl.tier) {
        counts[pl.tier] += 1;
      }
    }
    return counts;
  }, [localizedPlaylists]);

  const filteredPlaylists = useMemo(
    () => localizedPlaylists.filter((pl) => matchesPlaylistTab(pl, tierFilter)),
    [localizedPlaylists, tierFilter],
  );

  // Keep selectedId valid within the active filter whenever playlists, tab, or modal open state changes
  useEffect(() => {
    if (!open) return;
    setConfirmDeleteId(null);
    if (filteredPlaylists.length > 0 && !filteredPlaylists.some((p) => p.id === selectedId)) {
      setSelectedId(filteredPlaylists[0].id);
    } else if (
      filteredPlaylists.length === 0 &&
      localizedPlaylists.length > 0 &&
      !localizedPlaylists.some((p) => p.id === selectedId)
    ) {
      setSelectedId(localizedPlaylists[0].id);
    }
  }, [open, filteredPlaylists, localizedPlaylists, selectedId]);

  useEffect(() => {
    if (!open) {
      setBuilderOpen(false);
      setNotice(null);
      setScenarioQuery('');
    }
  }, [open]);

  const selectedPlaylist = useMemo(
    () =>
      filteredPlaylists.find((p) => p.id === selectedId) ??
      filteredPlaylists[0] ??
      localizedPlaylists.find((p) => p.id === selectedId) ??
      localizedPlaylists[0] ??
      null,
    [filteredPlaylists, localizedPlaylists, selectedId],
  );

  const filteredScenarios = useMemo(() => {
    const q = scenarioQuery.trim().toLowerCase();
    if (!q) return scenarios;
    return scenarios.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.subtitle.toLowerCase().includes(q) ||
        s.tags.some((t) => t.toLowerCase().includes(q) || formatTag(effectiveLang, t).toLowerCase().includes(q)),
    );
  }, [scenarios, scenarioQuery, effectiveLang]);

  if (!open) return null;

  const openNewBuilder = () => {
    const defaultScenario = scenarios[0];
    setDraft({
      id: null,
      name: '',
      subtitle: '',
      description: '',
      illustration: 'warmup',
      items: defaultScenario
        ? [
            {
              scenarioId: defaultScenario.id,
              durationSec: clamp(defaultScenario.defaultDurationSec, 15, 300),
              reps: 1,
              ...(defaultScenario.arena === 'preaim_corridor'
                ? { preaimRouteId: 'ascent-a-main' as PreaimRouteId, preaimSpawnMode: 'full' as const }
                : {}),
            },
          ]
        : [],
    });
    setNotice(null);
    setConfirmDeleteId(null);
    setBuilderOpen(true);
  };

  const openEditBuilder = (pl: TrainingPlaylist, duplicate = false) => {
    setDraft({
      id: duplicate ? null : pl.id,
      name: duplicate ? (isEn ? `${pl.name} (Copy)` : `${pl.name}（副本）`) : pl.name,
      subtitle: pl.subtitle,
      description: pl.description,
      illustration: pl.illustration,
      items: pl.items.map((it) => sanitizePlaylistItem(it)),
    });
    setNotice(null);
    setConfirmDeleteId(null);
    setBuilderOpen(true);
  };

  const handleAddScenarioToDraft = (sc: ScenarioConfig) => {
    setDraft((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          scenarioId: sc.id,
          durationSec: clamp(Math.round(sc.defaultDurationSec || 45), 15, 300),
          reps: 1,
          ...(sc.arena === 'preaim_corridor'
            ? {
                preaimRouteId: 'ascent-a-main' as PreaimRouteId,
                preaimSpawnMode: 'full' as PreaimSpawnMode,
                preaimThreatLevel: 'off' as PreaimThreatLevel,
              }
            : {}),
        },
      ],
    }));
  };

  const handleMoveDraftItem = (idx: number, dir: -1 | 1) => {
    setDraft((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.items.length) return prev;
      const next = [...prev.items];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return { ...prev, items: next };
    });
  };

  const handleUpdateDraftItem = (idx: number, patch: Partial<PlaylistItem>) => {
    setDraft((prev) => {
      const next = [...prev.items];
      const current = next[idx];
      if (!current) return prev;
      const merged: PlaylistItem = {
        ...current,
        ...patch,
        durationSec: clamp(Math.round(patch.durationSec ?? current.durationSec), 15, 300),
        reps: clamp(Math.round(patch.reps ?? current.reps), 1, 5),
      };
      if ('weaponOverride' in patch && !patch.weaponOverride) delete merged.weaponOverride;
      if ('flashEnabledOverride' in patch && patch.flashEnabledOverride === undefined) {
        delete merged.flashEnabledOverride;
      }
      if ('goalReps' in patch && (!patch.goalReps || patch.goalReps <= 0)) delete merged.goalReps;
      if ('goalKills' in patch && (!patch.goalKills || patch.goalKills <= 0)) delete merged.goalKills;
      if ('preaimRouteId' in patch && !patch.preaimRouteId) delete merged.preaimRouteId;
      next[idx] = merged;
      return { ...prev, items: next };
    });
  };

  const handleRemoveDraftItem = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== idx),
    }));
  };

  const buildPlaylistFromDraft = (): TrainingPlaylist | null => {
    const cleanName = draft.name.trim();
    if (!cleanName) {
      setNotice({
        kind: 'err',
        text: isEn ? 'Please enter a playlist name first.' : '请先输入训练清单名称。',
      });
      return null;
    }
    if (draft.items.length === 0) {
      setNotice({
        kind: 'err',
        text: isEn ? 'Please add at least 1 drill to the queue.' : '请至少添加 1 个训练项目。',
      });
      return null;
    }
    const totals = getPlaylistTotals(draft.items);
    const autoSub = isEn
      ? `${totals.drillCount} Drills · ${formatEstimatedMinutes(totals.totalSec, true)}`
      : `${totals.drillCount} 项训练 · ${formatEstimatedMinutes(totals.totalSec, false)}`;
    return {
      id: draft.id ?? createPlaylistId(),
      name: cleanName,
      subtitle: draft.subtitle.trim() || autoSub,
      description:
        draft.description.trim() ||
        (isEn
          ? `Custom playlist with ${totals.drillCount} drills (${totals.totalRounds} rounds), est. ${formatEstimatedMinutes(totals.totalSec, true)}.`
          : `自定义训练清单，包含 ${totals.drillCount} 个项目共 ${totals.totalRounds} 轮，预计耗时 ${formatEstimatedMinutes(totals.totalSec, false)}。`),
      illustration: draft.illustration,
      builtIn: false,
      items: draft.items.map((it) => sanitizePlaylistItem(it)),
    };
  };

  const handleSaveDraft = () => {
    const built = buildPlaylistFromDraft();
    if (!built) return;
    onSaveCustomPlaylist(built);
    if (tierFilter !== 'all' && tierFilter !== 'custom') {
      setTierFilter('custom');
    }
    setSelectedId(built.id);
    setBuilderOpen(false);
    setNotice({
      kind: 'ok',
      text: isEn ? `Saved playlist "${built.name}".` : `已保存清单「${built.name}」。`,
    });
  };

  const handleExportPlaylist = (pl: TrainingPlaylist) => {
    const safeName = pl.name.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40) || 'playlist';
    downloadJsonFile(`openaim-playlist-${safeName}.json`, {
      ...pl,
      builtIn: false,
      exportedAt: new Date().toISOString(),
    });
    setNotice({
      kind: 'ok',
      text: isEn ? `Exported JSON: ${pl.name}` : `已导出 JSON：${pl.name}`,
    });
  };

  const handleExportDraft = () => {
    const built = buildPlaylistFromDraft();
    if (!built) return;
    handleExportPlaylist(built);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const raw = JSON.parse(text) as unknown;
      const list = Array.isArray(raw) ? raw : [raw];
      let importedCount = 0;
      let lastImported: TrainingPlaylist | null = null;

      for (const entry of list) {
        if (!entry || typeof entry !== 'object') continue;
        const obj = entry as Partial<TrainingPlaylist>;
        if (typeof obj.name !== 'string' || !obj.name.trim() || !Array.isArray(obj.items)) continue;
        const validItems: PlaylistItem[] = [];
        for (const it of obj.items) {
          if (!it || typeof it !== 'object') continue;
          const sid = (it as Partial<PlaylistItem>).scenarioId;
          if (typeof sid !== 'string' || !sid.trim()) continue;
          if (!scenarioMap.has(sid) && scenarios.length > 0) continue;
          validItems.push(sanitizePlaylistItem(it as PlaylistItem));
        }
        if (validItems.length === 0) continue;

        const totals = getPlaylistTotals(validItems);
        const illustration: IllustrationKind =
          typeof obj.illustration === 'string' && VALID_ILLUSTRATIONS.has(obj.illustration)
            ? (obj.illustration as IllustrationKind)
            : 'comprehensive';

        const imported: TrainingPlaylist = {
          id: createPlaylistId(),
          name: obj.name.trim().slice(0, 48),
          subtitle:
            typeof obj.subtitle === 'string' && obj.subtitle.trim()
              ? obj.subtitle.trim().slice(0, 64)
              : isEn
                ? `${totals.drillCount} Drills · ${formatEstimatedMinutes(totals.totalSec, true)}`
                : `${totals.drillCount} 项训练 · ${formatEstimatedMinutes(totals.totalSec, false)}`,
          description:
            typeof obj.description === 'string' && obj.description.trim()
              ? obj.description.trim().slice(0, 240)
              : isEn
                ? `Imported custom playlist (${totals.drillCount} drills).`
                : `导入的自定义训练清单（${totals.drillCount} 项）。`,
          illustration,
          builtIn: false,
          items: validItems,
        };
        onSaveCustomPlaylist(imported);
        importedCount += 1;
        lastImported = imported;
      }

      if (importedCount === 0) {
        setNotice({
          kind: 'err',
          text: isEn
            ? 'Import failed: invalid JSON format or no drills matching the current scenario library.'
            : '导入失败：JSON 格式无效，或其中没有匹配当前靶场的训练项目。',
        });
        return;
      }

      if (lastImported) {
        if (tierFilter !== 'all' && tierFilter !== 'custom') {
          setTierFilter('custom');
        }
        setSelectedId(lastImported.id);
      }
      setBuilderOpen(false);
      setNotice({
        kind: 'ok',
        text: isEn
          ? `Imported ${importedCount} playlist${importedCount > 1 ? 's' : ''}.`
          : `成功导入 ${importedCount} 个训练清单。`,
      });
    } catch {
      setNotice({
        kind: 'err',
        text: isEn ? 'Import failed: could not parse JSON file.' : '导入失败：无法解析所选 JSON 文件。',
      });
    }
  };

  const handleConfirmDelete = (pl: TrainingPlaylist) => {
    onDeleteCustomPlaylist(pl.id);
    setConfirmDeleteId(null);
    setNotice({
      kind: 'ok',
      text: isEn ? `Deleted custom playlist "${pl.name}".` : `已删除自建清单「${pl.name}」。`,
    });
  };

  const renderItemTacticalBadges = (item: PlaylistItem) => {
    const badges: Array<{ key: string; label: string; tone: 'teal' | 'red' | 'amber' | 'neutral' }> = [];
    if (item.preaimRouteId) {
      badges.push({
        key: 'route',
        label: formatRouteBadge(item.preaimRouteId, isEn),
        tone: 'teal',
      });
    }
    if (item.preaimSpawnMode) {
      badges.push({
        key: 'spawn',
        label:
          item.preaimSpawnMode === 'random'
            ? isEn
              ? 'Random Hold'
              : '随机布防'
            : isEn
              ? 'Full Clear'
              : '全点位',
        tone: item.preaimSpawnMode === 'random' ? 'amber' : 'neutral',
      });
    }
    if (item.preaimThreatLevel && item.preaimThreatLevel !== 'off') {
      const lbl = formatThreatBadge(item.preaimThreatLevel, isEn);
      if (lbl) badges.push({ key: 'threat', label: lbl, tone: 'red' });
    }
    if (item.weaponOverride) {
      badges.push({
        key: 'weapon',
        label: formatWeaponBadge(item.weaponOverride, isEn),
        tone: 'amber',
      });
    }
    if (typeof item.flashEnabledOverride === 'boolean') {
      badges.push({
        key: 'flash',
        label: item.flashEnabledOverride
          ? isEn
            ? 'Flash ON'
            : '背闪: 开'
          : isEn
            ? 'Flash OFF'
            : '背闪: 关',
        tone: item.flashEnabledOverride ? 'teal' : 'neutral',
      });
    }
    if (item.goalReps && item.goalReps > 0) {
      badges.push({
        key: 'goalReps',
        label: isEn
          ? `Goal: ${item.goalReps} Clear${item.goalReps > 1 ? 's' : ''}`
          : `达标: 清 ${item.goalReps} 轮`,
        tone: 'teal',
      });
    }
    if (item.goalKills && item.goalKills > 0) {
      badges.push({
        key: 'goalKills',
        label: isEn ? `Goal: ${item.goalKills} Kills` : `达标: ${item.goalKills} 击杀`,
        tone: 'teal',
      });
    }
    if (badges.length === 0) return null;
    return (
      <div className="mt-1 flex flex-wrap items-center gap-1">
        {badges.map((b) => {
          const cls =
            b.tone === 'teal'
              ? 'border-[var(--accent-teal)]/40 bg-[var(--accent-teal-soft)] text-[var(--accent-teal)]'
              : b.tone === 'red'
                ? 'border-[var(--accent-red-border)] bg-[var(--accent-red-soft)] text-[var(--accent-red)]'
                : b.tone === 'amber'
                  ? 'border-amber-500/40 bg-amber-500/12 text-amber-600'
                  : 'border-[var(--border-main)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]';
          return (
            <span
              key={b.key}
              className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[9.5px] font-semibold leading-none ${cls}`}
            >
              {b.label}
            </span>
          );
        })}
      </div>
    );
  };

  const draftTotals = getPlaylistTotals(draft.items);
  const selectedTotals = selectedPlaylist ? getPlaylistTotals(selectedPlaylist.items) : null;
  const rxTotals = getPlaylistTotals(prescription.playlist.items);

  const footer = builderOpen ? (
    <div className="flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setBuilderOpen(false);
            setNotice(null);
          }}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {isEn ? 'Back to Playlists' : '返回清单列表'}
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
        >
          <Upload className="h-3.5 w-3.5" />
          {isEn ? 'Import JSON' : '导入 JSON'}
        </button>
        <button
          type="button"
          onClick={handleExportDraft}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
        >
          <Download className="h-3.5 w-3.5" />
          {isEn ? 'Export JSON' : '导出 JSON'}
        </button>
      </div>
      <div className="flex items-center gap-2.5">
        <span className="font-mono-num hidden text-xs text-[var(--text-muted)] sm:inline">
          {isEn
            ? `${draftTotals.drillCount} drills · ${draftTotals.totalRounds} rds · ${formatDurationClock(draftTotals.totalSec)}`
            : `${draftTotals.drillCount} 项 · ${draftTotals.totalRounds} 轮 · ${formatDurationClock(draftTotals.totalSec)}`}
        </span>
        <button
          type="button"
          onClick={handleSaveDraft}
          className="ms-btn-primary inline-flex items-center gap-1.5 px-5 py-2 text-xs"
        >
          {draft.id
            ? isEn
              ? 'Save Changes'
              : '保存修改'
            : isEn
              ? 'Create & Save Playlist'
              : '创建并保存清单'}
        </button>
      </div>
    </div>
  ) : (
    <div className="flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={openNewBuilder}
          className="ms-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
        >
          <Plus className="h-3.5 w-3.5" />
          {isEn ? 'New Playlist' : '新建清单'}
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
        >
          <Upload className="h-3.5 w-3.5" />
          {isEn ? 'Import JSON' : '导入 JSON'}
        </button>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="cursor-pointer rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
      >
        {isEn ? 'Close' : '关闭'}
      </button>
    </div>
  );

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      lang={effectiveLang}
      eyebrow={isEn ? 'TRAINING PLAYLISTS & SMART RX' : 'TRAINING LISTS · 训练清单与智能处方'}
      title={
        builderOpen
          ? draft.id
            ? isEn
              ? 'Edit Custom Playlist'
              : '编辑自定义训练清单'
            : isEn
              ? 'New Custom Playlist'
              : '新建自定义训练清单'
          : isEn
            ? 'Training Playlists'
            : '训练清单'
      }
      subtitle={
        builderOpen
          ? isEn
            ? 'Configure per-step routes, weapons, threat pressure, flash overrides, and goal quotas'
            : '自由编排训练项目，支持单步指定预瞄地图路线、强制武器、反制压力、背闪与达标配额'
          : isEn
            ? `${localizedPlaylists.length} playlists (${localizedPlaylists.filter((p) => !p.builtIn).length} custom) · click a card to preview steps`
            : `共 ${localizedPlaylists.length} 个清单（含 ${localizedPlaylists.filter((p) => !p.builtIn).length} 个自建清单），选择左侧卡片预览步骤`
      }
      maxWidthClass="max-w-6xl"
      footer={footer}
      bodyClassName="p-5 space-y-3"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleImportFile}
      />

      {notice && (
        <div
          className="flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium"
          style={
            notice.kind === 'ok'
              ? {
                  background: 'var(--accent-teal-soft)',
                  borderColor: 'rgba(0, 185, 170, 0.45)',
                  color: 'var(--accent-teal)',
                }
              : {
                  background: 'var(--accent-red-soft)',
                  borderColor: 'var(--accent-red-border)',
                  color: 'var(--accent-red)',
                }
          }
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="cursor-pointer opacity-75 hover:opacity-100"
            aria-label={isEn ? 'Dismiss notice' : '关闭提示'}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {!builderOpen ? (
        <div className="space-y-3.5">
          {/* Smart Weakness Prescription Hero Card */}
          <div
            data-testid="smart-weakness-prescription-card"
            className="relative overflow-hidden rounded-2xl border p-3.5 sm:p-4"
            style={{
              background:
                'linear-gradient(125deg, var(--accent-red-soft) 0%, var(--bg-card) 52%, var(--accent-teal-soft) 100%)',
              borderColor:
                prescription.signals.length > 0
                  ? 'var(--accent-red-border)'
                  : 'rgba(0, 185, 170, 0.45)',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-dark)] px-2.5 py-0.5 text-[10px] font-extrabold tracking-wider text-[#5EEAD4] uppercase">
                    <Sparkles className="h-3 w-3 text-[var(--accent-red)]" />
                    {isEn
                      ? 'Smart Weakness Prescription · 5-Min Custom'
                      : '智能弱点处方 · 5 分钟定制'}
                  </span>
                  <span className="font-mono-num text-[11px] font-semibold text-[var(--text-secondary)]">
                    {prescription.sampleRunCount > 0
                      ? isEn
                        ? `Scanned latest ${prescription.sampleRunCount} runs · ${formatEstimatedMinutes(rxTotals.totalSec, true)}`
                        : `已诊断近 ${prescription.sampleRunCount} 局遥测 · 约 ${formatEstimatedMinutes(rxTotals.totalSec, false)}`
                      : isEn
                        ? 'Cold-start baseline scan · 5 min'
                        : '首次排位诊断基线 · 约 5 分钟'}
                  </span>
                </div>

                <div className="flex flex-wrap items-baseline gap-2">
                  <h3 className="text-sm font-extrabold text-[var(--text-primary)] sm:text-base">
                    {prescription.playlist.name}
                  </h3>
                </div>

                {/* Detected diagnostic signal pills */}
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {prescription.signals.length > 0 ? (
                    prescription.signals.map((sig) => (
                      <span
                        key={sig.id}
                        title={isEn ? sig.detailEn : sig.detailZh}
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-red-border)] bg-[var(--bg-card)]/90 px-2.5 py-0.5 text-[11px] font-bold text-[var(--accent-red)] shadow-2xs"
                      >
                        <ShieldAlert className="h-3 w-3 shrink-0" />
                        <span>{isEn ? sig.badgeEn : sig.badgeZh}</span>
                      </span>
                    ))
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-teal)]/45 bg-[var(--bg-card)]/90 px-2.5 py-0.5 text-[11px] font-bold text-[var(--accent-teal)]">
                      <Zap className="h-3 w-3 shrink-0" />
                      <span>
                        {prescription.sampleRunCount > 0
                          ? isEn
                            ? 'All 6 Telemetry Signals Healthy'
                            : '6 项实战遥测指标均健康'
                          : isEn
                            ? '4-Drill Diagnostic Baseline Ready'
                            : '4 项核心维度基线采集就绪'}
                      </span>
                    </span>
                  )}

                  {prescription.playlist.items.map((it, idx) => {
                    const sc = scenarioMap.get(it.scenarioId);
                    return (
                      <span
                        key={`${it.scenarioId}-${idx}`}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--border-main)] bg-[var(--bg-panel)]/85 px-2 py-0.5 text-[10.5px] font-medium text-[var(--text-secondary)]"
                      >
                        <span className="font-mono-num font-bold text-[var(--text-muted)]">
                          {idx + 1}.
                        </span>
                        <span>{sc?.name ?? it.scenarioId}</span>
                      </span>
                    );
                  })}
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openEditBuilder(prescription.playlist, true)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>{isEn ? 'Customize' : '微调处方'}</span>
                </button>
                <button
                  type="button"
                  data-testid="start-prescription-btn"
                  onClick={() => onStartPlaylist(prescription.playlist)}
                  className="ms-btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-extrabold shadow-md"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>{isEn ? 'Start Prescription' : '立即开练处方'}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Left tier filter bar + 4-column scrollable grid of playlist cards */}
            <div className="flex max-h-[52vh] flex-col gap-2.5 lg:col-span-8">
              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                {PLAYLIST_TIER_TABS.map((tab) => {
                  const active = tierFilter === tab.id;
                  const isAimLab = tab.id === 'aimlab';
                  const count = tierCounts[tab.id];
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setTierFilter(tab.id);
                        setConfirmDeleteId(null);
                      }}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-semibold transition ${
                        isAimLab
                          ? active
                            ? 'border-[#00B9AA] bg-[var(--bg-dark)] text-[#5EEAD4] shadow-xs ring-1 ring-[#00B9AA]/40'
                            : 'border-[var(--accent-teal)]/35 bg-[var(--accent-teal-soft)]/55 text-[var(--accent-teal)] hover:border-[var(--accent-teal)]'
                          : active
                            ? 'border-[var(--bg-dark)] bg-[var(--bg-dark)] text-white shadow-xs'
                            : 'border-[var(--border-main)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span>{isEn ? tab.labelEn : tab.label}</span>
                      <span
                        className={`font-mono-num rounded-full px-1.5 py-0 text-[10px] font-bold ${
                          active
                            ? isAimLab
                              ? 'bg-white/12 text-[#5EEAD4]'
                              : 'bg-white/15 text-white/90'
                            : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="ms-scroll min-h-0 flex-1 overflow-y-auto pr-1">
                {filteredPlaylists.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-card)] py-14 text-center">
                    <div className="text-xs font-bold text-[var(--text-primary)]">
                      {tierFilter === 'custom'
                        ? isEn
                          ? 'No custom playlists yet'
                          : '还没有自建训练清单'
                        : isEn
                          ? 'No playlists in this tier'
                          : '当前分段暂无训练清单'}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {tierFilter === 'custom'
                        ? isEn
                          ? 'Click below to create a custom routine, or clone any built-in template.'
                          : '点击下方按钮创建专属热身清单，或从内置模板复制修改。'
                        : isEn
                          ? 'Switch to another tier tab to browse all playlists.'
                          : '可切换其他阶段标签查看全部清单。'}
                    </p>
                    {tierFilter === 'custom' ? (
                      <button
                        type="button"
                        onClick={openNewBuilder}
                        className="ms-btn-primary mt-1 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {isEn ? 'New Playlist' : '新建清单'}
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                    {filteredPlaylists.map((pl) => {
                      const isSelected = selectedPlaylist?.id === pl.id;
                      return (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => {
                            setSelectedId(pl.id);
                            setConfirmDeleteId(null);
                          }}
                          className="group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border text-left transition-all duration-150"
                          style={{
                            background: isSelected ? 'var(--bg-card-hover)' : 'var(--bg-card)',
                            borderColor: isSelected ? 'var(--accent-red)' : 'var(--border-main)',
                            boxShadow: isSelected
                              ? '0 0 0 1px var(--accent-red), 0 8px 20px rgba(255, 70, 85, 0.14)'
                              : 'var(--shadow-card)',
                          }}
                        >
                          <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-[var(--border-main)] bg-[var(--bg-subtle)]">
                            <PlaylistArtwork
                              kind={pl.illustration}
                              className="h-full w-full rounded-none border-0 transition-transform duration-200 group-hover:scale-[1.03]"
                            />
                            {!pl.builtIn && (
                              <span className="absolute top-1.5 left-1.5 rounded-md bg-[var(--accent-teal)] px-1.5 py-0.5 text-[9px] font-bold text-white shadow-xs">
                                {isEn ? 'CUSTOM' : '自建'}
                              </span>
                            )}
                            {isSelected && (
                              <span className="absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-full bg-[var(--accent-red)] ring-2 ring-white" />
                            )}
                          </div>
                          <div className="flex flex-1 flex-col justify-between gap-1.5 p-2.5">
                            <div>
                              <div className="truncate text-[13px] font-bold text-[var(--text-primary)]">
                                {pl.name}
                              </div>
                              <div className="mt-0.5 line-clamp-1 text-[11px] text-[var(--text-muted)]">
                                {pl.subtitle}
                              </div>
                            </div>
                            {pl.rankHint ? (
                              <div className="flex items-center">
                                <span
                                  className={`max-w-full truncate rounded-full border px-1.5 py-0.5 text-[9.5px] font-semibold leading-none ${getRankBadgeClass(
                                    pl.tier,
                                    pl.builtIn,
                                  )}`}
                                >
                                  {pl.rankHint}
                                </span>
                              </div>
                            ) : null}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Right detail preview pane */}
            <div className="flex flex-col overflow-hidden rounded-2xl border border-[var(--border-main)] bg-[var(--bg-card)] shadow-[var(--shadow-card)] lg:col-span-4 lg:max-h-[52vh]">
              {selectedPlaylist && selectedTotals ? (
                <>
                  <div className="relative aspect-[2/1] w-full shrink-0 overflow-hidden border-b border-[var(--border-main)] bg-[var(--bg-subtle)]">
                    <PlaylistArtwork kind={selectedPlaylist.illustration} className="h-full w-full rounded-none border-0" />
                    <div className="absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/65 via-black/25 to-transparent p-3">
                      <div className="min-w-0">
                        <div className="mb-1 flex flex-wrap items-center gap-1.5">
                          {!selectedPlaylist.builtIn && (
                            <span className="inline-block rounded bg-[var(--accent-teal)] px-1.5 py-0.5 text-[9px] font-bold text-white">
                              {isEn ? 'Custom Playlist' : '自建清单'}
                            </span>
                          )}
                          {selectedPlaylist.rankHint && (
                            <span className="inline-block rounded-full border border-white/30 bg-black/50 px-2 py-0.5 text-[9.5px] font-semibold text-white backdrop-blur-xs">
                              {selectedPlaylist.rankHint}
                            </span>
                          )}
                        </div>
                        <h3 className="truncate text-base leading-tight font-extrabold text-white">
                          {selectedPlaylist.name}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleExportPlaylist(selectedPlaylist)}
                        title={isEn ? 'Export playlist JSON' : '导出此清单 JSON'}
                        className="cursor-pointer rounded-lg border border-white/25 bg-black/40 p-1.5 text-white/90 backdrop-blur-xs transition hover:bg-black/60"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="ms-scroll flex-1 space-y-3 overflow-y-auto p-3.5">
                    <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                      {selectedPlaylist.description}
                    </p>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="flex items-center gap-2 rounded-lg border border-[var(--border-main)] bg-[var(--bg-subtle)]/55 px-2.5 py-2">
                        <Layers className="h-3.5 w-3.5 text-[var(--accent-red)]" />
                        <div>
                          <div className="text-[10px] text-[var(--text-muted)]">{isEn ? 'Steps' : '训练步骤'}</div>
                          <div className="font-mono-num text-xs font-bold text-[var(--text-primary)]">
                            {isEn
                              ? `${selectedTotals.drillCount} drills / ${selectedTotals.totalRounds} rds`
                              : `${selectedTotals.drillCount} 项 / ${selectedTotals.totalRounds} 轮`}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 rounded-lg border border-[var(--border-main)] bg-[var(--bg-subtle)]/55 px-2.5 py-2">
                        <Clock className="h-3.5 w-3.5 text-[var(--accent-teal)]" />
                        <div>
                          <div className="text-[10px] text-[var(--text-muted)]">{isEn ? 'Est. Time' : '预计时长'}</div>
                          <div className="font-mono-num text-xs font-bold text-[var(--text-primary)]">
                            {formatEstimatedMinutes(selectedTotals.totalSec, isEn)} ({formatDurationClock(selectedTotals.totalSec)})
                          </div>
                        </div>
                      </div>
                    </div>

                    <div>
                      <div className="mb-1.5 text-[11px] font-semibold text-[var(--text-muted)]">
                        {isEn ? 'Sequence' : '执行顺序'}
                      </div>
                      <ol className="space-y-1.5">
                        {selectedPlaylist.items.map((item, idx) => {
                          const sc = scenarioMap.get(item.scenarioId);
                          const stepNote = isEn ? item.noteEn : item.noteZh;
                          return (
                            <li
                              key={`${item.scenarioId}-${idx}`}
                              className="rounded-lg border border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 py-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-2">
                                  <span className="font-mono-num flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[var(--bg-subtle)] text-[10px] font-bold text-[var(--text-secondary)]">
                                    {idx + 1}
                                  </span>
                                  <ScenarioIcon
                                    icon={sc?.icon ?? 'crosshair'}
                                    className="h-4 w-4 shrink-0 text-[var(--accent-red)]"
                                  />
                                  <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                                    {sc?.name ?? item.scenarioId}
                                  </span>
                                </div>
                                <div className="font-mono-num shrink-0 text-[11px] text-[var(--text-secondary)]">
                                  {item.durationSec}s
                                  {item.reps > 1 && (
                                    <span className="ml-1 rounded bg-[var(--accent-red-soft)] px-1 py-0.5 text-[10px] font-bold text-[var(--accent-red)]">
                                      ×{item.reps}
                                    </span>
                                  )}
                                </div>
                              </div>
                              {renderItemTacticalBadges(item)}
                              {stepNote && (
                                <div className="mt-1 pl-7 text-[10px] text-[var(--text-muted)]">
                                  {stepNote}
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  </div>

                  <div className="shrink-0 space-y-2 border-t border-[var(--border-main)] bg-[var(--bg-panel)] p-3.5">
                    <button
                      type="button"
                      onClick={() => onStartPlaylist(selectedPlaylist)}
                      className="ms-btn-primary flex w-full items-center justify-center gap-2 py-2.5 text-sm"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      {isEn ? 'Start Playlist' : '开始训练清单'}
                    </button>

                    {!selectedPlaylist.builtIn ? (
                      confirmDeleteId === selectedPlaylist.id ? (
                        <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--accent-red-border)] bg-[var(--accent-red-soft)] px-2.5 py-1.5 text-[11px]">
                          <span className="font-semibold text-[var(--accent-red)]">
                            {isEn ? 'Delete this custom playlist?' : '确认删除该自建清单？'}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="cursor-pointer rounded bg-[var(--bg-card)] px-2 py-0.5 text-[var(--text-secondary)]"
                            >
                              {isEn ? 'Cancel' : '取消'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleConfirmDelete(selectedPlaylist)}
                              className="cursor-pointer rounded bg-[var(--accent-red)] px-2 py-0.5 font-bold text-white"
                            >
                              {isEn ? 'Delete' : '确认删除'}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => openEditBuilder(selectedPlaylist, false)}
                            className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle)]"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            {isEn ? 'Edit Playlist' : '编辑清单'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(selectedPlaylist.id)}
                            className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-[var(--accent-red-border)] bg-[var(--bg-card)] py-1.5 text-xs font-medium text-[var(--accent-red)] transition hover:bg-[var(--accent-red-soft)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            {isEn ? 'Delete' : '删除'}
                          </button>
                        </div>
                      )
                    ) : (
                      <button
                        type="button"
                        onClick={() => openEditBuilder(selectedPlaylist, true)}
                        className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[var(--border-main)] bg-[var(--bg-card)] py-1.5 text-[11px] font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                      >
                        <Copy className="h-3 w-3" />
                        {isEn ? 'Clone as Custom Playlist' : '基于此模板复制为自建清单'}
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex flex-1 items-center justify-center p-8 text-xs text-[var(--text-muted)]">
                  {isEn
                    ? 'No playlists available. Click New Playlist below to create one.'
                    : '暂无可用清单，请点击左下角新建清单。'}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* Inline Custom Playlist Builder */
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left: Metadata & Scenario Picker */}
          <div className="ms-scroll max-h-[60vh] space-y-3.5 overflow-y-auto pr-1 lg:col-span-5">
            <div className="space-y-2.5 rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)] p-3.5">
              <div className="text-xs font-bold text-[var(--text-primary)]">
                {isEn ? 'Playlist Details' : '基本信息'}
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                  {isEn ? 'Playlist Name' : '清单名称'} <span className="text-[var(--accent-red)]">*</span>
                </label>
                <input
                  type="text"
                  maxLength={48}
                  value={draft.name}
                  onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder={isEn ? 'e.g. 5-Min Pre-Ranked Activation' : '例如：排位前 5 分钟极致热身'}
                  className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-panel)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-red)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                  {isEn
                    ? 'Subtitle (leave blank to auto-generate count & time)'
                    : '副标题（留空则自动生成项数与时长）'}
                </label>
                <input
                  type="text"
                  maxLength={64}
                  value={draft.subtitle}
                  onChange={(e) => setDraft((prev) => ({ ...prev, subtitle: e.target.value }))}
                  placeholder={
                    isEn
                      ? `${draftTotals.drillCount} Drills · ${formatEstimatedMinutes(draftTotals.totalSec, true)}`
                      : `${draftTotals.drillCount} 项训练 · ${formatEstimatedMinutes(draftTotals.totalSec, false)}`
                  }
                  className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-panel)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-red)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                  {isEn ? 'Description' : '简介说明'}
                </label>
                <textarea
                  rows={2}
                  maxLength={240}
                  value={draft.description}
                  onChange={(e) => setDraft((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder={
                    isEn
                      ? 'Describe the training focus and target scenarios...'
                      : '描述该清单的训练重点与适用场景...'
                  }
                  className="w-full resize-none rounded-lg border border-[var(--border-strong)] bg-[var(--bg-panel)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-red)]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-medium text-[var(--text-secondary)]">
                  {isEn ? 'Cover Artwork' : '封面插画'}
                </label>
                <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
                  {ILLUSTRATION_OPTIONS.map((opt) => {
                    const active = draft.illustration === opt.kind;
                    return (
                      <button
                        key={opt.kind}
                        type="button"
                        onClick={() => setDraft((prev) => ({ ...prev, illustration: opt.kind }))}
                        className="flex cursor-pointer flex-col overflow-hidden rounded-lg border transition"
                        style={{
                          borderColor: active ? 'var(--accent-red)' : 'var(--border-main)',
                          boxShadow: active ? '0 0 0 1px var(--accent-red)' : 'none',
                        }}
                      >
                        <div className="aspect-[2/1] w-full overflow-hidden bg-[var(--bg-subtle)]">
                          <PlaylistArtwork kind={opt.kind} className="h-full w-full rounded-none border-0" />
                        </div>
                        <span className="bg-[var(--bg-panel)] py-0.5 text-center text-[9px] font-medium text-[var(--text-secondary)]">
                          {isEn ? opt.labelEn : opt.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Scenario Library Picker */}
            <div className="rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)] p-3.5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--text-primary)]">
                  {isEn ? `Add Drills (${scenarios.length})` : `添加训练项目 (${scenarios.length})`}
                </span>
                <span className="text-[10px] text-[var(--text-muted)]">
                  {isEn ? 'Click to append to queue' : '点击加入右侧队列'}
                </span>
              </div>
              <div className="relative mb-2">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={scenarioQuery}
                  onChange={(e) => setScenarioQuery(e.target.value)}
                  placeholder={isEn ? 'Search drill name or tag...' : '搜索项目名或标签（支持自定义项目）...'}
                  className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-panel)] py-1.5 pr-3 pl-8 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-red)]"
                />
              </div>
              <div className="ms-scroll max-h-52 space-y-1 overflow-y-auto pr-0.5">
                {filteredScenarios.map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => handleAddScenarioToDraft(sc)}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 py-1.5 text-left transition hover:border-[var(--accent-red-border)] hover:bg-[var(--bg-card-hover)]"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <ScenarioIcon icon={sc.icon} className="h-4 w-4 shrink-0 text-[var(--accent-red)]" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                            {sc.name}
                          </span>
                          {!sc.builtIn && (
                            <span className="rounded bg-[var(--accent-teal-soft)] px-1 text-[9px] font-bold text-[var(--accent-teal)]">
                              {isEn ? 'Custom' : '自定义'}
                            </span>
                          )}
                        </div>
                        <div className="truncate text-[10px] text-[var(--text-muted)]">
                          {sc.tags
                            .slice(0, 3)
                            .map((t) => formatTag(effectiveLang, t))
                            .join(' · ')}
                        </div>
                      </div>
                    </div>
                    <Plus className="h-3.5 w-3.5 shrink-0 text-[var(--accent-red)]" />
                  </button>
                ))}
                {filteredScenarios.length === 0 && (
                  <div className="py-6 text-center text-[11px] text-[var(--text-muted)]">
                    {isEn ? 'No matching drills found' : '未找到匹配的训练项目'}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right: Ordered Queue Editor with v6.0 Step Overrides */}
          <div className="flex max-h-[60vh] flex-col overflow-hidden rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)] lg:col-span-7">
            <div className="flex items-center justify-between border-b border-[var(--border-main)] bg-[var(--bg-subtle)]/55 px-4 py-2.5">
              <span className="text-xs font-bold text-[var(--text-primary)]">
                {isEn ? `Step Queue (${draft.items.length})` : `清单步骤队列 (${draft.items.length})`}
              </span>
              <span className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                {isEn
                  ? `Total ${draftTotals.totalRounds} rds · ${formatEstimatedMinutes(draftTotals.totalSec, true)}`
                  : `总计 ${draftTotals.totalRounds} 轮 · ${formatEstimatedMinutes(draftTotals.totalSec, false)}`}
              </span>
            </div>

            {draft.items.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center p-10 text-center">
                <Layers className="h-8 w-8 text-[var(--text-muted)] opacity-50" />
                <p className="mt-2 text-xs font-medium text-[var(--text-secondary)]">
                  {isEn
                    ? 'Queue is empty. Click a drill on the left to add it.'
                    : '队列为空，请从左侧点击添加训练项目'}
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                  {isEn
                    ? 'Configure per-step duration, reps, weapon override, flash pressure, Pre-Aim route, and goal quota.'
                    : '可重复添加同一项目，并单独配置时长、轮数、强制武器、背闪、预瞄路线与达标配额'}
                </p>
              </div>
            ) : (
              <div className="ms-scroll flex-1 space-y-2.5 overflow-y-auto p-3">
                {draft.items.map((item, idx) => {
                  const sc = scenarioMap.get(item.scenarioId);
                  const isPreaimItem =
                    item.scenarioId === 'preaim-peek' || sc?.arena === 'preaim_corridor';

                  return (
                    <div
                      key={`${item.scenarioId}-${idx}`}
                      className="space-y-2 rounded-xl border border-[var(--border-main)] bg-[var(--bg-panel)] p-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          <span className="font-mono-num flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--bg-subtle)] text-[11px] font-bold text-[var(--text-secondary)]">
                            {idx + 1}
                          </span>
                          <ScenarioIcon
                            icon={sc?.icon ?? 'crosshair'}
                            className="h-4 w-4 shrink-0 text-[var(--accent-red)]"
                          />
                          <div className="min-w-0">
                            <div className="truncate text-xs font-bold text-[var(--text-primary)]">
                              {sc?.name ?? item.scenarioId}
                            </div>
                            <div className="font-mono-num text-[10px] text-[var(--text-muted)]">
                              {isEn
                                ? `Subtotal ${formatDurationClock(item.durationSec * item.reps)}`
                                : `小计 ${formatDurationClock(item.durationSec * item.reps)}`}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {/* Duration control (15-180s) */}
                          <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                            <span>{isEn ? 'Time' : '时长'}</span>
                            <input
                              type="range"
                              min={15}
                              max={180}
                              step={5}
                              value={Math.min(180, item.durationSec)}
                              onChange={(e) =>
                                handleUpdateDraftItem(idx, { durationSec: Number(e.target.value) })
                              }
                              className="ms-slider w-20"
                            />
                            <span className="font-mono-num w-9 text-right font-bold text-[var(--text-primary)]">
                              {item.durationSec}s
                            </span>
                          </label>

                          {/* Reps control (1-5) */}
                          <div className="flex items-center gap-1 rounded-lg border border-[var(--border-main)] bg-[var(--bg-card)] px-1.5 py-0.5 text-[11px]">
                            <span className="text-[10px] text-[var(--text-muted)]">
                              {isEn ? 'Reps' : '轮数'}
                            </span>
                            <button
                              type="button"
                              disabled={item.reps <= 1}
                              onClick={() => handleUpdateDraftItem(idx, { reps: item.reps - 1 })}
                              className="h-5 w-5 cursor-pointer rounded text-center font-bold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-35"
                            >
                              -
                            </button>
                            <span className="font-mono-num w-4 text-center font-bold text-[var(--text-primary)]">
                              {item.reps}
                            </span>
                            <button
                              type="button"
                              disabled={item.reps >= 5}
                              onClick={() => handleUpdateDraftItem(idx, { reps: item.reps + 1 })}
                              className="h-5 w-5 cursor-pointer rounded text-center font-bold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-35"
                            >
                              +
                            </button>
                          </div>

                          {/* Reorder & Remove */}
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveDraftItem(idx, -1)}
                              title={isEn ? 'Move up' : '上移'}
                              className="cursor-pointer rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-30"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === draft.items.length - 1}
                              onClick={() => handleMoveDraftItem(idx, 1)}
                              title={isEn ? 'Move down' : '下移'}
                              className="cursor-pointer rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-30"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveDraftItem(idx)}
                              title={isEn ? 'Remove' : '移除'}
                              className="cursor-pointer rounded p-1 text-[var(--accent-red)] hover:bg-[var(--accent-red-soft)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* v6.0 Parameterized Step Overrides Bar */}
                      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-main)]/75 pt-2 text-[10.5px]">
                        {/* Weapon Override */}
                        <label className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                          <span>{isEn ? 'Weapon' : '武器'}</span>
                          <select
                            value={item.weaponOverride ?? ''}
                            onChange={(e) =>
                              handleUpdateDraftItem(idx, {
                                weaponOverride: (e.target.value || undefined) as WeaponId | undefined,
                              })
                            }
                            className="h-6 cursor-pointer rounded border border-[var(--border-main)] bg-[var(--bg-card)] px-1.5 text-[10.5px] font-semibold text-[var(--text-primary)] outline-none"
                          >
                            <option value="">{isEn ? 'Default' : '默认'}</option>
                            {WEAPON_OPTIONS.map((w) => (
                              <option key={w.id} value={w.id}>
                                {isEn ? w.en : w.zh}
                              </option>
                            ))}
                          </select>
                        </label>

                        {/* Flash Override */}
                        <label className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                          <span>{isEn ? 'Flash' : '背闪'}</span>
                          <select
                            value={
                              item.flashEnabledOverride === true
                                ? 'on'
                                : item.flashEnabledOverride === false
                                  ? 'off'
                                  : ''
                            }
                            onChange={(e) =>
                              handleUpdateDraftItem(idx, {
                                flashEnabledOverride:
                                  e.target.value === 'on'
                                    ? true
                                    : e.target.value === 'off'
                                      ? false
                                      : undefined,
                              })
                            }
                            className="h-6 cursor-pointer rounded border border-[var(--border-main)] bg-[var(--bg-card)] px-1.5 text-[10.5px] font-semibold text-[var(--text-primary)] outline-none"
                          >
                            <option value="">{isEn ? 'Global' : '跟随全局'}</option>
                            <option value="on">{isEn ? 'Force ON' : '强制开启'}</option>
                            <option value="off">{isEn ? 'Force OFF' : '强制关闭'}</option>
                          </select>
                        </label>

                        {/* Goal Kills Quota */}
                        <label className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                          <span>{isEn ? 'Goal Kills' : '击杀配额'}</span>
                          <input
                            type="number"
                            min={0}
                            max={200}
                            step={1}
                            value={item.goalKills ?? 0}
                            onChange={(e) => {
                              const n = Math.max(0, Math.round(Number(e.target.value) || 0));
                              handleUpdateDraftItem(idx, { goalKills: n > 0 ? n : undefined });
                            }}
                            className="font-mono-num h-6 w-14 rounded border border-[var(--border-main)] bg-[var(--bg-card)] px-1.5 text-center text-[10.5px] font-semibold text-[var(--text-primary)] outline-none"
                          />
                        </label>

                        {/* Pre-Aim Specific Route / Spawn Mode / Threat / Goal Reps Controls */}
                        {isPreaimItem && (
                          <>
                            <label className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                              <MapPin className="h-3 w-3 text-[var(--accent-teal)]" />
                              <select
                                value={item.preaimRouteId ?? 'ascent-a-main'}
                                onChange={(e) =>
                                  handleUpdateDraftItem(idx, {
                                    preaimRouteId: e.target.value as PreaimRouteId,
                                  })
                                }
                                className="h-6 max-w-[170px] cursor-pointer rounded border border-[var(--border-main)] bg-[var(--bg-card)] px-1.5 text-[10.5px] font-semibold text-[var(--text-primary)] outline-none"
                              >
                                {allRouteOptions.map((r) => (
                                  <option key={r.id} value={r.id}>
                                    {r.label}
                                  </option>
                                ))}
                              </select>
                            </label>

                            <label className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                              <span>{isEn ? 'Deploy' : '布防'}</span>
                              <select
                                value={item.preaimSpawnMode ?? 'full'}
                                onChange={(e) =>
                                  handleUpdateDraftItem(idx, {
                                    preaimSpawnMode: e.target.value as PreaimSpawnMode,
                                  })
                                }
                                className="h-6 cursor-pointer rounded border border-[var(--border-main)] bg-[var(--bg-card)] px-1.5 text-[10.5px] font-semibold text-[var(--text-primary)] outline-none"
                              >
                                <option value="full">{isEn ? 'Full Clear' : '全点位'}</option>
                                <option value="random">{isEn ? 'Random Hold' : '随机布防'}</option>
                              </select>
                            </label>

                            <label className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                              <span>{isEn ? 'Threat' : '反制'}</span>
                              <select
                                value={item.preaimThreatLevel ?? 'off'}
                                onChange={(e) =>
                                  handleUpdateDraftItem(idx, {
                                    preaimThreatLevel: e.target.value as PreaimThreatLevel,
                                  })
                                }
                                className="h-6 cursor-pointer rounded border border-[var(--border-main)] bg-[var(--bg-card)] px-1.5 text-[10.5px] font-semibold text-[var(--text-primary)] outline-none"
                              >
                                {THREAT_OPTIONS.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {isEn ? t.en : t.zh}
                                  </option>
                                ))}
                              </select>
                            </label>

                            <label className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                              <span>{isEn ? 'Goal Clears' : '清点轮数'}</span>
                              <input
                                type="number"
                                min={0}
                                max={10}
                                step={1}
                                value={item.goalReps ?? 0}
                                onChange={(e) => {
                                  const n = Math.max(0, Math.round(Number(e.target.value) || 0));
                                  handleUpdateDraftItem(idx, { goalReps: n > 0 ? n : undefined });
                                }}
                                className="font-mono-num h-6 w-12 rounded border border-[var(--border-main)] bg-[var(--bg-card)] px-1.5 text-center text-[10.5px] font-semibold text-[var(--text-primary)] outline-none"
                              />
                            </label>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </ModalShell>
  );
}
