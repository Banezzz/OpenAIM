# 二次开发与定制化指南（CUSTOMIZATION.md）

本项目采用 **数据驱动 + 3D 引擎与 React UI 彻底解耦** 的分层结构，Three.js 渲染循环完全独立于 React 状态树，方便你在不影响帧率的前提下添加任意定制功能。

## 目录结构

```text
src/
├── core/                  # 纯 TypeScript 契约、数学公式与数据注册表（无 React/Three 依赖）
│   ├── types.ts           # 全局类型定义（ScenarioConfig, AppSettings, RunTelemetry, ReplayFrame 等）
│   ├── defaults.ts        # 游戏预设、武器数值、默认设置、场景配色预设
│   ├── sensitivity.ts     # cm/360、eDPI、HFOV/VFOV、鼠标 delta -> 弧度换算
│   ├── crosshair.ts       # 瓦式准星代码解析 / 导出 & 职业预设
│   ├── scenarios.ts       # 核心内置训练场景与自定义场景工厂（总计 68 项，按 5 级球体视角分层）
│   ├── scenariosExtra.ts  # 12 项 Aim Lab 经典模式、扩展战术场景与 10 项急停变体生成器
│   ├── playlists.ts       # 22 套按段位与专项分类的内置训练清单
│   ├── i18n.ts            # 简体中文 / English 界面文案字典与标签映射
│   ├── catalogI18n.ts     # 全部 68 个内置训练项目与 22 套清单的双语元数据映射
│   ├── rankCard.ts        # Voltaic / AimLab 风格六维段位评分模型与推荐算法
│   ├── flashMath.ts       # 6 种特工/战术闪光的水平俯视偏航角、遮挡与立体声声像计算
│   ├── hudStore.ts        # 独立于 React 状态树的 30Hz 轻量外部 HUD 订阅存储
│   ├── session.ts         # 综合测试与训练清单游标的纯函数状态机
│   ├── share.ts           # #scenario= URL Base64URL 场景短链编解码与输入清洗
│   ├── tuner.ts           # PSA 多轮双盲灵敏度自适应二分收敛算法
│   ├── analytics.ts       # 过冲/欠冲智能诊断、综合评分汇总、CSV 导出
│   └── storage.ts         # localStorage 持久化、近 15 局回放渐进压缩与完整 JSON 备份
├── engine/                # 独立 Three.js 3D 靶场与 Web Audio 合成引擎
│   ├── AimEngine.ts       # 主循环、Pointer Lock 原始输入、物理/急停、计分与生命周期
│   ├── SceneBuilder.ts    # 7 种 3D 场地（标准靶场、预瞄走廊、拐角、壹决、五窗、矮墙、斜坡）构建
│   ├── TargetFactory.ts   # 球体 / 装甲人形机器人 / 舒尔特数字靶板共享几何缓存构建
│   ├── WeaponViewmodel.ts # 第一人称主武器造型、4 种近战刀检视与后坐力/换弹动画
│   ├── EffectsManager.ts  # 子弹曳光、击杀粒子、3D 命中/未命中落点对象池
│   ├── TrajectoryTracker.ts # 鼠标角轨迹、~25Hz 回放帧录制、过冲/欠冲与路径效率采样
│   └── AudioSynth.ts      # Web Audio API 6 套枪声包、4 套闪光音、空间立体声与自定义音频播放
└── components/
    ├── common/            # ModalShell, CrosshairOverlay, ScenarioPreviewCanvas, PlaylistArtwork
    ├── shell/             # TopBar, LeftSidebar, RightSidebar, ViewportHud (React.lazy 解耦弹窗)
    └── modals/            # 设置中心、项目库、编辑器、盲测调试、六维段位卡、2D 轨迹回放、历史与趋势
src-tauri/                 # Tauri v2 跨平台轻量桌面端配置与三端图标资源（icons/）
```

## 常见定制方式

### 1. 免写代码新增训练项目 / 清单
- 在左侧栏点击 **更多 → 新建自定义项目**（或选中任意内置项目点击 **编辑/克隆**），即可调整目标形态、数量、半径、距离、空间分布、运动模式、急停惩罚、武器锁定、反应延迟等全部参数，并支持导出 JSON 分享或备份。
- 在 **训练清单 → 新建清单** 中可将内置与自定义项目自由编排、设置每项时长与重复轮数。

### 2. 代码级新增内置场景（含双语文案）
1. 在 `src/core/scenarios.ts`（或 `src/core/scenariosExtra.ts`）的内置场景数组中追加一条 `ScenarioConfig` 记录，即可自动接入项目库、趋势统计、清单编辑器、段位卡与动态预览画布。
2. 在 `src/core/catalogI18n.ts` 的 `SCENARIO_EN` 中补充该场景 `id` 对应的英文 `name` / `subtitle` / `description`（`pnpm test` 会自动校验全部内置项目与清单在 `en-US` 模式下无中文残留）。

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
