# B站跳广告视频总结

Chrome / Edge MV3 扩展：读取 B 站视频字幕，用大模型识别其中的口播广告片段，自动跳过并在进度条上标出区间；同时可生成带时间戳的视频总结。

当前版本：1.1.0

## 功能

- 字幕获取：优先中文人工字幕（`zh-CN` / `zh-Hans` / `zh`），其次 AI 中文字幕（`ai-zh`），最后任意轨道
- 广告识别：字幕按 12000 字符分块送模型逐块判定，合并相邻片段、丢弃少于 3 秒的碎片，识别结果按视频 + 模型缓存
- 自动跳过：播放到广告区间时把 `video.currentTime` 移到片段结束点；检测 `seeking`，用户手动拖回广告段时本次不再抢跳
- 进度条标记：在播放器细进度条上叠加橙色区间，悬停显示时间与广告描述
- 视频总结：短视频单次流式生成；长视频按 8000 字符分块做章节笔记再汇总，输出 `mm:ss` 章节列表
- 悬浮面板：视频页右下角常驻入口，可收起、可跳转到任意广告片段
- 单页应用适配：站内切视频（含多 P、稍后再看列表内切换）时自动重置视频信息、字幕、识别结果与总结
- 结果缓存：缓存 key 含提示词版本、视频 ID、分 P 的 `cid` 与模型名，保留 7 天，无广告也缓存空结果，避免重复调用模型

## 支持页面

| 站点 | 适用页面 |
| --- | --- |
| B 站视频页 | `*://www.bilibili.com/video/*`（含 `BV` / `av` 与多 P） |
| B 站稍后再看 | `*://www.bilibili.com/list/watchlater/*`（视频 ID 取 `?bvid=` / `?oid=`） |

未登录 B 站时无法获取 AI 字幕，面板会提示「请登录后刷新页面」；视频本身没有字幕时同样无法识别广告。

## 安装

1. 打开 `edge://extensions`（或 `chrome://extensions`），开启「开发人员模式」。
2. 点击「加载解压缩的扩展」，选择本目录 `skip-ads`。
3. 打开任意 B 站视频页，右下角出现「B站助手」按钮即安装成功（点击工具栏图标可切换面板显隐）。

### 发布打包

执行 `npm run build` 后，发布压缩包（Edge 商店上传 `.zip`）必须包含以下内容，缺一不可：

- `manifest.json`
- `dist/`
- `icons/`
- `_locales/`

只打包 `manifest.json` + `dist/` 会因缺少 `_locales/` 或图标导致扩展加载失败。`manifest.json` 必须位于压缩包根目录，不能再套一层文件夹。

## 使用

- 进入视频页：「B站助手」悬浮按钮默认在页面右上角，点开面板后直接套用已识别的广告区间。
- 按钮位置：按住「B站助手」按钮拖动（位移超过 4px 才算拖动，轻点仍是展开/收起），松手后位置写回本机，下次打开沿用；面板从按钮左侧与下方展开，展开后会自动夹回可视区。
- 面板顶部「重新分析」：忽略缓存重新调用模型；「生成总结」：无缓存时流式生成，生成中按钮变为「停止」。
- 面板右上角的开关（齿轮图标左侧）是广告总开关：关闭后不再自动识别广告、也不再自动跳过，有缓存时只保留进度条标记；手动点「重新分析」仍会请求模型。打开时同时恢复「自动分析」与「自动跳过」两项设置。
- 广告列表每行显示起止时间与模型给的理由，「跳转」按钮直接定位到该片段。
- 齿轮图标打开设置页；扩展重新加载后旧页面会提示「扩展已更新，请刷新页面后重试」。

### 设置项

| 设置 | 说明 |
| --- | --- |
| API Key | 必填，格式形如 `sk-xxxxxxxx`，仅保存在本机 `chrome.storage.local` |
| Base URL | 默认 `https://api.deepseek.com/v1`，仅允许 https；首次保存自定义地址时会申请该域名的访问权限，该地址会接收你的 API Key |
| 广告识别模型 | 默认 `deepseek-flash`，识别调用量大，建议用更便宜的模型 |
| 视频总结模型 | 默认 `deepseek-v4-pro`，总结更看重质量 |
| 广告片段自动跳过 | 默认开启 |
| 进入视频页自动分析 | 默认开启；关闭后只能手动点「重新分析」 |
| 按时长限制自动识别 | 默认开启，范围默认 5–30 分钟；只限制自动识别，手动分析不受限，已有缓存仍会自动跳过 |
| 自动识别时长范围 | 双滑块，拖到最左 / 最右表示不限最短 / 最长 |

## 目录结构

