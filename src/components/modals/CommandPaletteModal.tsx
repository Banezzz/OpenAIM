import type React from 'react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  Check,
  Crosshair,
  Gauge,
  History,
  Languages,
  ListChecks,
  Maximize2,
  Medal,
  Palette,
  Play,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { tr } from '../../core/i18n';
import { PREAIM_ROUTE_CATALOG } from '../../core/preaimCatalog';
import type { PreaimRouteId } from '../../core/preaimTypes';
import type { UiThemeId } from '../../core/themes';
import type {
  AppLanguage,
  RunTelemetry,
  ScenarioConfig,
  TrainingPlaylist,
} from '../../core/types';
import { ScenarioIcon } from '../common/ScenarioIcon';
import { CHART_TEXT } from './chartInk';
import {
  buildPaletteEntries,
  CJK_PATTERN,
  GROUP_CATEGORY,
  queryPalette,
  type PaletteCategory,
  type PaletteEntry,
  type PaletteGroupId,
  type PaletteHit,
  type PaletteToolAction,
} from './commandPaletteIndex';

export interface CommandPaletteModalProps {
  open: boolean;
  lang: AppLanguage;
  scenarios: ScenarioConfig[];
  playlists: TrainingPlaylist[];
  history: RunTelemetry[];
  activeScenarioId: string;
  activePreaimRouteId: PreaimRouteId;
  activeTheme: UiThemeId;
  immersionMode: boolean;
  onClose: () => void;
  onLaunchScenario: (scenarioId: string, playImmediately: boolean) => void;
  onLaunchPreaimRoute: (routeId: PreaimRouteId, playImmediately: boolean) => void;
  onStartPlaylist: (playlist: TrainingPlaylist) => void;
  onSelectTheme: (themeId: UiThemeId) => void;
  onApplyProCrosshair: (code: string, label: string) => void;
  onRunToolAction: (action: PaletteToolAction) => void;
}

const GROUP_LABELS: Record<PaletteGroupId, { zh: string; en: string }> = {
  smart: { zh: '为你推荐', en: 'Recommended for You' },
  drills: { zh: '训练科目', en: 'Drills' },
  maps: { zh: '预瞄地图', en: 'Pre-Aim Maps' },
  playlists: { zh: '训练清单', en: 'Playlists' },
  tools: { zh: '工具', en: 'Tools' },
  themes: { zh: '主题', en: 'Themes' },
  crosshairs: { zh: '职业准星', en: 'Pro Crosshairs' },
};

const TOOL_ICONS: Record<PaletteToolAction, React.ComponentType<{ className?: string }>> = {
  rank_card: Medal,
  benchmarks: Gauge,
  tuner: SlidersHorizontal,
  converter: ArrowRightLeft,
  theme_studio: Palette,
  settings: Settings,
  history: History,
  toggle_immersion: Maximize2,
  toggle_lang: Languages,
};

const MAX_VISIBLE_CALLOUTS = 4;

function isPlayable(entry: PaletteEntry): boolean {
  const { kind } = entry.command;
  return kind === 'scenario' || kind === 'route' || kind === 'playlist';
}

/** Marks the typed phrase when it is literally visible; bilingual matches stay unmarked. */
function HighlightedText({ text, query }: { text: string; query: string }): React.ReactElement {
  const needle = query.trim().toLowerCase();
  const at = needle ? text.toLowerCase().indexOf(needle) : -1;
  if (at < 0) return <>{text}</>;
  const end = at + needle.length;
  return (
    <>
      {text.slice(0, at)}
      <mark className="rounded-xs bg-[var(--accent-red-soft)] font-extrabold text-inherit">
        {text.slice(at, end)}
      </mark>
      {text.slice(end)}
    </>
  );
}

function EntryGlyph({ entry }: { entry: PaletteEntry }): React.ReactElement {
  if (entry.group === 'themes' && entry.swatches) {
    return (
      <span className="grid h-8 w-8 shrink-0 grid-cols-2 overflow-hidden rounded-lg border border-[var(--border-strong)]">
        {entry.swatches.map((hex, i) => (
          <span key={i} style={{ backgroundColor: hex }} />
        ))}
      </span>
    );
  }
  let icon: React.ReactElement;
  if (entry.command.kind === 'tool') {
    const ToolIcon = TOOL_ICONS[entry.command.action];
    icon = <ToolIcon className="h-4 w-4" />;
  } else if (entry.group === 'smart') {
    icon = <Sparkles className="h-4 w-4 text-[var(--accent-red)]" />;
  } else if (entry.group === 'crosshairs') {
    icon = <Crosshair className="h-4 w-4" />;
  } else if (entry.group === 'playlists') {
    icon = <ListChecks className="h-4 w-4" />;
  } else {
    icon = <ScenarioIcon icon={entry.scenarioIcon ?? ''} className="h-4 w-4" />;
  }
  return (
    <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-main)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
      {icon}
      {entry.group === 'crosshairs' && entry.swatches ? (
        <span
          className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border border-[var(--border-strong)]"
          style={{ backgroundColor: entry.swatches[0] }}
        />
      ) : null}
    </span>
  );
}

