# dsh-ProjectX 日期输出夹

[English](#english) · [发布与自建索引](docs/PUBLISHING.zh-CN.md) · [更新记录](CHANGELOG.md)

每个新对话专属一个 `日期 + projectX` 成品文件夹，而对话记录、代码、脚本和中间测试仍留在原工作区。适用于 DeepSeek Harness 0.4.0-rc.1 及兼容的 0.4.x 桌面端（当前仅支持 Windows）。

![dsh-ProjectX 日期输出夹图标](icon.svg)

> 约定：`X` 是当天的顺序号，从 1 开始。例如 2026-12-22 当天第一、第二个对话分别对应 `20261222project1`、`20261222project2`。

## 功能

- **目录由根设置决定。** 安装后先到「插件 → dsh-ProjectX 日期输出夹」填写成品根目录，例如 `E:\AI work`。根目录默认留空，留空时不会建目录，也不会猜测或使用默认路径。
- **懒分配。** 新普通对话的首条消息到来时才创建当天 `YYYYMMDDprojectN` 文件夹；只点击“新会话”不会留下空目录。旧版已经存在的空会话在首条消息到来时也会补分配。
- **独立编号。** 序号按日期和根目录分别计算，取当天已有最大编号加一；删除旧输出目录后不会复用它的编号（记录会被保留）。
- **对话仍在原工作区。** 插件不会切换会话的 `workingDirectory`；会话历史、脚本、依赖、测试和其他中间文件仍归原工作区管理。一个对话只对应一个成品目录。
- **成品复制，不搬家。** 模型通过 `deliver_output` 工具把工作区中的成品文件或目录复制到该对话的成品夹；原文件保留在原工作区，方便继续修改或重新发布。默认不覆盖，可显式传入 `overwrite: true`。支持文件和整个目录，拒绝路径越界、符号链接和子代理调用。
- **可读上下文。** 每个已分配对话的模型上下文会列出自己的成品目录；未配置根目录或创建失败时会提示如何修复。子代理和侧边对话不会单独分房。
- **仅在首次分配时生效。** 之后修改根目录只影响尚未分配的新对话，已有对话的成品目录保持不变。

成品文件夹不在原工作区之下，因此插件通过 DSH 的 Host 权限完成复制，并为当前对话登记该目录为**额外可写根**，供 DSH 文件读写工具直接写纯文本成品。脚本/终端进程（如用 Python 生成 docx、pptx、图片）的沙箱不会自动扩大到成品夹：请让脚本先在工作区生成，再用 `deliver_output` 复制。这样也不需要放宽整机会话的权限。

## 安装

### 通过自建插件索引安装（推荐）

1. 仓库维护者先按 [发布与自建索引](docs/PUBLISHING.zh-CN.md) 推送代码、生成 `index.json` 并推到 GitHub。
2. 在 DSH 打开「插件 → 发现」（如没有该标签，先在实验性插件中启用「自定义插件索引」），在索引源中添加仓库地址 `https://github.com/342652538-bot/projectx-output-folders`。
3. 在发现页找到 **dsh-ProjectX 日期输出夹 / dsh-ProjectX Output Folders**，安装后启用。

### 直接从 Git 安装

DSH 支持组合包的精确 Git spec。建议优先通过上面的自建索引安装，`index.json` 中的条目已经固定到对应提交。若手动安装，可从 `index.json` 的 `source.commit` 复制完整提交哈希，使用下面的格式：

```text
git+https://github.com/342652538-bot/projectx-output-folders.git#<完整的40位提交哈希>
```

### 从源码本地使用

需要 DSH 0.4.0-rc.1 或兼容的 0.4.x、以及可用的包管理器（开发时使用 pnpm / npm 安装开发依赖）。本仓库是 DSH 组合包，不是独立可执行文件。安装到 DSH profile 后，在插件页打开 **dsh-ProjectX 日期输出夹**，填写成品根目录并保存。

> 升级自未正式发布的 `dsh-date-project-output@0.1.0` 时，先停用旧包并安装 `dsh-projectx-output-folders`。包名、Host 插件 id 已更改；持久化域仍为 `date_project_output`，已有会话与目录映射继续有效。

## 使用

1. 在插件页配置成品根目录，例如 `E:\AI work`。
2. 新建普通对话并发送第一条消息。首次分配后，目录中出现类似下文的上下文：

   ```text
   【核心输出目录】本对话的成品文件夹：E:\AI work\20261222project1
   只把最终交付物写入这里；对话记录、脚本、依赖和测试文件留在当前工作区。
   成品文件用 deliver_output 工具交付（可用目录），默认不覆盖已有文件；纯文本成品也可直接用文件工具写入本目录。
   ```

3. 调用 `deliver_output`：

   ```json
   {
     "items": [
       { "source": "out/季度报告.docx" },
       { "source": "out/图表", "target": "图表" }
     ],
     "overwrite": false
   }
   ```

   - `source`：当前工作区内的工作区相对路径或绝对路径；`..` 和指向工作区外的符号链接会被拒绝。
   - `target`：可选，相对成品目录的路径；省略时保留源文件名。不能是绝对路径或包含 `..`。
   - `overwrite`：默认 `false`。目标存在时任一项冲突都会使整批拒绝，不产生部分输出；为 `true` 时覆盖文件或合并目录。
   - 返回复制后的成品路径、条目数、文件数和字节数。整批操作先预检，路径、源或目标冲突会在复制前报错。

4. 在文件管理器中打开根目录即可看到每个对话的成品夹；对话与成品夹的对应关系保存在 DSH profile 的 storage 中，卸载插件不会删除已生成的成品。

## 配置

| Host 字段 | 默认值 | 说明 |
|---|---|---|
| `root` | 空字符串 | 成品根目录。必须是 Windows 绝对路径；保存空字符串会关闭自动建目录。可在插件页的表单中编辑并即时生效。 |

配置文件由 DSH 的配置系统（`configEditor`）维护，**不要手工编辑 profile 的 `cordis.patch.yml`**；在插件页保存即可。当前版本不拦截盘符根（例如 `E:\`）但不建议使用这种危险配置。

## 常见问题

- **为什么点“新会话”没有立即出现文件夹？** 这是有意设计：DSH 会复用空白会话，提前建目录会产生大量无主空文件夹。发送首条消息后才分配。
- **为什么第二轮对话没换新目录？** 一个对话只有一个成品目录，从首次分配起固定。
- **改了根目录，旧对话会搬走吗？** 不会。旧对话记录保留原输出目录；只有新分配使用新根。
- **为什么 `deliver_output` 不见了、上下文也没有目录？** 确认插件已启用、版本是 1.0.3 且 Host 行正在运行；重新打开插件页或刷新一次。未填写根目录时工具仍存在，但分配时会提示先配置。
- **支持 macOS / Linux 吗？** 当前仅实现 Windows，并在非 Windows 上明确报错；不支持的平台上不要安装。
- **会上传文件或调用网络吗？** 插件本身不联网、不调用模型、不收集遥测，只在本机按根目录和当前工作区复制被明确指定的成品。

## 开发

```powershell
# 在开发机安装 peer/dev 依赖（普通 Node 环境）
npm install
npm test
node scripts/verify-release.mjs --skip-tests
```

要求 Node.js 22+。测试全部使用临时目录，不写入真实 `E:\AI work`。

- Host 端：`index.js`（注册 `agent/created`、`system-prompt/assemble`、`deliver_output` 以及按需通知）、`lib/naming.js`（日期与编号）、`lib/publish.js`（预检和复制）。
- Client 端：`client.js`，注册 `plugins.bundle.config` 配置页，只通过 `ctx.configForms.get('projectx-output-folders')` 读写 Host 的托管 Config。
- 依赖：`@deepseek-ai/schemastery` 作为 peer 依赖由 DSH Host 提供，避免两份 schema。开发用 `devDependencies` 解析同一包。
- 数据：`ctx.storageDomain` 域 `date_project_output`，表 `sessions`，记录 `pending` 或 `assigned(folderName,path,createdAt,allocatedAt)`。

```text
.
├── index.js                  Host 插件
├── client.js                 配置页
├── lib/                      命名、预检、复制
├── locale/                   en / zh 展示文案
├── icon.svg
├── cordis.patch.yml
├── docs/PUBLISHING.zh-CN.md  上架、自建索引与 npm 发布步骤
├── scripts/build-index.mjs   按固定提交生成市场索引
├── scripts/verify-release.mjs 发布前校验
├── test/                     Node 内置测试
├── .github/workflows/ci.yml
├── CHANGELOG.md
└── LICENSE                   MIT
```

## 发布与自建索引

本仓库托管在 GitHub：<https://github.com/342652538-bot/projectx-output-folders>。首次推送后，在仓库根目录生成 `index.json`；用户把该 GitHub 仓库地址添加为 DSH 插件索引源即可在「发现」中看到并安装。详见 [docs/PUBLISHING.zh-CN.md](docs/PUBLISHING.zh-CN.md)。GitHub Release、npm 发布和社区索引提交都是可选分发通道；本源不依赖 npm 发布。

## English

dsh-ProjectX Output Folders gives each new conversation its own dated output folder (`YYYYMMDDprojectN`, numbered per day and per configured root) while sessions, scripts, tests and intermediate files stay in the original workspace. Configure the root in the plugin page, send the first message, and let the model copy finished files or folders with the `deliver_output` tool. Files are copied, never moved; existing files are not overwritten unless explicitly requested. The plugin is Windows-only and requires DeepSeek Harness 0.4.0-rc.1 or a compatible 0.4.x release. It makes no network calls or model requests. Licensed under MIT.

## License

[MIT](LICENSE) © ProjectX contributors.