```
skip-ads/
├── manifest.json          # MV3 清单，指向 dist/
├── package.json           # build / test 脚本，无运行时依赖
├── scripts/
│   └── build.mjs          # npx esbuild 打包脚本
├── src/
│   ├── shared/            # protocol / settings / cache / format
│   ├── page-hook/         # 主世界脚本：直连播放器接口取字幕轨道，劫持 fetch/XHR 兜底
│   ├── content/
│   │   ├── index.js       # 内容脚本入口：字幕、识别、跳过、总结与面板状态
│   │   ├── bridge.js      # 与主世界 postMessage 通信
│   │   ├── subtitles.js   # 字幕轨道选择与下载
│   │   ├── skip.js        # 自动跳过与用户拖动冲突处理
│   │   ├── markers.js     # 进度条广告区间标记
│   │   ├── panel.js       # 页面内悬浮面板
│   │   ├── styles.js      # 面板样式
│   │   ├── ai-client.js   # 长连接发起 AI 请求
│   │   └── runtime.js     # 扩展上下文失效检测
│   ├── background/        # index / chat / analyze / summarize / prompts / subtitles / ai
│   └── options/           # 设置页 index.html + index.js
├── icons/                 # icon16 / 32 / 48 / 128，以及商店用 icon300
├── test/                  # node:test 单元测试
└── dist/                  # 构建产物，扩展实际加载
```

## 开发

### 构建

```powershell
npm run build
```

通过 `npx esbuild@0.28.2` 打包，不安装本地依赖。首次在无缓存环境执行时会联网下载一次，之后可离线。产物输出到 `dist/`，改完代码重新构建后在扩展管理页点「重新加载」。

构建失败时不会清空 `dist/`，上一份可用产物仍保留。

### 测试

```powershell
npm test
```

使用 Node 自带 `node:test`，共 10 个用例，覆盖：

- 时间格式互转 `formatClock` / `parseClock`
- 字幕文本化 `formatSubtitleLines` 与分块 `splitSubtitleText`
- 模型输出宽松解析 `parseJsonLoose`
- 广告片段清洗 `mergeSegments`（排序、裁剪、合并、丢弃过短片段）
- 总结 Markdown 解析 `parseSummaryMarkdown`
- 时长过滤 `checkDuration`（边界、关闭开关、区间为 0 视为不限）
- 缓存读写与 7 天过期清理 `readCache` / `writeCache` / `cleanupExpiredCache`

测试只覆盖纯逻辑，不依赖真实浏览器，也不会自动运行。

## 技术说明

- Manifest V3：`content_scripts` 在 `document_idle` 注入；`page-hook` 以 `world: "MAIN"` 在 `document_start` 运行。
- 字幕轨道由 `page-hook` 用页面 Origin + 登录 Cookie 直接请求 `x/player/wbi/v2` 获得，无需 wbi 签名；同时劫持页面的 `fetch` / `XHR` 作为接口变更后的兜底。
- 字幕 JSON 由 background 下载（拥有 host 权限，绕过页面 CORS），超时 15 秒。
- AI 请求由内容脚本通过长连接交给 background 发出，页面断开时同步中止；广告判定非流式、`temperature 0`、超时 60 秒，429/5xx 退避重试一次，端点不认 `thinking` 字段时去掉后重试。
- 视频总结流式输出，超时 240 秒；长字幕走 map-reduce，分块笔记超时 90 秒。
- 所有模型调用都显式发送 `thinking: { type: "disabled" }`，避免思考模式拖慢识别。
- 缓存与设置都放在 `chrome.storage.local`，浏览器启动与扩展安装时批量清理过期缓存。

## 常见问题

- 面板提示「未登录 B 站，无法获取 AI 字幕」：AI 字幕接口需要登录态，登录后刷新页面。
- 提示「该视频没有可用字幕」：字幕是唯一硬依赖，无字幕视频无法识别广告。
- 提示「扩展已更新，请刷新页面后重试」：扩展重新加载后原页面的内容脚本已失效，刷新即可。
- 广告没被跳过：先在面板确认「广告片段自动跳过」是否开启，再看识别结果是否命中；手动拖回广告段后该段本次不会自动跳。
- AI 请求失败：先在设置页确认 Key 与 Base URL；自定义网关需允许浏览器跨域请求，且必须支持 OpenAI 兼容的 `chat/completions`。
- 进度条没有橙色标记：B 站播放器改版可能改了进度条类名，需要调整 `src/content/markers.js` 里的选择器后重新构建。
- 识别结果不准：可换更强的模型，或清空对应缓存后重新分析；提示词改动时同步递增 `src/shared/protocol.js` 里的 `PROMPT_VERSION`，旧缓存会自动失效。

## 许可证

本项目采用 [PolyForm Noncommercial 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0)，**仅允许非商业用途**：

- 允许：个人学习、研究、试验、业余项目，以及慈善机构、教育机构、公共研究机构、政府机构等非商业组织使用、修改和分发
- 禁止：任何商业用途（包括但不限于商业产品销售、商业服务 / SaaS 提供、企业内部商业运营）
- 分发或修改后分发时，需附带本许可证与 `Required Notice` 声明

商业授权请联系仓库维护者。完整条款见 [LICENSE](LICENSE)。
