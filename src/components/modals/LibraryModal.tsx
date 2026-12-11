import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CopyPlus,
  Play,
  Plus,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { localizeScenario } from '../../core/catalogI18n';
import { formatTag } from '../../core/i18n';
import { sanitizeSharedScenario } from '../../core/share';
import type { AppLanguage, ScenarioConfig, ScenarioTag, SceneSettings } from '../../core/types';
import { ModalShell } from '../common/ModalShell';
import { ScenarioIcon } from '../common/ScenarioIcon';
import { ScenarioPreviewCanvas } from '../common/ScenarioPreviewCanvas';

export interface LibraryModalProps {
  open: boolean;
  lang?: AppLanguage;
  scenarios: ScenarioConfig[];
  activeScenarioId: string;
  favorites: string[];
  sceneSettings: SceneSettings;
  onClose: () => void;
  onSelectAndPlay: (scenarioId: string) => void;
  onSelectOnly: (scenarioId: string) => void;
  onToggleFavorite: (scenarioId: string) => void;
  onCreateCustom: () => void;
  onEditScenario: (scenario: ScenarioConfig) => void;
  onDeleteCustom: (scenarioId: string) => void;
  onImportScenarioJson: (scenario: ScenarioConfig) => void;
}

type CategoryFilter = '全部' | ScenarioTag;