function PaletteRow({
  hit,
  domId,
  selected,
  query,
  isEn,
  onHover,
  onRun,
}: {
  hit: PaletteHit;
  domId: string;
  selected: boolean;
  query: string;
  isEn: boolean;
  onHover: () => void;
  onRun: (playImmediately: boolean) => void;
}): React.ReactElement {
  const { entry, matchedAngles } = hit;
  const hiddenAngles = matchedAngles.length - MAX_VISIBLE_CALLOUTS;
  return (
    <div
      id={domId}
      role="option"
      aria-selected={selected}
      data-entry-id={entry.id}
      // Scrolling under a resting pointer fires mouseenter; only real movement may take selection.
      onMouseMove={selected ? undefined : onHover}
      onClick={() => onRun(false)}
      className={`flex cursor-pointer items-center gap-3 rounded-xl border px-2.5 py-2 ${
        selected
          ? 'border-[var(--accent-red-border)] bg-[var(--accent-red-soft)]'
          : 'border-transparent'
      }`}
    >
      <EntryGlyph entry={entry} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-[13px] font-bold text-[var(--text-primary)]">
            <HighlightedText text={entry.title} query={query} />
          </span>
          {entry.active ? (
            <span
              className="inline-flex shrink-0 items-center gap-0.5 text-[10px] font-bold"
              style={{ color: CHART_TEXT.teal }}
            >
              <Check className="h-3 w-3" />
              {isEn ? 'Active' : '当前'}
            </span>
          ) : null}
        </div>
        <div className="truncate text-[11px] text-[var(--text-secondary)]">{entry.subtitle}</div>
        {matchedAngles.length > 0 ? (
          <div className="mt-1 flex flex-wrap items-center gap-1" data-testid="palette-callouts">
            {matchedAngles.slice(0, MAX_VISIBLE_CALLOUTS).map((angle) => (
              <span
                key={angle.id}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--accent-teal)] bg-[var(--accent-teal-soft)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--text-primary)]"
              >
                <span className="font-mono-num text-[9.5px] text-[var(--text-secondary)]">
                  #{angle.order}
                </span>
                <span>
                  <HighlightedText text={isEn ? angle.calloutEn : angle.calloutZh} query={query} />
                </span>
              </span>
            ))}
            {hiddenAngles > 0 ? (
              <span className="font-mono-num text-[10.5px] text-[var(--text-secondary)]">
                +{hiddenAngles}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
      {entry.badge ? (
        <span className="hidden max-w-32 shrink-0 truncate rounded-md border border-[var(--border-main)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)] sm:inline">
          {entry.badge}
        </span>
      ) : null}
      {isPlayable(entry) ? (
        <button
          type="button"
          // Options must not hold tab stops; Shift+Enter is the keyboard path to the same action.
          tabIndex={-1}
          title="Shift+Enter"
          onClick={(e) => {
            e.stopPropagation();
            onRun(true);
          }}
          className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
            selected
              ? 'border-[var(--accent-red)] bg-[var(--accent-red)] text-white'
              : 'border-[var(--border-main)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--accent-red)]'
          }`}
        >
          <Play className="h-3 w-3 fill-current" />
          {isEn ? 'Play' : '立即开练'}
        </button>
      ) : null}
    </div>
  );
}

/** Closed palettes mount nothing, so every opening starts with an empty query. */
export function CommandPaletteModal(props: CommandPaletteModalProps): React.ReactElement | null {
  if (!props.open) return null;
  return <CommandPaletteInner {...props} />;
}

function CommandPaletteInner({
  lang,
  scenarios,
  playlists,
  history,
  activeScenarioId,
  activePreaimRouteId,
  activeTheme,
  immersionMode,
  onClose,
  onLaunchScenario,
  onLaunchPreaimRoute,
  onStartPlaylist,
  onSelectTheme,
  onApplyProCrosshair,
  onRunToolAction,
}: CommandPaletteModalProps): React.ReactElement {
  const isEn = lang === 'en-US';
  const domPrefix = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<PaletteCategory>('all');
  /** Null means "the first result"; an id that is no longer listed falls back to it as well. */
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const entries = useMemo(
    () =>
      buildPaletteEntries({
        lang,
        scenarios,
        playlists,
        history,
        activeScenarioId,
        activePreaimRouteId,
        activeTheme,
        immersionMode,
      }),
    [
      lang,
      scenarios,
      playlists,
      history,
      activeScenarioId,
      activePreaimRouteId,
      activeTheme,
      immersionMode,
    ],
  );
  const sections = useMemo(
    () => queryPalette(entries, query, category),
    [entries, query, category],
  );
  const hits = useMemo(() => sections.flatMap((s) => s.hits), [sections]);
  const selectedIndex = Math.max(
    0,
    hits.findIndex((h) => h.entry.id === selectedId),
  );
  const selectedEntry: PaletteEntry | undefined = hits[selectedIndex]?.entry;
  const optionDomId = (entryId: string): string => `${domPrefix}-${entryId}`;
  const selectedDomId = selectedEntry ? optionDomId(selectedEntry.id) : undefined;

  // Read during the first render: by the time effects run, `autoFocus` has already moved focus.
  const [previousFocus] = useState(() =>
    typeof document === 'undefined' ? null : document.activeElement,
  );
  // Launching a drill must not refocus a shell button, or Space would press it during the run.
  const restoreFocusRef = useRef(true);
  useEffect(() => {
    inputRef.current?.focus();
    return () => {
      if (
        restoreFocusRef.current &&
        previousFocus instanceof HTMLElement &&
        previousFocus.isConnected
      ) {
        previousFocus.focus();
      }
    };
  }, [previousFocus]);

  useEffect(() => {
    if (selectedDomId) {
      document.getElementById(selectedDomId)?.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedDomId]);

  const changeQuery = (next: string): void => {
    setQuery(next);
    setSelectedId(null);
  };

  const changeCategory = (next: PaletteCategory): void => {
    setCategory(next);
    setSelectedId(null);
    inputRef.current?.focus();
  };

  const runEntry = (entry: PaletteEntry, playImmediately: boolean): void => {
    restoreFocusRef.current = false;
    // Close first: a command may open another modal, and that state update has to win.
    onClose();
    const { command } = entry;
    switch (command.kind) {
      case 'scenario':
        onLaunchScenario(command.scenarioId, playImmediately);
        break;
      case 'route':
        onLaunchPreaimRoute(command.routeId, playImmediately);
        break;
      case 'playlist':
        onStartPlaylist(command.playlist);
        break;
      case 'theme':
        onSelectTheme(command.themeId);
        break;
      case 'crosshair':
        onApplyProCrosshair(command.code, command.label);
        break;
      case 'tool':
        onRunToolAction(command.action);
        break;
    }
  };

  const moveSelection = (delta: number): void => {
    if (hits.length === 0) return;
    const next = (selectedIndex + delta + hits.length) % hits.length;
    setSelectedId(hits[next].entry.id);
  };

  const trapTab = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    const stops = dialogRef.current?.querySelectorAll<HTMLElement>(
      'input, button:not([tabindex="-1"])',
    );
    if (!stops || stops.length === 0) return;
    const first = stops[0];
    const last = stops[stops.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    // Enter, arrows, and Escape belong to the IME while pinyin is being composed.
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    switch (e.key) {
      case 'Escape':
        e.preventDefault();
        e.stopPropagation();
        onClose();
        break;
      case 'ArrowDown':
        e.preventDefault();
        moveSelection(1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        moveSelection(-1);
        break;
      case 'Enter':
        // Focused buttons keep their native Enter behavior.
        if (e.target instanceof HTMLButtonElement || !selectedEntry) return;
        e.preventDefault();
        runEntry(selectedEntry, e.shiftKey);
        break;
      case 'Tab':
        trapTab(e);
        break;
    }
  };

  const categories: Array<{ id: PaletteCategory; label: string }> = [
    { id: 'all', label: isEn ? 'All' : '全部' },
    { id: 'drills', label: `${isEn ? 'Drills' : '科目'} (${scenarios.length})` },
    { id: 'maps', label: `${isEn ? 'Maps' : '预瞄地图'} (${PREAIM_ROUTE_CATALOG.length})` },
    { id: 'playlists', label: isEn ? 'Playlists' : '清单' },
    { id: 'tools', label: isEn ? 'Themes & Tools' : '主题与工具' },
  ];

  // The English UI never echoes a Chinese query back into its own copy.
  const emptyText =
    isEn && CJK_PATTERN.test(query)
      ? 'No matching results'
      : tr(lang, 'palette.empty', { query: query.trim() });

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={tr(lang, 'palette.title')}
      onKeyDown={handleKeyDown}
      className="fixed inset-0 z-50 flex items-start justify-center p-2.5 pt-[10vh] sm:p-4 sm:pt-[12vh]"
    >
      <div className="absolute inset-0 bg-black/52 backdrop-blur-[4px]" onClick={onClose} />

      <div
        // Focusable so a click on empty space keeps keyboard focus inside the dialog.
        tabIndex={-1}
        className="relative z-10 flex max-h-[76vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-panel)] shadow-[var(--shadow-modal)] outline-none"
      >
        <div className="h-[3px] w-full shrink-0 bg-[var(--accent-red)]" />

        <div className="flex shrink-0 items-center gap-2.5 border-b border-[var(--border-main)] bg-[var(--bg-card)] px-4 py-3">
          <Search className="h-4.5 w-4.5 shrink-0 text-[var(--text-secondary)]" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={hits.length > 0}
            aria-controls={`${domPrefix}-list`}
            aria-activedescendant={selectedDomId}
            aria-autocomplete="list"
            aria-label={tr(lang, 'palette.title')}
            autoFocus
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(e) => changeQuery(e.target.value)}
            placeholder={
              isEn
                ? 'Search drills, maps, callouts, themes, settings…'
                : '搜索科目、地图、点位、主题、设置…'
            }
            className="min-w-0 flex-1 bg-transparent text-[15px] font-semibold text-[var(--text-primary)] outline-none placeholder:font-normal placeholder:text-[var(--text-muted)]"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close command palette' : '关闭命令面板'}
            className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-main)] text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div
          role="group"
          aria-label={isEn ? 'Filter results' : '筛选结果'}
          className="ms-scroll flex shrink-0 gap-1.5 overflow-x-auto border-b border-[var(--border-main)] px-4 py-2"
        >
          {categories.map((c) => {
            const active = c.id === category;
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={active}
                onClick={() => changeCategory(c.id)}
                className={`shrink-0 cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                  active
                    ? 'border-[var(--accent-red)] bg-[var(--accent-red-soft)] text-[var(--text-primary)]'
                    : 'border-[var(--border-main)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                }`}
              >
                {c.label}
              </button>
            );
          })}
        </div>

        <div className="ms-scroll min-h-0 flex-1 overflow-y-auto px-2.5 py-2">
          <div id={`${domPrefix}-list`} role="listbox" aria-label={tr(lang, 'palette.title')}>
            {sections.map((section) => {
              const label = GROUP_LABELS[section.group][isEn ? 'en' : 'zh'];
              return (
                <div key={section.group} role="group" aria-label={label} className="mb-2">
                  <div
                    aria-hidden="true"
                    className="px-2.5 py-1 text-[11px] font-bold text-[var(--text-secondary)]"
                  >
                    {label}
                  </div>
                  {section.hits.map((hit) => (
                    <PaletteRow
                      key={hit.entry.id}
                      hit={hit}
                      domId={optionDomId(hit.entry.id)}
                      selected={hit.entry.id === selectedEntry?.id}
                      query={query}
                      isEn={isEn}
                      onHover={() => setSelectedId(hit.entry.id)}
                      onRun={(play) => runEntry(hit.entry, play)}
                    />
                  ))}
                  {section.hiddenCount > 0 ? (
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => changeCategory(GROUP_CATEGORY[section.group])}
                      className="mt-0.5 ml-2.5 cursor-pointer text-[11px] font-semibold text-[var(--text-secondary)] underline-offset-2 hover:text-[var(--text-primary)] hover:underline"
                    >
                      {isEn ? `Show ${section.hiddenCount} more` : `查看其余 ${section.hiddenCount} 项`}
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
          {hits.length === 0 ? (
            <div role="status" className="px-4 py-10 text-center">
              <p className="text-sm font-semibold text-[var(--text-primary)]">{emptyText}</p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {isEn
                  ? 'Try a drill, a map, or a callout such as "Pizza" or "A Hell".'
                  : '试试科目名、地图名，或「披萨房」「A 树屋」这样的点位。'}
              </p>
            </div>
          ) : null}
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-[var(--border-main)] bg-[var(--bg-card)] px-4 py-2 text-[11px] text-[var(--text-secondary)]">
          <span>{tr(lang, 'palette.navigateHint')}</span>
          <span>{isEn ? 'Shift+Enter Play now' : 'Shift+Enter 立即开练'}</span>
        </div>
      </div>
    </div>
  );
}
