import type React from 'react';
import { useCallback, useEffect, useState } from 'react';
import {
  Crosshair,
  Gamepad2,
  Keyboard,
  Monitor,
  Palette,
  RotateCcw,
  Target,
  Trash2,
  Volume2,
} from 'lucide-react';
import { DEFAULT_SETTINGS } from '../../../core/defaults';
import { tr } from '../../../core/i18n';
import type {
  AppSettings,
  CustomAudioMap,
  CustomAudioSlot,
  FlashAgentType,
  FlashSoundStyle,
  GunSoundStyle,
  HitSoundPreset,
  MeleeWeaponStyle,
} from '../../../core/types';
import { ModalShell } from '../../common/ModalShell';
import { AudioTab, DisplayTab } from './DisplayAudioTabs';
import { ControlsTab, GameTab, TrainingTab } from './GameControlsTabs';
import { CrosshairTab, SceneTab } from './SceneCrosshairTabs';
import { applySceneEdit } from './sceneThemeLink';

export type SettingsTabId =
  | 'game'
  | 'controls'
  | 'training'
  | 'scene'
  | 'crosshair'
  | 'display'
  | 'audio';

export interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  initialTab?: SettingsTabId;
  onClose: () => void;
  onSave: (next: AppSettings) => void;
  onResetAllData: () => void;
  onOpenConverter: () => void;
  onTestSound: (
    kind: 'gunshot' | 'hit' | 'headshot' | 'kill' | 'flash' | 'dodge' | 'switch',
    preset?: HitSoundPreset,
    opts?: {
      gunStyle?: GunSoundStyle;
      flashAgent?: FlashAgentType;
      flashStyle?: FlashSoundStyle;
      meleeStyle?: MeleeWeaponStyle;
    },
  ) => void;
  customAudio?: CustomAudioMap;
  onUpdateCustomAudio?: (slot: CustomAudioSlot, dataUrl: string | null) => void;
}

const TAB_ITEMS: Array<{
  id: SettingsTabId;
  label: string;
  en: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'game', label: '游戏', en: 'GAME', icon: Gamepad2 },
  { id: 'controls', label: '操作', en: 'CONTROLS', icon: Keyboard },
  { id: 'training', label: '训练', en: 'TRAINING', icon: Target },
  { id: 'scene', label: '场景', en: 'SCENE', icon: Palette },
  { id: 'crosshair', label: '准星', en: 'CROSSHAIR', icon: Crosshair },
  { id: 'display', label: '显示', en: 'DISPLAY', icon: Monitor },
  { id: 'audio', label: '音频', en: 'AUDIO', icon: Volume2 },
];

export function SettingsModal(props: SettingsModalProps): React.ReactElement | null {
  if (!props.open) return null;
  return <SettingsModalInner {...props} />;
}

