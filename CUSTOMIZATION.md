# 二次开发与定制化指南（CUSTOMIZATION.md）

本项目采用 **数据驱动 + 3D 引擎与 React UI 彻底解耦** 的分层结构，Three.js 渲染循环完全独立于 React 状态树，方便你在不影响帧率的前提下添加任意定制功能。

## 目录结构

```text
src/
├── core/                  # 纯 TypeScript 契约、数学公式与数据注册表（无 React/Three 依赖）
│   ├── types.ts           # 全局类型定义（ScenarioConfig, AppSettings, RunTelemetry 等）
│   ├── defaults.ts        # 游戏预设、武器数值、默认设置、场景配色预设
│   ├── sensitivity.ts     # cm/360、eDPI、HFOV/VFOV、鼠标 delta -> 弧度换算
│   ├── crosshair.ts       # 瓦式准星代码解析 / 导出 & 职业预设
│   ├── scenarios.ts       # 24 个内置训练场景（数据驱动注册表）
│   ├── playlists.ts       # 11 套内置训练清单
│   ├── tuner.ts           # PSA 多轮盲测灵敏度收敛算法
│   ├── analytics.ts       # 过冲/欠冲智能诊断、综合评分汇总、CSV 导出
│   └── storage.ts         # localStorage 持久化与完整 JSON 备份导入导出
├── engine/                # 独立 Three.js 3D 靶场与 Web Audio 合成引擎
│   ├── AimEngine.ts       # 主循环、Pointer Lock、物理/急停、计分与生命周期
│   ├── SceneBuilder.ts    # 4 种 3D 场地构建与配色热更新
│   ├── TargetFactory.ts   # 球体 / 人形机器人 / 数字靶板几何构建
│   ├── WeaponViewmodel.ts # 第一人称武器模型与后坐力/检视/换弹动画
│   ├── EffectsManager.ts  # 子弹曳光、击杀粒子、3D 命中/未命中落点
│   ├── TrajectoryTracker.ts # 鼠标角轨迹、过冲/欠冲与路径效率采样
│   └── AudioSynth.ts      # Web Audio API 程序化音效合成器
└── components/
    ├── common/            # ModalShell, CrosshairOverlay, ScenarioPreviewCanvas, PlaylistArtwork
    ├── shell/             # TopBar, LeftSidebar, RightSidebar, ViewportHud
    └── modals/            # 设置中心、项目库、编辑器、盲测调试、数据分析、历史与趋势
```

## 常见定制方式

### 1. 免写代码新增训练项目 / 清单
- 在左侧栏点击 **更多 → 新建自定义项目**（或选中任意内置项目点击 **编辑/克隆**），即可调整目标形态、数量、半径、距离、空间分布、运动模式、急停惩罚、武器锁定、反应延迟等全部参数，并支持导出 JSON 分享或备份。
- 在 **训练清单 → 新建清单** 中可将内置与自定义项目自由编排、设置每项时长与重复轮数。

### 2. 代码级新增内置场景
在 `src/core/scenarios.ts` 的 `BUILTIN_SCENARIOS` 数组中追加一条 `ScenarioConfig` 记录即可自动出现在项目库、趋势统计、清单编辑器与动态预览画布中。

### 3. 新增目标运动轨迹（`MovementPattern`）
1. 在 `src/core/types.ts` 的 `MovementPattern` 联合类型中添加新名称（例如 `'zigzag_dash'`）。
2. 在 `src/engine/AimEngine.ts` 的目标位置更新 `switch (movement)` 分支中编写位移逻辑。
3. 在 `src/components/modals/ScenarioEditorModal.tsx` 的运动模式下拉列表中增加选项。

### 4. 新增 3D 场地（`ArenaLayout`）
1. 在 `src/core/types.ts` 的 `ArenaLayout` 中添加新 ID（例如 `'ascent_mid'`）。
2. 在 `src/engine/SceneBuilder.ts` 中添加几何体与掩体碰撞盒 `coverBoxes`（自动接入射击遮挡与玩家碰撞）。

### 5. 新增游戏预设或武器
- 游戏预设：编辑 `src/core/defaults.ts` 中的 `GAME_PRESETS`（填写精确的 `yawDegPerCount`、`baseHfov`、`fovBaseAspect`）。
- 武器数值：编辑 `src/core/defaults.ts` 中的 `WEAPON_SPECS`，并在 `src/engine/AudioSynth.ts` 添加对应枪声包络。

### 6. 替换或接入自定义音效 / 分析算法
- 所有音效均位于 `src/engine/AudioSynth.ts`，可将指定方法替换为 `AudioBuffer` 加载自定义 `.wav/.mp3`。
- 灵敏度诊断逻辑完全隔离在 `src/core/analytics.ts`，并配有 `src/core/__tests__/core.test.ts` 单测，修改后运行 `pnpm test` 即可验证。
