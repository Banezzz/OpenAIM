import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PreaimRouteBar } from '../../components/common/PreaimRouteBar';
import { ViewportHud } from '../../components/shell/ViewportHud';
import { buildPreaimMapScene } from '../../engine/PreaimMapBuilder';
import { SceneBuilder } from '../../engine/SceneBuilder';
import { createTarget } from '../../engine/TargetFactory';
import {
  ALL_SCOPE_MODE_OPTIONS,
  BUILTIN_SCENARIOS,
  createHudStore,
  createSeededRng,
  deepMerge,
  DEFAULT_PREAIM_ROUTE_ID,
  DEFAULT_SETTINGS,
  formatPreaimSideLabel,
  getDefenderHeadPosition,
  getPreaimMapById,
  getPreaimRouteById,
  getPreaimRoutesForMap,
  IDLE_COMPREHENSIVE_STATE,
  isPreaimRouteId,
  localizeScenario,
  pickAntiSqueeze1DX,
  pickAntiSqueeze2D,
  PREAIM_MAPS,
  PREAIM_ROUTES,
  resolvePostShotScopeZoom,
  resolveScopePressZoom,
  resolveScopeReleaseZoom,
  validateAndParseFullBackup,
  WEAPON_SPECS,
} from '../index';

const CJK_REGEX = /[\u3000-\u303F\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;

describe('OpenAim v5.0 Cross-Module Integration Suite', () => {
  it('unifies all 12 official Valorant maps & 30 Attack/Defense routes with headless 3D greybox scenes and zero-CJK en-US PreaimRouteBar', () => {
    expect(PREAIM_MAPS).toHaveLength(12);
    expect(PREAIM_ROUTES).toHaveLength(30);

    const attackRoutes = PREAIM_ROUTES.filter((r) => r.side === 'attack');
    const defenseRoutes = PREAIM_ROUTES.filter((r) => r.side === 'defense');
    expect(attackRoutes).toHaveLength(15);
    expect(defenseRoutes).toHaveLength(15);

    const uniqueRouteIds = new Set(PREAIM_ROUTES.map((r) => r.id));
    expect(uniqueRouteIds.size).toBe(30);
    expect(isPreaimRouteId(DEFAULT_PREAIM_ROUTE_ID)).toBe(true);
    expect(isPreaimRouteId('invalid-route-id')).toBe(false);

    // Every single one of the 12 maps has both Attack and Defense routes and renders zero CJK in en-US
    for (const map of PREAIM_MAPS) {
      expect(getPreaimMapById(map.id).id).toBe(map.id);
      const mapAll = getPreaimRoutesForMap(map.id);
      const mapAttack = getPreaimRoutesForMap(map.id, 'attack');
      const mapDefense = getPreaimRoutesForMap(map.id, 'defense');

      expect(mapAttack.length).toBeGreaterThanOrEqual(1);
      expect(mapDefense.length).toBeGreaterThanOrEqual(1);
      expect(mapAll.length).toBe(mapAttack.length + mapDefense.length);
      expect(map.routeIds.length).toBe(mapAll.length);

      for (const route of [mapAttack[0], mapDefense[0]]) {
        const enHtml = renderToStaticMarkup(
          React.createElement(PreaimRouteBar, {
            lang: 'en-US',
            routeId: route.id,
            onSelectRoute: () => {},
            teachingMode: true,
            onToggleTeachingMode: () => {},
            currentAngleIndex: 0,
            clearedCount: 0,
            lastError: { totalDeg: 1.4, horizDeg: -1.1, vertDeg: 0.8 },
            isOverPeek: true,
            overPeekCount: 2,
          }),
        );
        expect(enHtml).toContain(map.nameEn);
        expect(enHtml).toContain(formatPreaimSideLabel('attack', 'en-US'));
        expect(enHtml).toContain(formatPreaimSideLabel('defense', 'en-US'));
        expect(
          CJK_REGEX.test(enHtml),
          `Expected zero CJK in en-US PreaimRouteBar for ${map.id} (${route.id})`,
        ).toBe(false);

        const compactEnHtml = renderToStaticMarkup(
          React.createElement(PreaimRouteBar, {
            lang: 'en-US',
            routeId: route.id,
            onSelectRoute: () => {},
            teachingMode: false,
            onToggleTeachingMode: () => {},
            currentAngleIndex: 1,
            compact: true,
            interactive: false,
          }),
        );
        expect(CJK_REGEX.test(compactEnHtml)).toBe(false);
      }
    }

    // Headless buildPreaimMapScene & SceneBuilder integration across all 30 routes
    const sceneBuilder = new SceneBuilder();
    for (const route of PREAIM_ROUTES) {
      expect(getPreaimRouteById(route.id).id).toBe(route.id);
      const handle = buildPreaimMapScene(route, DEFAULT_SETTINGS.scene, {
        teachingMode: true,
        activeWaypointIdx: 0,
        nextAngleId: route.angles[0].id,
      });
      expect(handle.coverBoxes.length).toBeGreaterThan(4);
      expect(handle.envMeshes.length).toBeGreaterThan(8);
      handle.updateTeachingState({
        teachingMode: false,
        activeWaypointIdx: Math.min(1, route.waypoints.length - 1),
        nextAngleId: route.angles[1]?.id ?? null,
      });
      handle.dispose();
      expect(handle.envMeshes).toHaveLength(0);
    }

    // Verify SceneBuilder routes preaim_corridor through PreaimMapBuilder cleanly
    const lotusDef = getPreaimRouteById('lotus-c-defense');
    sceneBuilder.configurePreaimRoute(lotusDef, {
      teachingMode: true,
      activeWaypointIdx: 0,
      nextAngleId: lotusDef.angles[0].id,
    });
    sceneBuilder.setArena('preaim_corridor', DEFAULT_SETTINGS.scene);
    expect(sceneBuilder.getCoverBoxes().length).toBeGreaterThan(4);
    expect(sceneBuilder.getEnvironmentMeshes().length).toBeGreaterThan(8);
    sceneBuilder.dispose();

    // Verify TargetFactory standing/head-glitch (1.56m) vs crouch (1.08m) bot head Y alignment
    const aimPt = new THREE.Vector3();
    const standingBot = createTarget({
      targetId: 'bot-stand',
      shape: 'bot',
      radius: 1.0,
      maxHp: 100,
      sceneSettings: DEFAULT_SETTINGS.scene,
      crouched: false,
    });
    standingBot.group.position.set(2.5, 0.95, -14.0);
    standingBot.getAimPointWorld(aimPt, true);
    expect(aimPt.y).toBeCloseTo(0.95 + 1.56, 5);
    standingBot.dispose();

    const crouchedBot = createTarget({
      targetId: 'bot-crouch',
      shape: 'bot',
      radius: 1.0,
      maxHp: 100,
      sceneSettings: DEFAULT_SETTINGS.scene,
      crouched: true,
    });
    const crouchAngle = PREAIM_ROUTES[0].angles.find((a) => a.stance === 'crouch')!;
    crouchedBot.group.position.set(
      crouchAngle.position[0],
      crouchAngle.position[1],
      crouchAngle.position[2],
    );
    crouchedBot.getAimPointWorld(aimPt, true);
    expect(aimPt.y).toBeCloseTo(getDefenderHeadPosition(crouchAngle).y, 5);
    crouchedBot.dispose();
  });

  it('verifies Operator hold vs single-click toggle (1-click open / 1-click immediate close) vs toggle_cycle and HUD scope pills', () => {
    const op = WEAPON_SPECS.operator;
    expect(op.adsZoom).toBe(2.5);
    expect(op.secondaryZoom).toBe(5.0);
    expect(ALL_SCOPE_MODE_OPTIONS.map((o) => o.value)).toEqual([
      'hold',
      'toggle',
      'toggle_cycle',
    ]);

    // 1. 'hold' mode: opens 2.5x while held, closes immediately on RMB release
    let holdZoom = 1;
    holdZoom = resolveScopePressZoom(holdZoom, 'hold', op.adsZoom, op.secondaryZoom);
    expect(holdZoom).toBe(2.5);
    expect(resolvePostShotScopeZoom(holdZoom, 'hold', op.isSniper, true)).toBe(2.5);
    holdZoom = resolveScopeReleaseZoom(holdZoom, 'hold');
    expect(holdZoom).toBe(1);

    // 2. 'toggle' mode: 1st RMB click opens 2.5x, 2nd RMB click immediately closes to 1.0x (never trapped in 5.0x)
    let toggleZoom = 1;
    toggleZoom = resolveScopePressZoom(toggleZoom, 'toggle', op.adsZoom, op.secondaryZoom);
    toggleZoom = resolveScopeReleaseZoom(toggleZoom, 'toggle');
    expect(toggleZoom).toBe(2.5);
    toggleZoom = resolvePostShotScopeZoom(toggleZoom, 'toggle', op.isSniper, false);
    expect(toggleZoom).toBe(2.5);
    toggleZoom = resolveScopePressZoom(toggleZoom, 'toggle', op.adsZoom, op.secondaryZoom);
    toggleZoom = resolveScopeReleaseZoom(toggleZoom, 'toggle');
    expect(toggleZoom).toBe(1);

    // 3. 'toggle_cycle' mode: 1.0x -> 2.5x -> 5.0x -> 1.0x
    let cycleZoom = 1;
    cycleZoom = resolveScopePressZoom(cycleZoom, 'toggle_cycle', op.adsZoom, op.secondaryZoom);
    cycleZoom = resolveScopeReleaseZoom(cycleZoom, 'toggle_cycle');
    expect(cycleZoom).toBe(2.5);
    cycleZoom = resolveScopePressZoom(cycleZoom, 'toggle_cycle', op.adsZoom, op.secondaryZoom);
    cycleZoom = resolveScopeReleaseZoom(cycleZoom, 'toggle_cycle');
    expect(cycleZoom).toBe(5.0);
    cycleZoom = resolveScopePressZoom(cycleZoom, 'toggle_cycle', op.adsZoom, op.secondaryZoom);
    cycleZoom = resolveScopeReleaseZoom(cycleZoom, 'toggle_cycle');
    expect(cycleZoom).toBe(1);

    // 4. ViewportHud pre-start sniper quick pill renders cleanly in zh-CN & en-US (zero CJK in en-US)
    const quickScopeBase = BUILTIN_SCENARIOS.find((s) => s.id === 'quick-scope')!;
    const hudStore = createHudStore(quickScopeBase.defaultDurationSec);
    const enSettings = {
      ...structuredClone(DEFAULT_SETTINGS),
      display: { ...DEFAULT_SETTINGS.display, language: 'en-US' as const },
      controls: { ...DEFAULT_SETTINGS.controls, adsMode: 'toggle' as const },
    };
    const enSniperHud = renderToStaticMarkup(
      React.createElement(ViewportHud, {
        hudStore,
        scenario: localizeScenario(quickScopeBase, 'en-US'),
        settings: enSettings,
        quickTweak: { sizeMultiplier: 1, speedMultiplier: 1, durationSec: 45 },
        onChangeAdsMode: () => {},
        isFullscreen: false,
        comprehensive: IDLE_COMPREHENSIVE_STATE,
        activePlaylist: null,
        tunerSession: null,
        onStartSingle: () => {},
        onStartComprehensive: () => {},
        onOpenTuner: () => {},
        onResume: () => {},
        onRestart: () => {},
        onStopToIdle: () => {},
        onOpenSettings: () => {},
        onToggleFullscreen: () => {},
        onCancelSession: () => {},
      }),
    );
    expect(enSniperHud).toContain('Hold Scope');
    expect(enSniperHud).toContain('Click Toggle');
    expect(CJK_REGEX.test(enSniperHud)).toBe(false);

    // Backup sanitization preserves all 3 scope modes & falls back invalid route IDs safely
    const mergedToggleCycle = deepMerge(
      DEFAULT_SETTINGS as unknown as Record<string, unknown>,
      {
        controls: { adsMode: 'toggle_cycle' },
        training: { preaimRouteId: 'corrode-b-defense', preaimTeachingMode: false },
      },
    );
    const parsed = validateAndParseFullBackup(
      JSON.stringify({
        version: 1,
        exportedAt: '2026-12-10T00:00:00.000Z',
        settings: mergedToggleCycle,
        history: [],
        customScenarios: [],
        customPlaylists: [],
        favorites: [],
      }),
    );
    expect(parsed.bundle?.settings.controls.adsMode).toBe('toggle_cycle');
    expect(parsed.bundle?.settings.training.preaimRouteId).toBe('corrode-b-defense');
    expect(parsed.bundle?.settings.training.preaimTeachingMode).toBe(false);
  });

  it('produces 100% deterministic anti-squeeze respawns on headshot-line with zero same-pocket camping', () => {
    const headshotLine = BUILTIN_SCENARIOS.find((s) => s.id === 'headshot-line')!;
    expect(headshotLine.targetCount).toBe(4);
    expect(headshotLine.spawnWidth).toBeCloseTo(16.4, 5);
    expect(headshotLine.minSpacing).toBeCloseTo(1.85, 5);

    const simulateSeededHeadshotLine = (seed: string) => {
      const rng = createSeededRng(`${seed}::${headshotLine.id}`);
      const halfW = headshotLine.spawnWidth * 0.5;
      const minSpace = Math.max(headshotLine.minSpacing, 1.15 * headshotLine.targetRadius);
      const targets: Array<{ x: number; y: number; z: number }> = [];
      let lastKilledPos: { x: number; y: number; z: number } | null = null;

      // Initial 4 bots
      for (let i = 0; i < headshotLine.targetCount; i++) {
        const pt = pickAntiSqueeze2D({
          halfWidth: halfW,
          halfHeight: 0,
          centerY: 0,
          minY: 0,
          maxY: 0,
          distMin: headshotLine.distanceMin,
          distMax: headshotLine.distanceMax,
          minSpacing: minSpace,
          existingPositions: targets,
          lastKilledPos,
          rng,
        });
        targets.push(pt);
      }

      const initialXs = targets.map((t) => t.x);
      const respawnLog: Array<{ x: number; z: number; jumpDist: number }> = [];

      // 240 kills mixing adversarial pocket-camping near x = -1.5m and target switching
      for (let step = 0; step < 240; step++) {
        let killIdx = 0;
        if (step % 4 === 3) {
          killIdx = step % targets.length;
        } else {
          let bestDist = Infinity;
          for (let i = 0; i < targets.length; i++) {
            const d = Math.abs(targets[i].x - -1.5);
            if (d < bestDist) {
              bestDist = d;
              killIdx = i;
            }
          }
        }
        const killed = targets.splice(killIdx, 1)[0];
        lastKilledPos = { ...killed };

        const next = pickAntiSqueeze2D({
          halfWidth: halfW,
          halfHeight: 0,
          centerY: 0,
          minY: 0,
          maxY: 0,
          distMin: headshotLine.distanceMin,
          distMax: headshotLine.distanceMax,
          minSpacing: minSpace,
          existingPositions: targets,
          lastKilledPos,
          rng,
        });

        // Verify strict spacing from all 3 living bots
        for (const living of targets) {
          expect(Math.abs(next.x - living.x)).toBeGreaterThanOrEqual(minSpace - 1e-6);
        }

        const jumpDist = Math.abs(next.x - killed.x);
        expect(jumpDist).toBeGreaterThanOrEqual(2.1);

        targets.push(next);
        respawnLog.push({ x: next.x, z: next.z, jumpDist });
      }

      // Direct 1D solver deterministic parity check
      const final1D = pickAntiSqueeze1DX({
        halfWidth: halfW,
        minSpacing: minSpace,
        existingXs: targets.map((t) => t.x),
        lastKilledX: lastKilledPos?.x ?? null,
        rng,
      });

      return { initialXs, respawnLog, final1D };
    };

    const runA = simulateSeededHeadshotLine('DAILY-2026-12-10');
    const runB = simulateSeededHeadshotLine('DAILY-2026-12-10');
    const runDifferent = simulateSeededHeadshotLine('DAILY-2026-12-11');

    expect(runA.initialXs).toEqual(runB.initialXs);
    expect(runA.respawnLog).toEqual(runB.respawnLog);
    expect(runA.final1D).toBe(runB.final1D);
    expect(runA.respawnLog).not.toEqual(runDifferent.respawnLog);

    const allXs = [...runA.initialXs, ...runA.respawnLog.map((r) => r.x)];
    const minX = Math.min(...allXs);
    const maxX = Math.max(...allXs);
    expect(minX).toBeLessThan(-6.5);
    expect(maxX).toBeGreaterThan(6.5);
  });
});