const CATEGORY_PILLS: CategoryFilter[] = [
  '全部',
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

const PAGE_SIZE = 12;

export function LibraryModal(props: LibraryModalProps): React.ReactElement | null {
  if (!props.open) return null;
  return <LibraryModalInner {...props} />;
}

function LibraryModalInner({
  open,
  lang,
  scenarios: sourceScenarios,
  activeScenarioId,
  favorites,
  sceneSettings,
  onClose,
  onSelectAndPlay,
  onSelectOnly,
  onToggleFavorite,
  onCreateCustom,
  onEditScenario,
  onDeleteCustom,
  onImportScenarioJson,
}: LibraryModalProps): React.ReactElement {
  const isEn = lang === 'en-US';
  const scenarios = useMemo(
    () => sourceScenarios.map((s) => localizeScenario(s, lang)),
    [sourceScenarios, lang],
  );
  const [category, setCategory] = useState<CategoryFilter>('全部');
  const [showStrafe, setShowStrafe] = useState<boolean>(true);
  const [onlyFavorites, setOnlyFavorites] = useState<boolean>(false);
  const [query, setQuery] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [selectedId, setSelectedId] = useState<string>(activeScenarioId);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const gridScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSelectedId(activeScenarioId);
  }, [activeScenarioId]);

  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);
  const favoriteCount = useMemo(
    () => scenarios.reduce((acc, s) => acc + (favoriteSet.has(s.id) ? 1 : 0), 0),
    [scenarios, favoriteSet],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scenarios.filter((s) => {
      if (category === '自定义') {
        if (s.builtIn && !s.tags.includes('自定义')) return false;
      } else if (category !== '全部') {
        if (!s.tags.includes(category)) return false;
      }
      if (!showStrafe && category !== '急停' && (s.tags.includes('急停') || s.requireCounterStrafe)) {
        return false;
      }
      if (onlyFavorites && !favoriteSet.has(s.id)) {
        return false;
      }
      if (q) {
        const hay = `${s.name} ${s.subtitle} ${s.description} ${s.tags.join(' ')} ${s.id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [scenarios, category, showStrafe, onlyFavorites, favoriteSet, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  useEffect(() => {
    gridScrollRef.current?.scrollTo({ top: 0 });
  }, [safePage, category, onlyFavorites, showStrafe, query]);

  const pageStart = (safePage - 1) * PAGE_SIZE;
  const pageItems = useMemo(
    () => filtered.slice(pageStart, pageStart + PAGE_SIZE),
    [filtered, pageStart],
  );

  const selectedScenario = useMemo(
    () => scenarios.find((s) => s.id === selectedId) ?? filtered[0] ?? scenarios[0] ?? null,
    [scenarios, selectedId, filtered],
  );

  const handleSelectCard = (id: string) => {
    setSelectedId(id);
    setConfirmDeleteId(null);
    onSelectOnly(id);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed: unknown = JSON.parse(String(reader.result ?? ''));
        const sanitized = sanitizeSharedScenario(parsed);
        if (!sanitized) {
          setImportNotice({
            ok: false,
            text: isEn
              ? 'The JSON has no valid drill name or is not a drill.'
              : 'JSON 缺少有效的项目名称或格式不正确。',
          });
          return;
        }
        onImportScenarioJson(sanitized);
        setSelectedId(sanitized.id);
        setCategory('自定义');
        setPage(1);
        setImportNotice({
          ok: true,
          text: isEn
            ? `Imported custom drill "${sanitized.name}"`
            : `已导入自定义项目「${sanitized.name}」`,
        });
      } catch {
        setImportNotice({
          ok: false,
          text: isEn
            ? 'Could not parse this JSON file. Check its syntax.'
            : '无法解析该 JSON 文件，请检查语法格式。',
        });
      }
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleDeleteSelected = () => {
    if (!selectedScenario || selectedScenario.builtIn) return;
    if (confirmDeleteId !== selectedScenario.id) {
      setConfirmDeleteId(selectedScenario.id);
      return;
    }
    const deletingId = selectedScenario.id;
    onDeleteCustom(deletingId);
    setConfirmDeleteId(null);
    const fallback = scenarios.find((s) => s.id !== deletingId);
    if (fallback) {
      setSelectedId(fallback.id);
    }
  };

  const footer = (
    <div className="flex flex-wrap items-center justify-between gap-2.5 w-full">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onCreateCustom}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[var(--bg-dark)] text-white hover:brightness-110 cursor-pointer transition"
        >
          <Plus className="w-3.5 h-3.5 text-[#00B9AA]" />
          {isEn ? 'New Custom Drill' : '新建自定义项目'}
        </button>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer transition"
        >
          <Upload className="w-3.5 h-3.5 text-[var(--accent-teal)]" />
          {isEn ? 'Import JSON' : '导入 JSON'}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleImportFile}
          className="hidden"
        />

        {selectedScenario ? (
          <button
            type="button"
            onClick={() => onEditScenario(selectedScenario)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[var(--border-main)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer transition"
          >
            <CopyPlus className="w-3.5 h-3.5" />
            {selectedScenario.builtIn
              ? isEn
                ? 'Edit / Clone Drill'
                : '编辑/克隆当前项目'
              : isEn
                ? 'Edit Drill'
                : '编辑当前项目'}
          </button>
        ) : null}

        {selectedScenario && !selectedScenario.builtIn ? (
          <button
            type="button"
            onClick={handleDeleteSelected}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border cursor-pointer transition ${
              confirmDeleteId === selectedScenario.id
                ? 'bg-[var(--accent-red)] text-white border-[var(--accent-red)]'
                : 'border-[var(--accent-red-border)] text-[var(--accent-red)] bg-[var(--accent-red-soft)] hover:bg-[var(--accent-red)] hover:text-white'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            {confirmDeleteId === selectedScenario.id
              ? isEn
                ? 'Confirm Delete?'
                : '确认删除？'
              : isEn
                ? 'Delete'
                : '删除'}
          </button>
        ) : null}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 text-xs font-semibold rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer transition"
        >
          {isEn ? 'Back' : '返回'}
        </button>
        <button
          type="button"
          disabled={!selectedScenario}
          onClick={() => {
            if (selectedScenario) onSelectAndPlay(selectedScenario.id);
          }}
          className="ms-btn-primary inline-flex items-center gap-1.5 px-5 py-2 text-xs disabled:opacity-45"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          <span>{isEn ? 'Play Drill' : '开始游玩'}</span>
        </button>
      </div>
    </div>
  );

  return (
    <ModalShell
      lang={lang}
      open={open}
      onClose={onClose}
      darkHeader
      eyebrow={`SCENARIO LIBRARY · ${scenarios.length}`}
      title={isEn ? 'Scenario Library' : '训练项目库'}
      subtitle={
        selectedScenario
          ? isEn
            ? `Selected: ${selectedScenario.name} — ${selectedScenario.subtitle}`
            : `已选：${selectedScenario.name} — ${selectedScenario.subtitle}`
          : isEn
            ? 'Browse all built-in and custom 3D aim training scenarios'
            : '浏览全部内置与自定义 3D 瞄准训练项目'
      }
      maxWidthClass="max-w-6xl"
      bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden! p-0"
      footer={footer}
      headerRight={
        <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 text-white/85 text-[11px] font-mono-num">
          <span>{isEn ? `${filtered.length} shown` : `筛选 ${filtered.length}`}</span>
          <span className="text-white/35">/</span>
          <span>{isEn ? `${scenarios.length} total` : `共 ${scenarios.length} 项`}</span>
        </div>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden max-h-[min(680px,calc(92vh-148px))]">
        {/* Sticky Filter Toolbar */}
        <div className="shrink-0 flex flex-col gap-2.5 border-b border-[var(--border-main)] bg-[var(--bg-panel)] px-5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {/* Category Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              {CATEGORY_PILLS.map((cat) => {
                const active = category === cat;
                const isAimLab = cat === 'AimLab';
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setCategory(cat);
                      setPage(1);
                    }}
                    className={`px-3 py-1 rounded-full text-xs font-semibold border transition cursor-pointer ${
                      isAimLab
                        ? active
                          ? 'bg-[var(--bg-dark)] text-[#5EEAD4] border-[#00B9AA] ring-1 ring-[#00B9AA]/45 shadow-xs'
                          : 'bg-[var(--accent-teal-soft)]/60 text-[var(--accent-teal)] border-[var(--accent-teal)]/35 hover:border-[var(--accent-teal)] hover:bg-[var(--accent-teal-soft)]'
                        : active
                          ? 'bg-[var(--bg-dark)] text-white border-[var(--bg-dark)] shadow-xs'
                          : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border-[var(--border-main)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {cat === '全部' ? (isEn ? 'All' : '全部') : formatTag(lang, cat)}
                  </button>
                );
              })}
            </div>

            {/* Search Input */}
            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder={isEn ? 'Search drills or tags...' : '搜索项目名称 / 标签...'}
                className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg bg-[var(--bg-card)] border border-[var(--border-strong)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-red)]"
              />
              {query ? (
                <button
                  type="button"
                  aria-label={isEn ? 'Clear search' : '清空搜索'}
                  onClick={() => {
                    setQuery('');
                    setPage(1);
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-[var(--text-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showStrafe}
                  onChange={(e) => {
                    setShowStrafe(e.target.checked);
                    setPage(1);
                  }}
                  className="w-3.5 h-3.5 accent-[var(--accent-red)] cursor-pointer"
                />
                <span>{isEn ? 'Show Strafe Drills' : '显示急停项目'}</span>
              </label>

              <label className="inline-flex items-center gap-1.5 text-[var(--text-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={onlyFavorites}
                  onChange={(e) => {
                    setOnlyFavorites(e.target.checked);
                    setPage(1);
                  }}
                  className="w-3.5 h-3.5 accent-[var(--accent-amber)] cursor-pointer"
                />
                <span>{isEn ? `Saved Only (${favoriteCount})` : `仅看收藏（${favoriteCount}）`}</span>
              </label>
            </div>

            {/* Pagination Controls */}
            <div className="flex items-center gap-1.5">
              {filtered.length > 0 ? (
                <span className="hidden md:inline font-mono-num text-[11px] text-[var(--text-muted)] mr-1">
                  {isEn
                    ? `${pageStart + 1}–${Math.min(pageStart + PAGE_SIZE, filtered.length)} of ${filtered.length}`
                    : `第 ${pageStart + 1}–${Math.min(pageStart + PAGE_SIZE, filtered.length)} / ${filtered.length} 项`}
                </span>
              ) : null}
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded-md text-xs font-medium border border-[var(--border-main)] bg-[var(--bg-card)] text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                {isEn ? 'Prev' : '上一页'}
              </button>
              {totalPages > 1 && totalPages <= 8 ? (
                <div className="hidden sm:flex items-center gap-1">
                  {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setPage(num)}
                      className={`min-w-[26px] h-[26px] px-1.5 rounded-md font-mono-num text-[11px] font-semibold border transition cursor-pointer ${
                        safePage === num
                          ? 'bg-[var(--bg-dark)] text-white border-[var(--bg-dark)]'
                          : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border-[var(--border-main)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {num}
                    </button>
                  ))}
                </div>
              ) : null}
              <span className="px-1.5 font-mono-num text-xs font-semibold text-[var(--text-secondary)]">
                {safePage}/{totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded-md text-xs font-medium border border-[var(--border-main)] bg-[var(--bg-card)] text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                {isEn ? 'Next' : '下一页'}
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable Card Grid Area */}
        <div ref={gridScrollRef} className="min-h-0 flex-1 overflow-y-auto ms-scroll px-5 py-4 space-y-3">

        {importNotice ? (
          <div
            className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium ${
              importNotice.ok
                ? 'bg-[var(--accent-teal-soft)] text-[var(--accent-teal)]'
                : 'bg-[var(--accent-red-soft)] text-[var(--accent-red)]'
            }`}
          >
            <span>{importNotice.text}</span>
            <button
              type="button"
              onClick={() => setImportNotice(null)}
              className="opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : null}

        {/* 4-Column Card Grid */}
        {pageItems.length === 0 ? (
          <div className="py-16 rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-card)] flex flex-col items-center justify-center gap-2 text-center">
            <div className="text-sm font-bold text-[var(--text-primary)]">
              {isEn ? 'No matching drills' : '没有匹配的训练项目'}
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              {category === '自定义'
                ? isEn
                  ? 'You have no custom drills yet. Use "New Custom Drill" at the bottom left or import a JSON file.'
                  : '你还没有自定义项目，可以点击左下角「新建自定义项目」或导入 JSON。'
                : isEn
                  ? 'Try another category, clear the search, or turn on "Show Strafe Drills".'
                  : '尝试切换分类、清空搜索词或开启「显示急停项目」。'}
            </p>
            <button
              type="button"
              onClick={() => {
                setCategory('全部');
                setShowStrafe(true);
                setOnlyFavorites(false);
                setQuery('');
                setPage(1);
              }}
              className="mt-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--border-main)] cursor-pointer"
            >
              {isEn ? 'Reset Filters' : '重置筛选条件'}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {pageItems.map((s) => {
              const isSelected = selectedScenario?.id === s.id;
              const isFav = favoriteSet.has(s.id);
              const isHovered = hoveredId === s.id;

              return (
                <div
                  key={s.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleSelectCard(s.id)}
                  onDoubleClick={() => onSelectAndPlay(s.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSelectCard(s.id);
                    }
                  }}
                  onMouseEnter={() => setHoveredId(s.id)}
                  onMouseLeave={() => setHoveredId((prev) => (prev === s.id ? null : prev))}
                  className={`group rounded-xl overflow-hidden border bg-[var(--bg-card)] text-left transition-all cursor-pointer flex flex-col ${
                    isSelected
                      ? 'border-[var(--accent-red)] ring-2 ring-[var(--accent-red-soft)] shadow-md'
                      : 'border-[var(--border-main)] hover:border-[var(--border-strong)] shadow-[var(--shadow-card)]'
                  }`}
                >
                  {/* Animated Preview Header */}
                  <div className="relative bg-[var(--bg-range)] overflow-hidden">
                    <ScenarioPreviewCanvas
                      lang={lang}
                      scenario={s}
                      sceneSettings={sceneSettings}
                      animate={isHovered}
                      height={108}
                      className="w-full block"
                    />

                    {/* Top-left NEW / 自定义 skewed badge */}
                    <div className="absolute top-2 left-2 flex items-center gap-1">
                      {!s.builtIn ? (
                        <span
                          className="inline-block px-1.5 py-0.5 text-[9px] font-extrabold tracking-wider text-white bg-[#00B9AA] border border-white/90 rounded shadow-xs"
                          style={{ transform: 'skewX(-10deg)' }}
                        >
                          {isEn ? 'CUSTOM' : '自定义'}
                        </span>
                      ) : s.isNew ? (
                        <span className="ms-new-badge">NEW</span>
                      ) : null}
                    </div>

                    {/* Top-right favorite star */}
                    <button
                      type="button"
                      aria-label={
                        isEn
                          ? isFav
                            ? 'Remove from favorites'
                            : 'Add to favorites'
                          : isFav
                            ? '取消收藏'
                            : '收藏项目'
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFavorite(s.id);
                      }}
                      className={`absolute top-1.5 right-1.5 w-7 h-7 rounded-full flex items-center justify-center backdrop-blur-xs transition cursor-pointer ${
                        isFav
                          ? 'bg-amber-400/90 text-[#141311]'
                          : 'bg-black/45 text-white/80 hover:bg-black/70 hover:text-amber-300'
                      }`}
                    >
                      <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-current' : ''}`} />
                    </button>

                    {/* Subtle hover preview pill */}
                    <span
                      className={`absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded text-[9px] font-semibold backdrop-blur-xs transition ${
                        isHovered
                          ? 'bg-[var(--accent-teal)]/85 text-white'
                          : 'bg-black/45 text-white/70'
                      }`}
                    >
                      {isHovered ? (isEn ? 'Live Preview' : '实时预览') : isEn ? 'Hover Preview' : '悬停预览'}
                    </span>
                  </div>

                  {/* Card Body */}
                  <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <ScenarioIcon
                          icon={s.icon}
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isSelected ? 'text-[var(--accent-red)]' : 'text-[var(--text-muted)]'
                          }`}
                        />
                        <span className="text-xs font-bold text-[var(--text-primary)] truncate">
                          {s.name}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[var(--text-secondary)] truncate">
                        {s.subtitle}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1">
                      {s.tags.slice(0, 3).map((tag) => (
                        <span
                          key={tag}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                            tag === '自定义'
                              ? 'bg-[var(--accent-teal-soft)] text-[var(--accent-teal)]'
                              : tag === 'AimLab'
                                ? 'bg-[var(--bg-dark)] text-[#5EEAD4] font-semibold'
                                : tag === '360°'
                                  ? 'bg-[var(--accent-teal-soft)]/80 text-[var(--accent-teal)] font-semibold'
                                  : tag === '急停'
                                    ? 'bg-[var(--accent-red-soft)] text-[var(--accent-red)]'
                                    : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {formatTag(lang, tag)}
                        </span>
                      ))}
                      <span className="ml-auto text-[10px] font-mono-num text-[var(--text-muted)]">
                        {s.defaultDurationSec}s
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        </div>
      </div>
    </ModalShell>
  );
}
