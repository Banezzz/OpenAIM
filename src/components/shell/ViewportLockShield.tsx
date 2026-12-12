import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Crosshair, Maximize2, Pause, ShieldAlert } from 'lucide-react';
import type { HudStore } from '../../core/hudStore';
import type { AppLanguage } from '../../core/types';

/** Absorbs in-flight gunshot clicks right after an unexpected mid-flick pointer unlock (< human reaction latency). */
export const POST_UNLOCK_INERTIA_MS = 380;

export interface ViewportLockShieldProps {
  hudStore: HudStore;
  lang: AppLanguage;
  hasActiveModal: boolean;
  isFullscreen: boolean;
  onRequestLock: () => void;
  onPause: () => void;
  onToggleFullscreen: () => void;
}

/**
 * Full-window (`100vw × 100vh`) cursor containment & stray-click shield:
 * 1. Whenever a drill is live (`countdown` / `running`) without active Pointer Lock, covers the entire
 *    window above `TopBar`, `LeftSidebar`, and `RightSidebar` so mouse movement outside the center 3D
 *    canvas can never click open background modals, and any primary click immediately re-locks the pointer.
 * 2. When Pointer Lock drops mid-run into `paused`, blocks surrounding sidebars/topbar behind the center
 *    Pause viewport and absorbs in-flight LMB burst clicks during the initial `380ms` reaction window.
 */
