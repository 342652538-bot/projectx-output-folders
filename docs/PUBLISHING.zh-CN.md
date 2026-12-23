# 发布与自建索引

本文把上架拆成三步：**代码发到 GitHub** → **生成一份把版本固定到提交的 `index.json`** → **把仓库地址作为 DSH 插件索引源**。发布到 npm 是可选的，不是自建索引的前置条件。

## 0. 先决定仓库地址

本插件的公开仓库是 <https://github.com/342652538-bot/projectx-output-folders>。`package.json` 中的 `repository`、`homepage`、`bugs` 已填写该地址。

建议仓库名与包名保持可对应，例如：

- GitHub 仓库：`342652538-bot/projectx-output-folders`
- npm 包名：`dsh-projectx-output-folders`（已是 `package.json.name`）

仓库创建后，把 `package.json` 中的下列字段补全并重新提交：

```json
{
  "repository": {
    "type": "git",
    "url": "https://github.com/342652538-bot/projectx-output-folders"
  },
  "homepage": "https://github.com/342652538-bot/projectx-output-folders#readme",
  "bugs": {
    "url": "https://github.com/342652538-bot/projectx-output-folders/issues"
  }
}
```

`author` 当前是 `ProjectX contributors`。若用个人或组织名义发布，可一并改成正式署名；`LICENSE` 的版权行也可以同步改为你的署名。MIT 许可证本身无需更换。

## 1. 发布到 GitHub

在本目录初始化并推送仓库（只在你确认目标仓库、提交身份之后执行）：

```powershell
git init
git branch -M main
git add .
git commit -m "chore: release dsh-ProjectX Output Folders 1.0.1"
git remote add origin https://github.com/342652538-bot/projectx-output-folders.git
git push -u origin main
```

仓库建议设为 Public；自建索引默认按公开 GitHub 仓库读取固定提交的代码。推送后 CI（`.github/workflows/ci.yml`）会执行 `npm install`、`npm test` 和发布清单校验。

> 此步骤需要 GitHub 推送凭据。若本机没有 Git 或尚未登录 GitHub，先在 Git 凭据管理器中登录对应账号。

## 2. 生成自建插件索引

安装一个包含 `index.json` 的 GitHub 仓库地址即可作为 DSH 插件索引。DSH 从默认分支根目录读取 `index.json`（也支持原始 JSON 地址）。本仓库的索引条目由一个固定 **40 位提交哈希** 指向代码，版本下载地址不跟随后续默认分支变动。

在代码提交并推送后，读取该代码提交的完整哈希：

```powershell
$sha = git rev-parse HEAD
node scripts/build-index.mjs --repo https://github.com/342652538-bot/projectx-output-folders --commit $sha
node scripts/verify-release.mjs --require-index
git add index.json
git commit -m "release: publish index for 1.0.1"
git push
```

要点：

- `--repo` 是仓库主页 URL（不要带 `/issues`、查询串或凭据），也可以给 `OWNER/REPO`；也支持 `GITHUB_REPOSITORY` 变量。
- `--commit` 必须是你已经推送到 GitHub 的 40 位提交哈希；它应当指向包含本版本 `package.json`、`index.js`、`client.js`、`locale/`、`icon.svg`、`cordis.patch.yml` 的提交。它不必指向添加 `index.json` 的那次提交。
- 第一次正式生成前，`index.json` 不存在时 `verify-release` 只给提醒；使用 `--require-index` 后缺少索引会直接失败，适合用于发版门槛。
- `publishTimestamp` 默认取生成时的 Unix 秒；需要可复现的元数据可传 `--published <unix-seconds>` 或设置 `SOURCE_DATE_EPOCH`。
- 图标以内联 `data:image/svg+xml;base64,...` 写入索引。DSH 插件市场对 Git 索引要求图标是绝对 HTTPS 或 base64 data URL，不允许相对文件；生成器会自动处理。`icon.svg` 需小于市场对 SVG 图标和索引内联图标的限制。
- 索引中的 Git 源为 `https://github.com/342652538-bot/projectx-output-folders.git`，安装 spec 由 DSH 自己固定到该提交。无需把 `index.json` 发到 npm。

