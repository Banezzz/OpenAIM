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
  Play,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { formatDurationClock } from '../../core/keyLabels';
import type {
  AppLanguage,
  PlaylistItem,
  PlaylistTier,
  ScenarioConfig,
  TrainingPlaylist,
} from '../../core/types';
import { ModalShell } from '../common/ModalShell';
import { PlaylistArtwork } from '../common/PlaylistArtwork';
import { ScenarioIcon } from '../common/ScenarioIcon';

export interface PlaylistsModalProps {
  open: boolean;
  lang?: AppLanguage;
  playlists: TrainingPlaylist[];
  scenarios: ScenarioConfig[];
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

const ILLUSTRATION_OPTIONS: Array<{ kind: IllustrationKind; label: string }> = [
  { kind: 'comprehensive', label: '综合' },
  { kind: 'warmup', label: '热身' },
  { kind: 'precision', label: '定位' },
  { kind: 'tracking', label: '跟枪' },
  { kind: 'switching', label: '转火' },
  { kind: 'reaction', label: '反应' },
  { kind: 'strafe', label: '急停' },
  { kind: 'headshot', label: '头线' },
  { kind: 'sniper', label: '狙击' },
  { kind: 'numbers', label: '专注' },
  { kind: 'iso', label: '决斗' },
];

const VALID_ILLUSTRATIONS = new Set<string>(ILLUSTRATION_OPTIONS.map((o) => o.kind));

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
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
  onClose,
  onStartPlaylist,
  onSaveCustomPlaylist,
  onDeleteCustomPlaylist,
}: PlaylistsModalProps): React.ReactElement | null {
  const isEn = lang === 'en-US';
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

  const tierCounts = useMemo(() => {
    const counts: Record<PlaylistFilterTab, number> = {
      all: playlists.length,
      beginner: 0,
      intermediate: 0,
      advanced: 0,
      aimlab: 0,
      specialty: 0,
      custom: 0,
    };
    for (const pl of playlists) {
      if (!pl.builtIn) {
        counts.custom += 1;
      } else if (pl.tier) {
        counts[pl.tier] += 1;
      }
    }
    return counts;
  }, [playlists]);

  const filteredPlaylists = useMemo(
    () => playlists.filter((pl) => matchesPlaylistTab(pl, tierFilter)),
    [playlists, tierFilter],
  );

  // Keep selectedId valid within the active filter whenever playlists, tab, or modal open state changes
  useEffect(() => {
    if (!open) return;
    setConfirmDeleteId(null);
    if (filteredPlaylists.length > 0 && !filteredPlaylists.some((p) => p.id === selectedId)) {
      setSelectedId(filteredPlaylists[0].id);
    } else if (
      filteredPlaylists.length === 0 &&
      playlists.length > 0 &&
      !playlists.some((p) => p.id === selectedId)
    ) {
      setSelectedId(playlists[0].id);
    }
  }, [open, filteredPlaylists, playlists, selectedId]);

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
      playlists.find((p) => p.id === selectedId) ??
      playlists[0] ??
      null,
    [filteredPlaylists, playlists, selectedId],
  );

  const filteredScenarios = useMemo(() => {
    const q = scenarioQuery.trim().toLowerCase();
    if (!q) return scenarios;
    return scenarios.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.subtitle.toLowerCase().includes(q) ||
        s.tags.some((t) => t.toLowerCase().includes(q)),
    );
  }, [scenarios, scenarioQuery]);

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
        ? [{ scenarioId: defaultScenario.id, durationSec: clamp(defaultScenario.defaultDurationSec, 15, 120), reps: 1 }]
        : [],
    });
    setNotice(null);
    setConfirmDeleteId(null);
    setBuilderOpen(true);
  };

  const openEditBuilder = (pl: TrainingPlaylist, duplicate = false) => {
    setDraft({
      id: duplicate ? null : pl.id,
      name: duplicate ? `${pl.name}（副本）` : pl.name,
      subtitle: pl.subtitle,
      description: pl.description,
      illustration: pl.illustration,
      items: pl.items.map((it) => ({
        scenarioId: it.scenarioId,
        durationSec: clamp(Math.round(it.durationSec), 15, 120),
        reps: clamp(Math.round(it.reps), 1, 5),
      })),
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
          durationSec: clamp(Math.round(sc.defaultDurationSec || 45), 15, 120),
          reps: 1,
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
      next[idx] = {
        ...current,
        ...patch,
        durationSec: clamp(Math.round(patch.durationSec ?? current.durationSec), 15, 120),
        reps: clamp(Math.round(patch.reps ?? current.reps), 1, 5),
      };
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
      setNotice({ kind: 'err', text: '请先输入训练清单名称。' });
      return null;
    }
    if (draft.items.length === 0) {
      setNotice({ kind: 'err', text: '请至少添加 1 个训练项目。' });
      return null;
    }
    const totals = getPlaylistTotals(draft.items);
    const autoSub = `${totals.drillCount} 项训练 · ${formatEstimatedMinutes(totals.totalSec)}`;
    return {
      id: draft.id ?? createPlaylistId(),
      name: cleanName,
      subtitle: draft.subtitle.trim() || autoSub,
      description:
        draft.description.trim() ||
        `自定义训练清单，包含 ${totals.drillCount} 个项目共 ${totals.totalRounds} 轮，预计耗时 ${formatEstimatedMinutes(totals.totalSec)}。`,
      illustration: draft.illustration,
      builtIn: false,
      items: draft.items.map((it) => ({
        scenarioId: it.scenarioId,
        durationSec: clamp(Math.round(it.durationSec), 15, 120),
        reps: clamp(Math.round(it.reps), 1, 5),
      })),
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
    setNotice({ kind: 'ok', text: `已保存清单「${built.name}」。` });
  };

  const handleExportPlaylist = (pl: TrainingPlaylist) => {
    const safeName = pl.name.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40) || 'playlist';
    downloadJsonFile(`openaim-playlist-${safeName}.json`, {
      ...pl,
      builtIn: false,
      exportedAt: new Date().toISOString(),
    });
    setNotice({ kind: 'ok', text: `已导出 JSON：${pl.name}` });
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
          // Prefer matching existing scenario id, still preserve string if user imports matching custom scenario later
          if (!scenarioMap.has(sid) && scenarios.length > 0) continue;
          validItems.push({
            scenarioId: sid,
            durationSec: clamp(Math.round(Number((it as Partial<PlaylistItem>).durationSec) || 45), 15, 120),
            reps: clamp(Math.round(Number((it as Partial<PlaylistItem>).reps) || 1), 1, 5),
          });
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
              : `${totals.drillCount} 项训练 · ${formatEstimatedMinutes(totals.totalSec)}`,
          description:
            typeof obj.description === 'string' && obj.description.trim()
              ? obj.description.trim().slice(0, 240)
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
          text: '导入失败：JSON 格式无效，或其中没有匹配当前靶场的训练项目。',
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
        text: `成功导入 ${importedCount} 个训练清单。`,
      });
    } catch {
      setNotice({ kind: 'err', text: '导入失败：无法解析所选 JSON 文件。' });
    }
  };

  const handleConfirmDelete = (pl: TrainingPlaylist) => {
    onDeleteCustomPlaylist(pl.id);
    setConfirmDeleteId(null);
    setNotice({ kind: 'ok', text: `已删除自建清单「${pl.name}」。` });
  };

  const draftTotals = getPlaylistTotals(draft.items);
  const selectedTotals = selectedPlaylist ? getPlaylistTotals(selectedPlaylist.items) : null;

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
          返回清单列表
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
        >
          <Upload className="h-3.5 w-3.5" />
          导入 JSON
        </button>
        <button
          type="button"
          onClick={handleExportDraft}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
        >
          <Download className="h-3.5 w-3.5" />
          导出 JSON
        </button>
      </div>
      <div className="flex items-center gap-2.5">
        <span className="font-mono-num hidden text-xs text-[var(--text-muted)] sm:inline">
          {draftTotals.drillCount} 项 · {draftTotals.totalRounds} 轮 · {formatDurationClock(draftTotals.totalSec)}
        </span>
        <button
          type="button"
          onClick={handleSaveDraft}
          className="ms-btn-primary inline-flex items-center gap-1.5 px-5 py-2 text-xs"
        >
          {draft.id ? '保存修改' : '创建并保存清单'}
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
      eyebrow={isEn ? 'TRAINING PLAYLISTS' : 'TRAINING LISTS · 训练清单'}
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
            ? 'Arrange built-in and custom drills with custom durations, reps, and JSON sharing'
            : '自由编排内置与自定义训练项目，支持时长、轮数调整与 JSON 分享'
          : isEn
            ? `${playlists.length} playlists (${playlists.filter((p) => !p.builtIn).length} custom) · click a card to preview steps`
            : `共 ${playlists.length} 个清单（含 ${playlists.filter((p) => !p.builtIn).length} 个自建清单），选择左侧卡片预览步骤`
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
            aria-label="关闭提示"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {!builderOpen ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left tier filter bar + 4-column scrollable grid of playlist cards */}
          <div className="flex max-h-[60vh] flex-col gap-2.5 lg:col-span-8">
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
                          ? 'border-[#00B9AA] bg-[var(--bg-dark)] text-[#5EEAD4] ring-1 ring-[#00B9AA]/40 shadow-xs'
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
                    {tierFilter === 'custom' ? '还没有自建训练清单' : '当前分段暂无训练清单'}
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {tierFilter === 'custom'
                      ? '点击下方按钮创建专属热身清单，或从内置模板复制修改。'
                      : '可切换其他阶段标签查看全部清单。'}
                  </p>
                  {tierFilter === 'custom' ? (
                    <button
                      type="button"
                      onClick={openNewBuilder}
                      className="ms-btn-primary mt-1 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      新建清单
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
                              自建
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
          <div className="flex flex-col overflow-hidden rounded-2xl border border-[var(--border-main)] bg-[var(--bg-card)] shadow-[var(--shadow-card)] lg:col-span-4 lg:max-h-[60vh]">
            {selectedPlaylist && selectedTotals ? (
              <>
                <div className="relative aspect-[2/1] w-full shrink-0 overflow-hidden border-b border-[var(--border-main)] bg-[var(--bg-subtle)]">
                  <PlaylistArtwork kind={selectedPlaylist.illustration} className="h-full w-full rounded-none border-0" />
                  <div className="absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/65 via-black/25 to-transparent p-3">
                    <div className="min-w-0">
                      <div className="mb-1 flex flex-wrap items-center gap-1.5">
                        {!selectedPlaylist.builtIn && (
                          <span className="inline-block rounded bg-[var(--accent-teal)] px-1.5 py-0.5 text-[9px] font-bold text-white">
                            自建清单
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
                        return (
                          <li
                            key={`${item.scenarioId}-${idx}`}
                            className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 py-2"
                          >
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
                        <span className="font-semibold text-[var(--accent-red)]">确认删除该自建清单？</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="cursor-pointer rounded bg-[var(--bg-card)] px-2 py-0.5 text-[var(--text-secondary)]"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            onClick={() => handleConfirmDelete(selectedPlaylist)}
                            className="cursor-pointer rounded bg-[var(--accent-red)] px-2 py-0.5 font-bold text-white"
                          >
                            确认删除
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
                          编辑清单
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(selectedPlaylist.id)}
                          className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-[var(--accent-red-border)] bg-[var(--bg-card)] py-1.5 text-xs font-medium text-[var(--accent-red)] transition hover:bg-[var(--accent-red-soft)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          删除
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
                暂无可用清单，请点击左下角新建清单。
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Inline Custom Playlist Builder */
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left: Metadata & Scenario Picker */}
          <div className="ms-scroll max-h-[60vh] space-y-3.5 overflow-y-auto pr-1 lg:col-span-5">
            <div className="space-y-2.5 rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)] p-3.5">
              <div className="text-xs font-bold text-[var(--text-primary)]">基本信息</div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                  清单名称 <span className="text-[var(--accent-red)]">*</span>
                </label>
                <input
                  type="text"
                  maxLength={48}
                  value={draft.name}
                  onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="例如：排位前 5 分钟极致热身"
                  className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-panel)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-red)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                  副标题（留空则自动生成项数与时长）
                </label>
                <input
                  type="text"
                  maxLength={64}
                  value={draft.subtitle}
                  onChange={(e) => setDraft((prev) => ({ ...prev, subtitle: e.target.value }))}
                  placeholder={`${draftTotals.drillCount} 项训练 · ${formatEstimatedMinutes(draftTotals.totalSec)}`}
                  className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-panel)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-red)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                  简介说明
                </label>
                <textarea
                  rows={2}
                  maxLength={240}
                  value={draft.description}
                  onChange={(e) => setDraft((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="描述该清单的训练重点与适用场景..."
                  className="w-full resize-none rounded-lg border border-[var(--border-strong)] bg-[var(--bg-panel)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-red)]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-medium text-[var(--text-secondary)]">
                  封面插画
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
                          {opt.label}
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
                  添加训练项目 ({scenarios.length})
                </span>
                <span className="text-[10px] text-[var(--text-muted)]">点击加入右侧队列</span>
              </div>
              <div className="relative mb-2">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={scenarioQuery}
                  onChange={(e) => setScenarioQuery(e.target.value)}
                  placeholder="搜索项目名或标签（支持自定义项目）..."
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
                              自定义
                            </span>
                          )}
                        </div>
                        <div className="truncate text-[10px] text-[var(--text-muted)]">
                          {sc.tags.slice(0, 3).join(' · ')}
                        </div>
                      </div>
                    </div>
                    <Plus className="h-3.5 w-3.5 shrink-0 text-[var(--accent-red)]" />
                  </button>
                ))}
                {filteredScenarios.length === 0 && (
                  <div className="py-6 text-center text-[11px] text-[var(--text-muted)]">
                    未找到匹配的训练项目
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right: Ordered Queue Editor */}
          <div className="flex max-h-[60vh] flex-col overflow-hidden rounded-xl border border-[var(--border-main)] bg-[var(--bg-card)] lg:col-span-7">
            <div className="flex items-center justify-between border-b border-[var(--border-main)] bg-[var(--bg-subtle)]/55 px-4 py-2.5">
              <span className="text-xs font-bold text-[var(--text-primary)]">
                清单步骤队列 ({draft.items.length})
              </span>
              <span className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                总计 {draftTotals.totalRounds} 轮 · {formatEstimatedMinutes(draftTotals.totalSec)}
              </span>
            </div>

            {draft.items.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center p-10 text-center">
                <Layers className="h-8 w-8 text-[var(--text-muted)] opacity-50" />
                <p className="mt-2 text-xs font-medium text-[var(--text-secondary)]">
                  队列为空，请从左侧点击添加训练项目
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                  可重复添加同一项目，并单独配置时长（15–120s）与轮数（1–5）
                </p>
              </div>
            ) : (
              <div className="ms-scroll flex-1 space-y-2 overflow-y-auto p-3">
                {draft.items.map((item, idx) => {
                  const sc = scenarioMap.get(item.scenarioId);
                  return (
                    <div
                      key={`${item.scenarioId}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-main)] bg-[var(--bg-panel)] p-2.5"
                    >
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
                            小计 {formatDurationClock(item.durationSec * item.reps)}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        {/* Duration control (15-120s) */}
                        <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                          <span>时长</span>
                          <input
                            type="range"
                            min={15}
                            max={120}
                            step={5}
                            value={item.durationSec}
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
                          <span className="text-[10px] text-[var(--text-muted)]">轮数</span>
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
                            title="上移"
                            className="cursor-pointer rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === draft.items.length - 1}
                            onClick={() => handleMoveDraftItem(idx, 1)}
                            title="下移"
                            className="cursor-pointer rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveDraftItem(idx)}
                            title="移除"
                            className="cursor-pointer rounded p-1 text-[var(--accent-red)] hover:bg-[var(--accent-red-soft)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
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
