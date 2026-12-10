import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildPreaimMapScene } from '../../engine/PreaimMapBuilder';
import { DEFAULT_SETTINGS } from '../defaults';
import {
  computeRouteCoverBoxes,
  evaluateOverPeekExposure,
  getDefenderHeadPosition,
  getPlayerEyeAt,
  PREAIM_PLAYER_EYE_HEIGHT,
} from '../preaimMaps';
import { ROUTES_PACK_5 } from '../preaimPack5';
import { assertAuthenticRouteInvariants } from './preaimInvariants';

describe('Pre-Aim Pack 5 (1:1 3D Mid-Control & 3-Site B-Site Expansion — 6 Sectors, 12 Routes, 144 Angles)', () => {
  it('exports 12 Attack & Defense routes across Ascent Mid, Haven B, Split Mid, Breeze Mid, Lotus B, and Sunset Mid', () => {
    expect(ROUTES_PACK_5).toHaveLength(12);
    expect(ROUTES_PACK_5.filter((r) => r.side === 'attack')).toHaveLength(6);
    expect(ROUTES_PACK_5.filter((r) => r.side === 'defense')).toHaveLength(6);
    expect(ROUTES_PACK_5.reduce((sum, r) => sum + r.angles.length, 0)).toBeGreaterThanOrEqual(120);
  });

  it.each(ROUTES_PACK_5)('$id satisfies all 3D terrain, sightline, crate-top, and reachability invariants', (route) => {
    assertAuthenticRouteInvariants(route, 0.43);
    const cover = computeRouteCoverBoxes(route);
    for (const [i, angle] of route.angles.entries()) {
      const [sx, sy, sz] = angle.safePos;
      const safeEye = getPlayerEyeAt(route, sx, sz, false, sy);
      expect(evaluateOverPeekExposure(safeEye, route.angles.slice(i), cover).count, angle.id).toBe(0);
    }
  });

  it.each(ROUTES_PACK_5)('$id exposes every target head cleanly through the rendered Three.js 3D scene', (route) => {
    const scene = buildPreaimMapScene(route, DEFAULT_SETTINGS.scene);
    try {
      scene.group.updateMatrixWorld(true);
      for (const angle of route.angles) {
        const eye = new THREE.Vector3(...angle.peekPos);
        eye.y += PREAIM_PLAYER_EYE_HEIGHT;
        const head = getDefenderHeadPosition(angle);
        const dir = new THREE.Vector3(head.x, head.y, head.z).sub(eye);
        const dist = dir.length();
        const hits = new THREE.Raycaster(eye, dir.normalize(), 0, dist).intersectObjects(
          scene.envMeshes,
          false,
        );
        expect(hits.map((h) => h.object.name), angle.id).toEqual([]);
      }
    } finally {
      scene.dispose();
    }
  });
});