生成后，`index.json` 可能长这样（节选，实际以生成结果为准）：

```json
{
  "format": 1,
  "title": { "en": "dsh-ProjectX Output Folders", "zh": "dsh-ProjectX 日期输出夹" },
  "plugins": [
    {
      "name": "dsh-projectx-output-folders",
      "author": "ProjectX contributors",
      "versions": [
        {
          "version": "1.0.1",
          "publishTimestamp": 1797950000,
          "source": {
            "type": "git",
            "url": "https://github.com/342652538-bot/projectx-output-folders.git",
            "commit": "<40-hex>"
          },
          "engines": { "dsh": "^0.3.0-rc.4" }
        }
      ]
    }
  ]
}
```

## 3. 让用户从插件市场发现页安装

1. DSH 打开「插件」。如果侧栏还没有「发现」标签，先在实验性插件里启用「自定义插件索引」。
2. 进入「发现」→「索引源」→ 添加索引源。
3. 粘贴索引仓库地址 `https://github.com/342652538-bot/projectx-output-folders`（DSH 读取默认分支的 `index.json`），保存并选中它。
4. 搜索 **dsh-ProjectX 日期输出夹 / dsh-ProjectX Output Folders**，在详情中选择 1.0.1，确认安装并启用。
5. 在「插件 → 已安装 → dsh-ProjectX 日期输出夹」填写成品根目录并保存，然后新建普通对话发送第一条消息验证。

这是**自建索引**：不依赖 DSH 官方审核或社区索引收录，全球只要添加该索引源的 DSH 用户都能安装。以后若希望进入第三方社区索引，再向对应索引仓库提交 PR/申请；界面与索引格式相同，但收录由对方决定。

## 4. 可选：发到 npm

npm 适合不添加自建索引、想直接按 `dsh-projectx-output-folders@1.0.1` 安装的用户；也能让插件管理器从注册表检查/更新版本。发布前确保已填写 `repository` / `homepage`，然后：

```powershell
npm install
npm test
node scripts/verify-release.mjs --skip-tests
npm pack --dry-run    # 确认只打包运行时文件，没有 node_modules/测试/个人路径
npm publish --access public
```

注意：

- 这是无 scope 包名；如以后改成 `@scope/name`，需同步修改 `scripts/build-index.mjs` 的 `pkg.name` 校验与用户安装说明。
- npm 账号需开启 2FA 时按 npm 提示完成验证；不要把 npm 或 GitHub token 写入仓库。
- 即使发到 npm，自建索引当前仍固定到 Git 提交；npm 发布是额外渠道，不是替代品。

## 5. 更新版本

1. 修改 `package.json.version`（SemVer）并更新 `CHANGELOG.md`。
2. 跑完整校验并提交、推送代码。
3. 使用新的 40 位提交哈希重跑 `node scripts/build-index.mjs --repo ... --commit <新哈希>`，生成器会保留同一仓库来源的旧版本条目并加入新版本，按 SemVer 排序。
4. 再校验、提交并推送 `index.json`；用户刷新「发现」后即可看到新版本。
5. 如也发到 npm：`npm publish`（已发版本不能覆盖，只能新增版本号）。

## 发布前检查清单

- [x] 已填写真实 `repository`、`homepage`、`bugs`（`author` 可改为正式署名）。
- [ ] 已确认 `LICENSE` 的版权署名。
- [ ] `node scripts/verify-release.mjs` 通过（允许“index 尚未生成”的提醒）。
- [ ] GitHub 仓库为 Public，代码提交已 push；Actions 为绿色。
- [ ] `index.json` 已生成，`node scripts/verify-release.mjs --require-index` 通过，且 `commit` 指向已推送的代码提交。
- [ ] 用另一份（或清空插件配置的）DSH 添加仓库地址为索引源，能从「发现」安装。
- [ ] 安装后配置根目录 → 新建对话发送第一条消息 → 出现 `YYYYMMDDproject1` → 第二轮/第二个对话正确递增 → `deliver_output` 可以复制成品。
- [ ] 已确认仓库及文档中没有个人绝对路径、账户文件、token 或 `.env`。
