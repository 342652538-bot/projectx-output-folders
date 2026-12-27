# 更新记录

本项目遵循 [Semantic Versioning](https://semver.org/lang/zh-CN/)。

## 1.0.3 — 2026-12-27

### 变更

- 适配 DeepSeek Harness 0.4.0-rc.1：`engines.dsh` 更新为 `^0.4.0-rc.1`，同步更新安装与兼容性文档。既有成品目录映射和配置继续保留。

## 1.0.2 — 2026-12-23

### 修复

- 给 `icon.svg` 增加明确的 128×128 尺寸，修复 GitHub 和 DSH 插件详情 README 中图标被按整栏宽度放大的问题。

## 1.0.1 — 2026-12-23

### 变更

- 插件展示名统一加上 `dsh-` 前缀：**dsh-ProjectX 日期输出夹 / dsh-ProjectX Output Folders**（npm 包名与功能不变）。

## 1.0.0 — 2026-12-22

首个可分发版本（MIT）。

### 新增

- 插件页配置「成品文件夹的根目录」；默认留空，不再内置个人路径。
- Host 配置字段 `root` 为 volatile 字段，保存后新分配立即生效；已有会话保持原输出目录。
- 中英文插件标题/描述、原创 SVG 图标、使用文档与发布文档。
- `scripts/build-index.mjs`：生成自建插件市场索引 `index.json`，版本固定到 Git 提交。
- `scripts/verify-release.mjs`：发布前校验清单、运行时文件、locale、图标和单元测试。
- GitHub Actions CI。

### 变更

- 包名由 `dsh-date-project-output` 改为 `dsh-projectx-output-folders`；Host 插件 id 由 `date-project-output` 改为 `projectx-output-folders`。
- 展示名由 “Date Project Output Folders” 改为 **ProjectX 日期输出夹 / ProjectX Output Folders**。
- 成品目录严格使用小写 `projectx`：`YYYYMMDDprojectN`。
- 输出编号按**日期 + 配置根目录**分别计算，避免切换根目录后编号冲突。
- 旧 `workspace.json` 的迁移保留在 v1：v1 已使用的 storage 域 `date_project_output` 和表 `sessions` 保持不变，已有对话与成品目录映射继续有效。
- 1.0 正式支持范围仅 Windows；其他平台在首次建目录时给出明确错误。

## 0.1.0 — 内部试用版

- 首条消息时在固定目录 `E:\AI work` 创建 `YYYYMMDDprojectN`。
- 提供 `deliver_output` 成品复制工具与基础持久化。
