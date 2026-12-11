# OpenAim · 开源练枪室

[![License: MIT](https://img.shields.io/badge/License-MIT-00B9AA.svg)](./LICENSE)
[![CI](https://img.shields.io/badge/CI-GitHub%20Actions-141311.svg)](./.github/workflows/ci.yml)

**OpenAim** 是一个**完全免费、MIT 开源、零后端依赖、本地隐私优先**的 3D Web / 桌面 FPS 练枪与灵敏度盲测工具（Open-Source Web & Desktop Aim Lab），基于 **React 19 + TypeScript + Vite 6 + Three.js + Tailwind CSS v4 + Web Audio API + Tauri v2** 从零编写。

- 支持 **简体中文 / English** 一键切换（覆盖主界面、二级功能弹窗、全部 73 个训练项目与 26 套清单）
- 支持 **PWA 离线安装**（浏览器地址栏或顶栏「安装离线版」）
- 内置 **Tauri v2 轻量桌面端脚手架**（Windows WebView2 开启解锁帧率与原生鼠标原始输入参数，规避浏览器高回报率限制）

## v7.0 重大升级亮点

- **战术座舱界面与 8 套主题**：`无畏红黑 / 赛博霓虹 / 碳纤竞赛 / 光学实验室 / 纯黑深渊 / 粉樱电玩 / 战术雷达 / 经典暖白`，在主题工作室中悬停即可实时预览，并可让靶场配色跟随主题。
- **命令面板（Command Palette）**：`⌘K / Ctrl+K` 直达 73 个训练项目、42 条预瞄路线（含全部架点名称）、训练清单、主题与职业准星，中英文均可搜索。
- **沉浸模式**：`Ctrl+\` 收起左右侧栏，把空间留给靶场与底部快捷坞；`F11` 进入全屏。
- **按需加载**：5 个预瞄地图数据包不在首屏 `modulepreload` 之列，首屏更轻：选中路线时按需加载，启动后再利用浏览器空闲时间逐个预热其余数据包；离线缓存只在新版本的全部入口文件就绪后才整体切换。

## v5.0 – v6.0 重大升级亮点

- **无畏契约全 12 张官方地图 · 42 条攻防与中路灰盒预瞄引擎**：完整覆盖 `亚海悬城 / 源工重镇 / 隐世修所 / 霓虹町 / 森寒冬港 / 微风岛屿 / 裂变峡谷 / 深海明珠 / 莲华古城 / 日落之城 / 幽邃地窟 / 盐海矿镇` 共 **21 条进攻清点 + 21 条防守回防/反架**（其中 8 条为中路攻防）实战灰盒路线（含二楼高台、下沉包点、3D 斜坡与 1.40m 真实护胸露头皮位），支持**教学透视（X-Ray 预瞄鬼影 + 地面切角光圈）**与**实战考核**一键切换、水平/垂直（`H° / V°`）双维预瞄偏角分解及 **Over-Peek（同时暴露 ≥2 个未清架点）** 实时警报。
- **录音棚级 DSP 枪声/打击反馈与 1K–5K ACE 连杀和弦**：全新机械击锤瞬态、非线性 `WaveShaper` 软削波饱和、82ms 立体声靶场早期反射卷积混响（Convolver IR）、7 套无疲劳打击音色（`Valorant / Crisp / Pop / Woodblock / Glass / Bell / Soft` + 独立双频段头盔爆头清脆音）以及 1K–5K+ 逐级升调瓦式 ACE 终结和弦。
- **狙击开镜手感自由切换（长按开镜 / 单击开·关镜 / 二段倍镜循环）**：冥驹（Operator）与飞将（Marshal）在开局快捷条、暂停菜单、灵敏度盲测器与操作设置中均支持一键切换 `长按开镜` 与 `单击开/关镜`（单击右键直接开/关镜，彻底告别被强制卡入 5.0× 二段高倍镜）。
- **心流体验、同种子挑战与 3D 弹着点散点云**：Mulberry32 确定性 `#seed=` URL 同种子竞赛与每日全球挑战（`DAILY-YYYY-MM-DD`）、开局射击中心青色锚点球零延迟起表（Click-to-Start）、`0.65×–1.35×` 动态自适应靶径、准星下方极简急停稳定条与提前开火毫秒提示、暂停面板零打断微调，以及赛后 3D 世界空间 180 点命中/脱靶散点云检视。
- **精确 1D/2D 防挤压重刷算法**：闭式区间求解器彻底消除 `头线定位`、`斜坡定位`、`水平微调` 等多目标项目在局部连续击杀时的“同坑原地连刷”现象，在同种子挑战下保持 100% 确定性复现。

## 核心亮点

- **73 个内置 3D 训练项目**
  - **经典战术定位 / 跟枪 / 狙击 / 急停全覆盖**：四目标、三目标、单球连击、反应单球、双目标定位、六目标（动态）、定点往返、头线定位、移动头线、**360° 全周头线（含方向雷达）**、**五窗口狙击（3D 五窗实体墙）**、**头皮颗秒（3D 半身矮墙）**、**斜坡定位（3D 倾斜坡道）**、**壹决大招攻守（紫色六边形决斗场）**、下坠跟枪、全向跟枪、微调跟枪、疾变/动力跟枪、大拉/对枪/摆射急停、预瞄走廊清点、舒尔特 4×4 数字专注，以及全部急停变体 + **任意项目一键「强制急停」**。
  - **12 个 Aim Lab 经典核心模式**：`Gridshot`、`Microshot`、`Microflex`、`Spidershot`、`Motionshot`、`Reflexshot`、`Decisionshot`（双色认知决策）、`Multishot`（波次膨胀爆裂）、`Switchtrack`（带血条移动小球转火）、`Popcorn`（真实重力抛物线）、`Detection`（纯视觉反应 ms 基准）、`Linetrace`（3D 激光直线引导）。
  - **真实五级目标视角分层校准**：对标 `mslab.gg` 与 `Aim Lab` 各项目真实比例——大球热手级（`Gridshot` `3.82°`、四目标 `3.36°`、定点拉枪 `3.01°`、双色决策 `2.58°`）、中球平滑跟枪级（切球跟枪 / 全向跟枪 / 下坠跟枪 `1.67°–2.02°`）、中小往返级（蜘蛛精瞄 / 定点往返 `1.15°–1.42°`）、标准精瞄级（三目标 / 单球连击 / 六目标 `0.77°–1.02°`）与极限爆头微调级（微调跟枪 / 反应单球微调 `0.57°–0.72°`），开打前快捷条与右侧栏支持 `0.4×–2.2×` 实时调节并**按项目自动记忆**。
- **26 套分段位训练清单**：按 `新手入门` / `进阶突破` / `高手精修` / `AimLab 经典` / `专项训练` / `自建` 分类筛选，附段位徽章与自定义清单编辑器。
- **Voltaic / AimLab 风格六维段位卡**：基于本地历史评估 `Flicking / Tracking / Switching / Speed / Precision / Cognition` 六维段位（Iron → Radiant / Apex），提供六边形雷达图、薄弱项推荐与**纯 Canvas 零依赖高清 PNG 战绩图导出**。
- **2D 交互式鼠标轨迹回放（Replay）**：近 15 局保留 ~25Hz 角坐标与射击事件帧，支持播放/暂停、`0.25×–2×` 变速、时间轴拖动、速度热力色轨迹（直观复盘过冲弧线）与逐枪跳转。
- **6 种特工/战术背闪模式**：火男弯闪 / 铁臂穿墙 / 夜露反弹 / 斯凯飞鹰 / K/O 高抛 / CS2 震撼闪，支持水平俯视偏航角判定（防低头作弊）、掩体遮挡免盲、护眼黑闪、**耍起连闪模式**、简单/中等/专家频率预设、4 套闪光音效包与立体声听声辨位。
- **音效皮肤、换枪把式与自定义音频**：6 套程序化枪声风格包（原皮 / 暗影重低音 / 星际激光 / 水晶通透 / 混沌重击 / CS2）、4 种主武器造型、4 种可 `F` 键检视旋转的近战刀型（爪刀 / 蝴蝶刀 / 短武士刀 / 苦无），以及 5 槽位本地 `.wav/.mp3/.ogg` 自定义音频上传。
- **3 套双盲 PSA 灵敏度调试器**：基础宽幅盲测、狙击五项开镜倍率盲测（全程锁定冥驹开镜）、±14% 微调，附区间收敛图与客观数据对比。
- **精准多游戏换算与扩展**：无畏契约（`0.07°` YAW）、CS2、APEX、三角洲行动、守望先锋 2、自定义 YAW；瓦式准星代码导入导出；可视化场景编辑器 + `#scenario=` URL 短链分享 + JSON/CSV 备份。

## 本地 Web 开发

依赖：**Node.js 22 LTS** 与 **pnpm 12+**。

```bash
pnpm install --frozen-lockfile
pnpm dev
```

打开 `http://127.0.0.1:5173`（推荐 Chrome / Edge 以获得 Pointer Lock `unadjustedMovement` 原始输入支持）。

```bash
pnpm typecheck  # TypeScript 严格检查
pnpm test       # Vitest 单元测试
pnpm build      # 生产构建 (输出至 dist/)
pnpm preview    # 本地预览构建产物
```

## 轻量桌面版（Tauri v2 · 绕开浏览器高回报率限制）

仓库已内置 [`src-tauri/`](./src-tauri) 与跨平台打包工作流 [`.github/workflows/desktop.yml`](./.github/workflows/desktop.yml)（Windows / macOS / Linux）。Windows 下 WebView2 自动启用 `--disable-frame-rate-limit --disable-gpu-vsync --enable-features=RawMouseInput`。

本地打包（需先安装 [Rust stable](https://rustup.rs/) 与系统 WebView 依赖）：

```bash
cargo install tauri-cli --version "^2"
cargo tauri build
```

（三端高清 RGBA 图标 `src-tauri/icons/` 已随仓库内置；若修改了 `public/icon.svg`，可运行 `cargo tauri icon public/icon.svg` 重新生成。）

或直接在 GitHub 仓库 `Actions → Desktop Build (Tauri v2)` 手动触发（或推送 `v*` tag）生成三端安装包。

## 二次开发与开源贡献

- 架构与定制指南：[CUSTOMIZATION.md](./CUSTOMIZATION.md)
- 贡献规范：[CONTRIBUTING.md](./CONTRIBUTING.md)
- 开源协议：[MIT License](./LICENSE)