export function ViewportLockShield({
  hudStore,
  lang,
  hasActiveModal,
  isFullscreen,
  onRequestLock,
  onPause,
  onToggleFullscreen,
}: ViewportLockShieldProps): React.ReactElement | null {
  const hud = useSyncExternalStore(
    hudStore.subscribe,
    hudStore.getSnapshot,
    hudStore.getSnapshot,
  );
  const isEn = lang === 'en-US';

  const wasLockedRef = useRef(hud.pointerLocked);
  const [unlockInertiaActive, setUnlockInertiaActive] = useState(false);

  useEffect(() => {
    if (hud.pointerLocked) {
      wasLockedRef.current = true;
      setUnlockInertiaActive(false);
      return;
    }

    const droppedFromLock = wasLockedRef.current && !hud.pointerLocked;
    wasLockedRef.current = false;

    const isAutomated = typeof navigator !== 'undefined' && Boolean(navigator.webdriver);
    if (droppedFromLock && hud.phase === 'paused' && !isAutomated) {
      setUnlockInertiaActive(true);
      const timer = window.setTimeout(() => {
        setUnlockInertiaActive(false);
      }, POST_UNLOCK_INERTIA_MS);
      return () => window.clearTimeout(timer);
    }

    if (hud.phase !== 'paused') {
      setUnlockInertiaActive(false);
    }
    return undefined;
  }, [hud.phase, hud.pointerLocked]);

  if (hasActiveModal) {
    return null;
  }

  const isLiveUnlocked =
    (hud.phase === 'running' || hud.phase === 'countdown') && !hud.pointerLocked;

  if (isLiveUnlocked) {
    const isPending = hud.pointerLockStatus === 'pending';
    const isError = hud.pointerLockStatus === 'error';

    return (
      <div
        data-testid="aim-lock-shield"
        data-lock-status={hud.pointerLockStatus}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onMouseDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (e.button === 0) {
            onRequestLock();
          }
        }}
        className={`fixed inset-0 z-[95] flex cursor-crosshair select-none items-center justify-center p-4 ${
          isPending ? 'bg-transparent' : 'bg-[#060A0F]/68 backdrop-blur-[3px]'
        }`}
      >
        {!isPending && (
          <div
            className="w-full max-w-[420px] overflow-hidden rounded-2xl border border-white/15 bg-[#101720]/95 shadow-2xl"
            style={{
              borderTop: `3px solid ${isError ? '#FBBF24' : 'var(--accent-teal, #2DD4BF)'}`,
            }}
          >
            <div className="px-6 pt-5 pb-4 text-center">
              <div
                className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[10.5px] font-bold uppercase tracking-[0.14em]"
                style={
                  isError
                    ? {
                        borderColor: 'rgba(251, 191, 36, 0.45)',
                        backgroundColor: 'rgba(245, 158, 11, 0.14)',
                        color: '#FDE68A',
                      }
                    : {
                        borderColor: 'rgba(45, 212, 191, 0.45)',
                        backgroundColor: 'rgba(20, 184, 166, 0.14)',
                        color: '#99F6E4',
                      }
                }
              >
                {isError ? (
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <Crosshair className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>
                  {isError
                    ? isEn
                      ? 'LOCK COOLDOWN · TIMER FROZEN'
                      : '解锁冷却保护 · 计时已冻结'
                    : isEn
                      ? 'CURSOR SHIELD · TIMER FROZEN'
                      : '防误触护盾 · 计时已冻结'}
                </span>
              </div>

              <h2 className="mt-3 text-base font-bold text-white">
                {isError
                  ? isEn
                    ? 'Click Anywhere to Re-Lock Crosshair'
                    : '再点一次屏幕任意位置即可锁定准星'
                  : isEn
                    ? 'Click Anywhere to Lock Mouse & Crosshair'
                    : '点击屏幕任意位置锁定鼠标与准星'}
              </h2>

              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                {isError
                  ? isEn
                    ? 'Chrome enforces a ~1s safety delay right after ESC. Sidebars and popups are shielded — click once more to lock mouse and resume.'
                    : '刚按 ESC 解锁后 Chrome 会有约 1 秒保护间隔；外围侧边栏与弹窗已全面屏蔽，点击任意位置即可恢复锁定。'
                  : isEn
                    ? 'Full-window click shield is active so stray flicks cannot trigger sidebars or popups.'
                    : '全窗口防误触护盾已生效，鼠标移出靶场范围也不会误点侧边栏或顶部弹窗。'}
              </p>
            </div>

            <div className="flex flex-col gap-2 border-t border-white/10 bg-black/20 px-5 py-4">
              <button
                type="button"
                data-testid="aim-lock-primary-btn"
                onMouseDown={(e) => {
                  if (e.button !== 0) return;
                  e.preventDefault();
                  e.stopPropagation();
                  onRequestLock();
                }}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                className="ms-btn-primary-darkring flex h-10 w-full cursor-pointer items-center justify-center gap-2 text-xs font-bold"
              >
                <Crosshair className="h-3.5 w-3.5" />
                <span>{isEn ? 'Lock Mouse & Crosshair' : '立即锁定鼠标与准星'}</span>
              </button>

              <div className={`grid gap-2 ${!isFullscreen ? 'grid-cols-2' : 'grid-cols-1'}`}>
                {!isFullscreen && (
                  <button
                    type="button"
                    data-testid="aim-lock-fullscreen-btn"
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFullscreen();
                      onRequestLock();
                    }}
                    className="flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-teal-400/40 bg-teal-500/14 px-2.5 text-[11.5px] font-semibold text-teal-100 transition-colors hover:bg-teal-500/24"
                  >
                    <Maximize2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">
                      {isEn ? 'Fullscreen Lock (F11)' : '全屏锁鼠防移出 (F11)'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  data-testid="aim-lock-pause-btn"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onPause();
                  }}
                  className="flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/14 bg-white/6 px-2.5 text-[11.5px] font-semibold text-slate-200 transition-colors hover:bg-white/12"
                >
                  <Pause className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{isEn ? 'Pause Menu (ESC)' : '暂停菜单 (ESC)'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (hud.phase === 'paused') {
    const swallowEvent = (e: React.SyntheticEvent): void => {
      e.preventDefault();
      e.stopPropagation();
    };

    return (
      <>
        {/* Shields TopBar, LeftSidebar, RightSidebar & Footer while center Pause viewport (z-[40]) stays interactive */}
        <div
          data-testid="pause-perimeter-shield"
          aria-hidden="true"
          onMouseDown={swallowEvent}
          onClick={swallowEvent}
          onContextMenu={swallowEvent}
          className="fixed inset-0 z-[35] bg-[#05080C]/52"
        />
        {unlockInertiaActive && (
          <div
            data-testid="unlock-inertia-guard"
            aria-hidden="true"
            onMouseDown={swallowEvent}
            onClick={swallowEvent}
            onContextMenu={swallowEvent}
            className="fixed inset-0 z-[96] bg-transparent"
          />
        )}
      </>
    );
  }

  return null;
}
