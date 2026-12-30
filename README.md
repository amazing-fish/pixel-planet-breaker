# 像素碎星（Pixel Planet Breaker）v6.0

[![License: MIT](https://img.shields.io/badge/License-MIT-F7D774.svg)](LICENSE)
[![Author](https://img.shields.io/badge/Author-amazing--fish-6EF2D6.svg)](https://github.com/amazing-fish)
[![GitHub Stars](https://img.shields.io/github/stars/amazing-fish/pixel-planet-breaker?style=social)](https://github.com/amazing-fish/pixel-planet-breaker)

基于第一性原理持续重构的 **HarmonyOS NEXT Stage 模型工程**、**真 3D 体素星球（64×64×64）DDA 光线投射引擎**、**统一 3D 体素模型渲染管线（`VoxelRenderer3D` + `VoxelModels`）**、**商业级前期数值节奏与 3×3 对称科技树** 及 **零代码复制 Web 可玩镜像**。

如果这个项目对你有帮助，欢迎前往 GitHub 点一颗 **[★ Star](https://github.com/amazing-fish/pixel-planet-breaker)** 支持！

## v6.0 本轮升级要点

1. **商业级前期进度与多画像挂机经济仿真**：
   - 新增独立仿真基准脚本 [scripts/economy_benchmark.ts](scripts/economy_benchmark.ts)（`npm run sim:economy`），直接复用核心配置与 `EconomyMath`，覆盖 `Active→Idle`、`Casual 50%→Idle`、`Ultra-Idle（仅点 35s）` 与 `Pure Active Burst（前 5m）` 四类画像，彻底消除前期卡顿与轻度玩家软锁。
   - 校准开局成长曲线：基础炮击 `13 + 3.5/lv`、起始价 `14`；基础回弹 `0.55 + 0.025/lv`（上限 `1.30/s`）；首座「地表采矿母巢」解锁门槛由 `120` 降至 `30`（约 18s 即可进入自动化阶段），集束震荡弹 `280`；5 颗星球保持 `~2.2×` 商业软墙比值。
2. **克制干净的初始矿产分布 + `矿脉勘探`（3×3 对称科技树）**：
   - 重构 `PlanetPixelBody.generate()`：先计算生态表层（陆地 / 海洋 / 极冠），仅在大陆表层生成少量连贯晶簇露头（Lv.0 地表占比 `< 3.5%`），海洋与冰帽保持纯净无杂点；中深层矿脉密度随 `mineralDensityLevel` 平滑提升。
   - 新增 T2 采矿升级「矿脉勘探（`veinProspecting`）」，完成 **3×3 对称科技树**（火力与弹道 / 暴击与超载 / 采矿与精炼 各 T1→T2→T3）：升级时立即在星体内部探明新矿簇（`prospectSubsurfaceVein`）并提升矿脉品位（`+14%/lv`，上限 15 级），Lv.5 解锁 T3「矿物提纯」。存档升级至 `SAVE_VERSION = 5`，兼容迁移 v1–v4。
3. **高级视觉质感与双视口美学验收**：
   - `PlanetLightingCache.ts`：宝石刻面微光着色（保留晶体饱和度，消除过曝噪点）、非熔岩海洋阳光高光、昼夜双色大气菲涅尔边缘光。
   - `PixelCanvasRenderer.ts`：深空曜石蓝黑双瓣星云、双层闪烁星野（含稀有十字星芒）、极细战术轨道罗盘环与四向刻度、紧致大气日冕、底部炮台半透明停靠弧线底座。
   - `web/style.css`：全量等宽数字对齐（`tabular-nums`）、卡片顶部微高光倒角（specular bevel）、黑金玻璃质感星币金库、三支柱细线标题分割、立体渐变行动按钮与清晰可读禁用态。
4. **开源与 HarmonyOS 工程完整性**：
   - 补齐 1024×1024 高清像素风应用图标（`AppScope/resources/base/media/app_icon.png`、`entry/src/main/resources/base/media/app_icon.png`、`entry/src/main/resources/base/media/startIcon.png`）以及 AGC 商店图标（`assets/store/app_icon_1024x1024.png` 与 `assets/store/app_icon_216x216.png`），由零依赖脚本 [scripts/generate_icons.mjs](scripts/generate_icons.mjs) 生成。
   - Web 与 ArkUI 双端内置署名与 GitHub `★ Star` 入口，采用 MIT 协议开源。

## 目录结构

```text
PixelPlanetBreaker/
├── AppScope/                         # HarmonyOS Stage 应用配置与图标
├── assets/store/                     # AGC 应用市场图标（1024×1024 & 216×216 PNG）
├── entry/src/main/ets/core/          # 严格 ArkTS 纯逻辑层（零 ArkUI / DOM 依赖）
├── entry/src/main/ets/render/        # 平台无关 3D 体素渲染与光影管线
├── entry/src/main/ets/platform/      # 鸿蒙平台适配层
├── entry/src/main/ets/ui/            # ArkUI 声明式 HUD 组件
├── web/                              # 零代码复制 Web 可玩镜像
├── scripts/economy_benchmark.ts      # 12 小时商业经济多画像仿真基准脚本
├── scripts/generate_icons.mjs        # 零依赖 1024×1024 & 216×216 像素风图标生成器
└── tests/                            # Vitest 单元/仿真/ArkTS 合规测试
```

## 常用命令（Web 与测试）

```bash
npm install
node scripts/generate_icons.mjs  # 重新生成 1024×1024 与 216×216 应用图标
npm run sim:economy              # 输出 4 画像商业节奏仿真表
npm run sim:perf                 # 输出重负载渲染与光追性能基准
npm run typecheck                # tsc 严格检查
npm test                         # Vitest 全量测试
npm run build                    # Web 多文件构建
npm run build:singlefile         # 单文件构建（dist-single/index.html）
npm run preview
```

## HarmonyOS NEXT HAP 构建说明

本仓库已配齐 Stage 模型配置文件与 1024×1024 应用图标。由于 `.hap` 编译依赖 DevEco Studio / HarmonyOS SDK 与签名证书（`.p12` / `.cer` / `.p7b`），请在本地安装 DevEco Studio（HarmonyOS NEXT）后执行：

1. 用 DevEco Studio 打开仓库根目录，在 **Project Structure → Signing Configs** 配置自动签名或正式签名证书。
2. 直接点击 **Build → Build Hap(s)/APP(s) → Build Hap(s)**，或使用命令行：

```bash
ohpm install
hvigorw assembleHap --mode module -p product=default -p buildMode=debug --no-daemon
```

产物位于 `entry/build/default/outputs/default/entry-default-signed.hap`（或 `unsigned.hap`）。

## 开源协议与署名

本项目基于 **[MIT License](LICENSE)** 开源，Copyright (c) 2026 **Ziao Huang (`amazing-fish`)**。