function SettingsModalInner({
  open,
  settings,
  initialTab = 'game',
  onClose,
  onSave,
  onResetAllData,
  onOpenConverter,
  onTestSound,
  customAudio,
  onUpdateCustomAudio,
}: SettingsModalProps): React.ReactElement {
  const [activeTab, setActiveTab] = useState<SettingsTabId>(initialTab);
  const [draft, setDraft] = useState<AppSettings>(() => structuredClone(settings));
  const [confirmResetAll, setConfirmResetAll] = useState<boolean>(false);
  const [isCapturingKey, setIsCapturingKey] = useState<boolean>(false);

  useEffect(() => {
    setDraft(structuredClone(settings));
  }, [settings]);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const handleCapturingChange = useCallback((capturing: boolean) => {
    setIsCapturingKey(capturing);
  }, []);

  const handleResetCurrentTab = () => {
    setDraft((prev) => {
      switch (activeTab) {
        case 'game':
          return { ...prev, game: structuredClone(DEFAULT_SETTINGS.game) };
        case 'controls':
          return { ...prev, controls: structuredClone(DEFAULT_SETTINGS.controls) };
        case 'training':
          return { ...prev, training: structuredClone(DEFAULT_SETTINGS.training) };
        case 'scene':
          return { ...prev, scene: structuredClone(DEFAULT_SETTINGS.scene) };
        case 'crosshair':
          return { ...prev, crosshair: structuredClone(DEFAULT_SETTINGS.crosshair) };
        case 'display':
          return { ...prev, display: structuredClone(DEFAULT_SETTINGS.display) };
        case 'audio':
          return { ...prev, audio: structuredClone(DEFAULT_SETTINGS.audio) };
      }
    });
  };

  const handleSaveAndClose = () => {
    onSave(draft);
    onClose();
  };

  const handleSafeClose = () => {
    if (isCapturingKey) return;
    onClose();
  };

  const currentTabMeta = TAB_ITEMS.find((t) => t.id === activeTab) ?? TAB_ITEMS[0];
  const lang = draft.display.language;
  const isEn = lang === 'en-US';

  const footer = (
    <div className="flex flex-wrap items-center justify-between gap-2 w-full">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleResetCurrentTab}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[var(--border-main)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer transition"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          {tr(lang, 'settings.resetTab')}
        </button>

        {confirmResetAll ? (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--accent-red-soft)] border border-[var(--accent-red-border)] text-xs">
            <span className="font-semibold text-[var(--accent-red)]">
              {isEn ? 'Wipe all local data?' : '清空全部本地数据？'}
            </span>
            <button
              type="button"
              onClick={() => {
                setConfirmResetAll(false);
                onResetAllData();
                onClose();
              }}
              className="px-2 py-0.5 rounded bg-[var(--accent-red)] text-white font-bold text-[11px] cursor-pointer"
            >
              {isEn ? 'Confirm' : '确认初始化'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmResetAll(false)}
              className="px-2 py-0.5 rounded bg-[var(--bg-card)] text-[var(--text-secondary)] font-medium text-[11px] border border-[var(--border-main)] cursor-pointer"
            >
              {tr(lang, 'settings.cancel')}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmResetAll(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg text-[var(--accent-red)] hover:bg-[var(--accent-red-soft)] cursor-pointer transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {tr(lang, 'settings.resetAll')}
          </button>
        )}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 text-xs font-semibold rounded-lg border border-[var(--border-strong)] bg-[var(--bg-card)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer transition"
        >
          {tr(lang, 'settings.cancel')}
        </button>
        <button
          type="button"
          onClick={handleSaveAndClose}
          className="ms-btn-primary px-5 py-2 text-xs"
        >
          {tr(lang, 'settings.save')}
        </button>
      </div>
    </div>
  );

  return (
    <ModalShell
      open={open}
      onClose={handleSafeClose}
      lang={lang}
      darkHeader
      eyebrow="OPENAIM SETTINGS"
      title={tr(lang, 'settings.title')}
      subtitle={
        isEn
          ? `Active tab: ${currentTabMeta.en} · Changes are persisted locally when you click Save & Close`
          : `当前分类：${currentTabMeta.label} · 改动将在点击「保存并关闭」后写入本地`
      }
      maxWidthClass="max-w-5xl"
      bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden! p-0"
      closeOnBackdrop={!isCapturingKey}
      footer={footer}
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row max-h-[min(680px,calc(92vh-148px))]">
        {/* Left Vertical Tab Rail (horizontal scroll on mobile) */}
        <nav
          aria-label={isEn ? 'Settings categories' : '设置分类'}
          className="md:w-44 shrink-0 min-h-0 bg-[var(--bg-subtle)] border-b md:border-b-0 md:border-r border-[var(--border-main)] p-2 flex md:flex-col gap-1 overflow-x-auto md:overflow-y-auto ms-scroll"
        >
          {TAB_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setConfirmResetAll(false);
                }}
                className={`relative flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-left shrink-0 transition cursor-pointer ${
                  active
                    ? 'bg-[var(--bg-dark)] text-white border-l-[3px] border-l-[var(--accent-red)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)] border-l-[3px] border-l-transparent'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-[var(--accent-red)]' : 'text-[var(--text-muted)]'
                  }`}
                />
                <div className="leading-tight">
                  <div className="text-xs font-bold">{isEn ? item.en : item.label}</div>
                  {!isEn ? (
                    <div
                      className={`hidden md:block text-[9px] tracking-[0.12em] uppercase mt-0.5 ${
                        active ? 'text-white/55' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {item.en}
                    </div>
                  ) : null}
                </div>
              </button>
            );
          })}
        </nav>

        {/* Right Scrollable Panel */}
        <div className="min-h-0 flex-1 overflow-y-auto ms-scroll p-4 sm:p-5 bg-[var(--bg-panel)]">
          {activeTab === 'game' && (
            <GameTab
              lang={lang}
              game={draft.game}
              aspectRatio={draft.display.aspectRatio}
              onChange={(game) => setDraft((prev) => ({ ...prev, game }))}
              onOpenConverter={() => {
                onSave(draft);
                onOpenConverter();
              }}
            />
          )}
          {activeTab === 'controls' && (
            <ControlsTab
              lang={lang}
              controls={draft.controls}
              onChange={(controls) => setDraft((prev) => ({ ...prev, controls }))}
              onCapturingChange={handleCapturingChange}
            />
          )}
          {activeTab === 'training' && (
            <TrainingTab
              lang={lang}
              training={draft.training}
              onChange={(training) => setDraft((prev) => ({ ...prev, training }))}
            />
          )}
          {activeTab === 'scene' && (
            <SceneTab
              lang={lang}
              scene={draft.scene}
              themeId={draft.display.uiTheme}
              syncSceneWithTheme={draft.display.syncSceneWithTheme}
              onToggleSyncSceneWithTheme={(syncSceneWithTheme) =>
                setDraft((prev) => ({
                  ...prev,
                  display: { ...prev.display, syncSceneWithTheme },
                }))
              }
              onChange={(scene) => setDraft((prev) => applySceneEdit(prev, scene))}
            />
          )}
          {activeTab === 'crosshair' && (
            <CrosshairTab
              lang={lang}
              crosshair={draft.crosshair}
              onChange={(crosshair) => setDraft((prev) => ({ ...prev, crosshair }))}
            />
          )}
          {activeTab === 'display' && (
            <DisplayTab
              display={draft.display}
              activeGame={draft.game.activeGame}
              customHfov={draft.game.customHfov}
              onChange={(display) => setDraft((prev) => ({ ...prev, display }))}
              onTestSound={onTestSound}
            />
          )}
          {activeTab === 'audio' && (
            <AudioTab
              lang={lang}
              audio={draft.audio}
              customAudio={customAudio}
              onChange={(audio) => setDraft((prev) => ({ ...prev, audio }))}
              onUpdateCustomAudio={onUpdateCustomAudio}
              onTestSound={onTestSound}
            />
          )}
        </div>
      </div>
    </ModalShell>
  );
}
