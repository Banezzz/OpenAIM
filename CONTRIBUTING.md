# Contributing to OpenAim

Thank you for helping make **OpenAim** the best free, open-source 3D Web & Desktop FPS aim trainer!

## Development Setup

Requirements: **Node.js 22 LTS** and **pnpm 10+**.

```bash
git clone https://github.com/Banezzz/mslab-local.git openaim
cd openaim
pnpm install --frozen-lockfile
pnpm dev
```

Open `http://127.0.0.1:5173` in Chrome or Edge for full Pointer Lock `unadjustedMovement` raw input support.

## Quality Checks

Before opening a pull request, make sure all local checks pass:

```bash
pnpm typecheck
pnpm test
pnpm build
```

## Ways to Contribute

- **New built-in scenarios**: Add a `ScenarioConfig` entry to `src/core/scenariosExtra.ts` (zero external assets required). Or design it in the in-app Scenario Editor and export JSON.
- **New curated playlists**: Add a tiered playlist to `src/core/playlists.ts`.
- **New 3D arenas or movement patterns**: See [CUSTOMIZATION.md](./CUSTOMIZATION.md) for architecture boundaries between `src/core/` (pure math & state), `src/engine/` (decoupled Three.js & Web Audio), and `src/components/` (React UI).
- **Translations (i18n)**: Extend `src/core/i18n.ts`.
- **Desktop packaging (Tauri v2)**: See `src-tauri/` and the Desktop section in [README.md](./README.md).

## Guidelines

- Keep `src/engine/` completely decoupled from React state so the 3D render loop sustains high refresh rates (144–500 Hz).
- Keep zero external proprietary audio/texture assets (use procedural Web Audio / CanvasTexture, or allow user-uploaded local files).
- Use small, single-purpose conventional commits (`feat:`, `fix:`, `perf:`, `test:`, `docs:`).
- Write unit tests in `src/core/__tests__/` or `src/engine/__tests__/` for math, state machines, and regressions.
