# EchoInk 竞品调研【Obsidian 生态层】

> 查询日期：2027-01-02。范围：Smart Connections（重点）、Obsidian Copilot，增补 Unabyss、Enigma MCP、obsidian-mcp 长尾、Local REST API with MCP。方法：官网/官方文档/GitHub/社区统计公开核查；价格、star、下载量注明日期与口径。真实用户评价只用公开论坛/Reddit 转述/GitHub issue/discussion/独立评测，找不到的明说，不用营销文案冒充。EchoInk 现状以任务给定的源码结论为准（MCP 9 工具、propose+Dream、standing 全局声明、文件真源无向量、七类记忆+来源+supersede/tombstone/半衰期、MCP 整体 PRO、仅 127.0.0.1 且 Obsidian 须开着、单 token、纯词法、58 stars）。

## 0. 本层结论先行

Obsidian 生态层已不是“vault 内聊天/相关笔记”这么简单。2026 年下半年三条线同时向 EchoInk 的愿景靠拢：

1. **Smart Connections Connect Pro** 把运行中的桌面 vault 经 Remote/Local MCP 给 ChatGPT/Claude/Codex，专用 proposal 工具先进 **Smart Inbox**，人看 diff/证据、改措辞、Approve/Reject 后才落盘。这与 EchoInk `propose_memory`+Dream 是同一治理母题，但对象不同：它审的是**笔记编辑**，EchoInk 裁的是**记忆事实**。
2. **Obsidian Copilot v4** 把 OpenCode/Claude Code/Codex 宿主进 vault，Miyo 本地语义索引拆成免费桌面 app，2026-11/12 又推 **Teammates**：每个队友的指令与长期记忆以普通文件存 vault。浅层报告说它“无长期记忆/画像层”已过时——它正在补，但补的是 **per-teammate 记忆**，不是用户全局声明。
3. **长尾与桥接层**把“vault 给 Agent 用”商品化/免费化：Local REST API 自带 MCP（约 71 万下载，2026-09 口径）、Unabyss 云端个人上下文+Obsidian 双向同步插件、Enigma/obsidian-mcp 等极客自托管记忆服务器。纯接入层价值会被压到零，EchoInk 必须站在语义治理层。

分发差距是量级差：Smart Connections 约 **131 万下载**（2027-01-01 社区统计转述）、Copilot 约 **280–500 万下载**（口径不一，见下）、Local REST API 约 **71 万**；EchoInk 58 stars。差距主因不是功能深度，而是：免费核心零配置先占心智、社区目录自然流量、单点叙事（相关笔记 / vault 里跑 Agent）、多年积累与英文内容生态。EchoInk 功能面宽、接入又在 PRO 墙后，陌生用户没有低摩擦试用时刻。

---

## 1. Smart Connections（重点）

### 1.1 定位、目标用户、商业模式/价格

**一句话定位**：本地 embedding 驱动的“相关笔记发现”插件，Pro 套件扩张为上下文组装（Context/Capsules）+ 外部 Agent 经 MCP 读 vault 并提议编辑、Inbox 审批（Connect Pro）。

**目标用户**：已有较大 vault、写作/研究时想让旧笔记自动浮现的 Obsidian 重度用户；Pro 面向愿意为专业工作流付费、且用 ChatGPT/Claude/Codex 处理项目笔记的人。作者 Brian Petro / Jobsi, Inc.。

**规模**：GitHub 约 **5,443 stars**（2027-01-01 同步，OSS AI Hub 转述）；Obsidian 社区下载 **1,312,965**（数据截至 2027-01-01，插件统计站转述官方目录），另一统计站 1,311,393 / 第 22 名，量级一致。2026-09 口径为 1,189,513，说明仍在增长。来源：https://perezamadorluisenrique-gif.github.io/plugin-inspector/p/ ；https://www.obsidianstats.com/most-downloaded ；https://ossaihub.com/tool/brianpetro-obsidian-smart-connections/

**价格（官网核实，2027-01-02 查询）**：Core $0 forever（Connections 视图、页脚相关、Lookup、本地 embedding、无 API key/账号）；Smart Plugins **Pro All-access $30/月或 $299/年**，14 天免费试用但需绑支付方式，含 Connections Pro、Context Pro、Connect Pro、Smart Graph、Chat Pro 等全部 Pro 插件，新 Pro 自动包含；暂无单插件购买（官网称 single/3-plugin bundle 在 roadmap、waitlist）。官网 Pro 页：https://smartconnections.app/pro/ （查询时重定向，搜索索引与多家 2026-09 至 12 月独立核查一致）。注意：个别二手源称单插件 $10/月，与官网“尚不可买”冲突，以官网为准。

**许可**：v4 起（2025-12-09 merge）从 GPL 转 **source-available Smart Plugins License**，非 OSI 开源：可使用/修改/再分发，但不得作为通用竞品 Obsidian 产品的实质组件。官网许可页（2026-02-23 更新）：https://smartconnections.app/legal/license/

### 1.2 核心使用场景（真实）

1. **写作时发现遗忘的关联**：打开笔记，侧栏/页脚按语义（非关键词、非已有链接）列相关笔记与段落；Lookup 用自然语言按意思搜 vault。独立评测称其价值随 vault 规模增长，<100 篇笔记收益有限。来源：https://techvernia.com/pages/reviews/data/obsidian-smart-connections.html ；https://recatools.com/ai-directory/obsidian-smart-connections/ （2026-12-26 核查）
2. **组装可复用上下文包**：Smart Context 选笔记/章节存为 **Context Capsule**（命名复用、按当前内容解析），Pro 加动态文件夹规则、标签、外部文件/仓库、PDF/图片导出；发送前审阅来源与 token 估算。Connect 时可让 ChatGPT/Claude 按名读 Capsule。来源：https://smartconnections.app/docs/context/ ；https://smartconnections.app/smart-context/faq/
3. **外部 Agent 提议、人在 Inbox 裁决（Connect Pro v2.0）**：官网 2026-12-09 快照的作者自用案例——Codex 经 Local MCP 发现 Alder 项目计划“live link”与会议决定“private PDF、书面批准后发布”冲突，提议修正进 Smart Inbox；作者补一句“one list of changes, grouped by page”后 Approve/Apply；新对话只读已保存计划即产出正确邀请。作者自报累计审阅 7,339 条 AI 提议、批准 6,213（84.7%）、拒绝 1,126（2026-12-09，官网自报、无第三方审计）。来源：https://smartconnections.app/connect-pro/ ；https://smartconnections.app/smart-connect/releases/2-0/ ；https://smartconnections.app/connect-pro/getting-started/

Connect Pro 细节（官网文档，2027-01-02 查询）：需 Obsidian Desktop ≥1.12.2、vault 开着、电脑不休眠、Pro 有效；ChatGPT 插件/Claude 走 **Remote MCP**，同机兼容 app 走 **Local MCP**。工具分三类：Read（检索/读）、Propose（专用提议进 Inbox）、Change directly（启用的其他写工具/Obsidian CLI 可直写；可开 “Review Obsidian CLI writes” 把 Connect 介导的写命令排队审阅）。提议类型含：纠正一处原文（附证据）、移动摘录（可改写）、移动整块/章节、批量标签/属性（至多 50 篇）、Context Capsule 变更等。审阅界面有 Changes/Before/After、可编辑提议、改目的地、重排块、Priority/Group/Label、Apply/Reject/Skip、History；源文件在审阅期间变了需刷新预览；**Inbox 无 Undo**，靠备份/版本历史。来源：https://smartconnections.app/docs/connect-pro/ ；https://smartconnections.app/connect-pro/faq/

### 1.3 真实用户评价（正负面）

> 说明：Reddit 原帖在本次检索中多被二手研究引用，未能逐帖打开核对全文；下引 Reddit 仅用二手转述并标注。GitHub discussion 与独立评测可直接核。

**正面**
- “does one job well: surfaces related notes… no API key or account”（转述：本地模型、零配置是核心卖点）— RecaTools 独立评测，2026-12-26 核查：https://recatools.com/ai-directory/obsidian-smart-connections/
- “free core is enough for most vaults”（免费核心对多数 vault 已够）— TechVernia 2026 评测：https://techvernia.com/pages/reviews/data/obsidian-smart-connections.html
- 官网 Connect Pro 案例显示高批准率与“判断带到下一对话”的真实工作流，但属作者自报，**不算第三方用户评价**，仅作场景证据（见 1.2）。

**负面**
- 许可变更争议：GitHub Discussion #1294 标题即质疑“未告知用户转专有许可”；作者回应称主要影响 fork/再分发、承认应更明确告知、承诺以后写入 release notes；并直言降价一半不会让付费用户翻倍。— https://github.com/brianpetro/obsidian-smart-connections/discussions/1294 （2026 年，v4 后）
- Reddit r/ObsidianMD 有帖称其“quietly switches to a proprietary license”、非竞条款阻止 fork 去付费墙（二手研究转述，2026-04-28 研究引用）：https://www.reddit.com/r/ObsidianMD/comments/1qpo8yj/smart_connections_plugin_quietly_switches_to_a/ ；转述源：https://github.com/nestharus/agent-harness/blob/HEAD/market-data/research-km-with-ai.md
- 价格摩擦：“$299/year… is a lot to attach to a free note app”（给免费笔记 app 挂 299 美元/年很贵）、试用需绑卡 — ToolSpotter 评测（2026-10 前后）：https://toolspotter.co/tool/obsidian-ai
- 语义噪声与维护：相似度会浮现噪声、不能替代刻意链接；单人维护、更新偶有 breakage、issue tracker 近 500 open issues（RecaTools 2026-12-26 称“nearly 500 open issues”）。来源同上 RecaTools / ToolSpotter。
- 大 vault 初始 embedding 资源重（FAQ 警告，二手转述）；个别用户称只能用本地模型、插件从列表消失等设置/可靠性抱怨（Reddit 转述，2024 年帖）：https://www.reddit.com/r/ObsidianMD/comments/1ftx9sv ；https://www.reddit.com/r/ObsidianMD/comments/1fcyevp

**未找到**：Connect Pro Inbox 的独立第三方长期使用评价（Reddit/HN/X 可核原文）在本次检索中未找到可靠样本；现有材料以官网案例+文档为主，不能据此断言用户满意度。HN 相关讨论亦未找到可核帖。

### 1.4 优劣势（基于证据）

**优势**：① 免费核心真零配置（本地 embedding、无 key），分发飞轮已转起来（131 万下载）；② 语义检索是成熟主业，相关笔记+Lookup+Inline+Bases+Graph 形成发现矩阵；③ Connect Pro 的 Inbox 是目前 Obsidian 生态里最完整的“Agent 提议—人审 diff/证据—落盘”产品化实现，且有 Remote MCP 通道（ChatGPT/Claude 云端可达，突破纯 127.0.0.1）；④ Context Capsules 把“给 AI 的上下文”做成可命名、可审阅、可复用对象；⑤ 本地优先叙事清晰，Pro 本身不上传笔记（云 embedding/模型需用户自配，官网明示 Local MCP 是本地传输、非本地模型保证）。

**劣势**：① Pro 定价高且全有全无（$30/月、无单插件），试用绑卡，社区对许可+价格双重不满；② source-available 非开源，fork/竞品条款引发信任损耗；③ Connect 仍要求桌面 vault 常开、电脑不休眠，非守护进程；④ 直写工具可绕过 Inbox（治理是可选项而非强制），Inbox 无 Undo；⑤ 没有记忆语义层：无事实类型、来源标记、supersede、衰减/遗忘、画像/standing 声明——它治理的是文件编辑，不是个人上下文的真伪与时效；⑥ 单人/小团队维护，issue 积压。

### 1.5 截图

![Smart Inbox 批量属性提议的分组审阅（12 篇将变、2 篇已匹配）](https://smartconnections.app/assets/connect-pro-inbox-bulk-properties-grouped-review-crop-516x408-dark-v2.1.3.png)
*来源页：https://smartconnections.app/connect-pro/（2027-01-02 查询，Images 脚注直链）*

![Connect Pro：Claude 经 Remote MCP 读项目笔记后，提议在 Smart Inbox 中审阅](https://smartconnections.app/assets/connect-pro-inbox-claude-remote-mitigation-review-directory-crop-1440x552-dark-v2.1.1.png)
*来源页：同上*

### 1.6 与 EchoInk 差异（重点细拆）

**它有、EchoInk 没有**
- **本地 embedding 语义检索**（相关笔记/Lookup/Inline/语义邻域/Graph 聚类）：EchoInk 纯词法 bigram+LLM 判断，大 vault 召回与判断成本是天花板。
- **Remote MCP**：ChatGPT/Claude 云端经远程通道读运行中 vault；EchoInk 仅 127.0.0.1，网页/移动/云端 Agent 进不来。
- **笔记级提议审阅 UX**：diff/Before/After/证据对照、可编辑提议、批量属性、分组/优先级/历史——EchoInk 的收件箱审的是记忆提议，无面向普通笔记编辑的同等审阅面。
- **Context Capsules**：命名上下文包+动态规则+发送前审阅；EchoInk 有 get_context 自动组装，但无用户策展的命名包对象。
- **分发**：131 万下载 vs 58 stars；免费核心零配置是主因。

**EchoInk 有、它没有**
- **记忆语义与治理**：七类记忆、basis/content_origin 来源、recall_when 触发、supersede 链、tombstone、半衰期衰减、Dream 裁决（相同 link/冲突 needs_review/新增才 create、防编造摘录）。Smart Connections 无事实层，笔记改对了不等于记忆更新了。
- **全局声明更新**：standing 版本化常驻块写入各 Agent 全局说明、standingVersion 过期检测、dashboard bindings 推送。Connect Pro 明确说“不自动同步对话记忆”，靠下次读已保存笔记——声明层空白。
- **陌生 Agent 接入协议**：自识别、写 MCP 配置、装 Skill、首次 standing 经同意落盘。Connect 依赖用户在 ChatGPT/Claude 里选连接，无跨 Agent 声明编译。
- **写回强制隔离**：EchoInk 唯一写工具 propose、不能直写；Connect 可启用直写工具绕过 Inbox，治理强度取决于用户配置。

**都有、做法不同**
- **Inbox 审批 vs propose+Dream**：同为“Agent 不直接生效、人/系统裁决”。差异在四点：① 对象：文件编辑 vs 记忆事实；② 裁决者：每条必经人手（可改措辞）vs Dream 自动裁决+冲突才进人工（规模化更好，但人感知弱）；③ 证据形态：原文 quote 对照 diff vs 来源标记+原文摘录防编造；④ 落盘后：笔记即真相、下次读到 vs 入库成记忆、进 standing/get_context 供所有 Agent。EchoInk 的飞轮更完整，Smart 的审阅体验更可见、更易被用户理解为价值。
- **存储所有权**：两者都文件/vault 真源、本地优先。Smart 的索引/embedding 在本地（Pro 性能索引），记忆即笔记本身；EchoInk 记忆是 `.echoink/` 结构化 Markdown（隐藏目录，用户日常不可见——所有权强但可感知性弱）。
- **Agent 接入**：都要求 Obsidian 开着。Smart 多 Remote 通道与工具级开关（Read/Propose/Direct 分级）；EchoInk 三组授权开关但单 token、无 per-agent 身份。两者 per-agent 身份都弱，Smart 靠连接/工具开关，EchoInk 靠自报 agentName。
- **隐私**：都本地优先。Smart 官网诚实标注“Local MCP ≠ 内容不出机，模型商仍可能收到”；EchoInk get_context 判断依赖 PRO 云 DecisionClient，是隐私叙事的单点。
- **价格墙**：都把 Agent 接入放付费墙（Smart Connect Pro 在 $30/月套件内，EchoInk MCP 整体 PRO）。区别是 Smart 免费核心已给足日常价值、Pro 卖增量；EchoInk 免费层不含接入飞轮，陌生 Agent 试用即撞墙。
- **向记忆层延伸的迹象**【判断，基于官网文案】：Connect 页话术已从“找相关笔记”转向“Your judgment carries forward / saved decisions guide later proposals / progress that stays in your notes”，Capsules+Inbox History+已保存决定被定位为跨对话延续的载体。这是在用**笔记+提议历史**逼近记忆层，但尚未出现画像/事实/遗忘语义。若它下一步给 Capsule/Inbox 加“决定/偏好”类型化与自动注入，将正面撞 EchoInk 的 standing 层——这是本层最需盯的对手动作。

---

## 2. Obsidian Copilot（Copilot for Obsidian）

### 2.1 定位、目标用户、商业模式/价格

**一句话定位**：vault 内的知识工作 Agent 宿主——把 OpenCode/Claude Code/Codex 跑进 Obsidian 侧栏，配 Miyo 本地语义索引、Projects/Skills/Commands、Teammates（带各自记忆文件）。

**目标用户**：想在 Obsidian 内直接让 Agent 搜、写、整理 vault 的研究者/写作者/工程师；已有 Claude/ChatGPT 订阅或 API key、或想用本地模型的人。作者 Logan Yang，商业主体 Brevilabs LLC；与 GitHub Copilot 无关。

**规模**：GitHub **8,179 stars**（2026-12-31 口径，AgentGid 每日读取）；下载口径混乱需分开看：Obsidian 社区统计约 **280 万**（2026-10-23 核查，Unabyss/9to5stuff 转述）、XDA 2026-10-29 称“almost 3 million”、Enjoy 2026-12-31 称插件目录约 **500 万**、GitHub release 文件下载 434 万（2026-12-31）。差异源于社区统计 vs release 下载 vs 转述误差；可确认的是它为 Obsidian AI 插件下载第一梯队、量级数百万。来源：https://agentgid.com/agents/obsidian-copilot/ ；https://unabyss.com/blog/best-ai-plugins-for-obsidian ；https://www.xda-developers.com/connected-obsidian-to-local-llm-closest-ive-come-to-second-brain-that-answers-back ；https://enjoy.dev/blog/claude-code-obsidian/

**价格（官网核实，2027-01-02 查询）**：插件 AGPL-3.0 免费，BYOK/本地模型/已有 Claude Code 或 ChatGPT 订阅均可免费跑 Agent Chat、Projects、Quick Ask、Commands、Skills，无需注册/许可 key。付费卖托管层：**Plus $14.99/月**（年付 $139.99/年，官网节日价 $111.99/年即 $9.33/月，查询时有效），含托管模型（5 小时+周限额）、Teammates、Connectors、AI boost 搜索、premium web search、YouTube/X capture、OpenArtifacts；**Supporter $349.99 一次性**（节日价 $279.99），含 2 年 Plus+终身 self-host+Miyo Lifetime 等，14 天退款。旧 Lite $7.99/月在 2026-09 价格页出现、当前官网主推 Free/Plus/Supporter，Lite 是否仍售以官网实时页为准。Miyo Relay（手机 ChatGPT/Claude 读写 vault）另收 $4.99/月或 $149.99 终身（v4 发布文）。官网：https://www.obsidiancopilot.com/en ；定价页经搜索索引核：https://www.obsidiancopilot.com/en/pricing ；计划文档：https://docs.obsidiancopilot.com/copilot-plus-and-self-host/

**收入信号**：第三方称约 $17.9K MRR、累计 $914K（aiolum，2026-11 前后，未经审计，仅作量级参考）：https://aiolum.com/story/copilot-for-obsidian/

### 2.2 核心使用场景（真实）

1. **vault 内 Agent 多步干活**：Agent Chat 选 OpenCode（插件托管下载）/Claude Code（复用已有登录）/Codex（ACP adapter），设权限档，Agent 检视笔记、用工具、建 Markdown/wikilink/Canvas、跨轮续作；桌面专属，移动端只有 Quick Chat/Quick Ask。来源：https://softdev23.com/obsidian-copilot/ ；https://www.obsidiancopilot.com/en/newsletter/2026-08-copilot-v4-personal-agi-in-obsidian
2. **半记半忘地找笔记**：Miyo 免费桌面 app 本地索引（embedding+PDF/EPUB 本地解析），Agent/Quick Chat/Copilot search 按意思找，如“wall shades to test”找到 Paint colors；相关笔记自动浮在写作旁。Plus 的 AI boost 会把查询+至多 25 个匹配文件细节发 Brevilabs 打分（文档明示，可关）。来源：https://docs.obsidiancopilot.com/vault-search-and-indexing ；https://docs.obsidiancopilot.com/copilot-search/
3. **Teammates：带记忆的 AI 队友**（2026-11 Supporter 预览、2026-12-16 v4.2.0 进 Plus）：每个 teammate 有自己的指令与长期记忆，以普通文件存 vault，可换模型/Agent、与读文件的 app 共享；例：让项目管理队友 Venkat 用笔记+Todoist 备周报。来源：https://github.com/logancyang/obsidian-copilot/releases ；https://www.obsidiancopilot.com/en/newsletter/2026-11-copilot-teammates-black-friday ；https://observatory.md/plugins/copilot/changes

另有选区 Quick Ask、右键命令一键改写/插入、Skills 跨三 Agent 统一开关、Connectors 接外部服务、Miyo Connector 让 ChatGPT/Claude app 用已注册文件夹（远程需 Relay）。

### 2.3 真实用户评价（正负面）

> 说明：官网 testimonials 属营销陈列，不计入真实评价。以下用独立媒体实测+GitHub issue。

**正面**
- XDA 实测（2026-10-29）：本地 LLM 接入后称“closest I've come to a second brain that actually answers back”（最接近会回话的第二大脑）；选区右键 Copilot、回复直接插入/替换原文被称 underrated。来源：https://www.xda-developers.com/connected-obsidian-to-local-llm-closest-ive-come-to-second-brain-that-answers-back
- 独立评测共识：免费层 BYOK/本地模型/订阅复用、无注册，是付费摩擦最低的 vault Agent；Plus 卖托管便利而非锁核心。来源：https://kunavo.com/guides/obsidian-copilot-api-cost （2026-12-31 复核）；https://www.promptquorum.com/power-local-llm/copilot-for-obsidian-review （2026-09-12）
- 发版节奏：90 天 14 个版本、约 6 天一版（Observatory 基于 release notes 统计，2026-12）：https://observatory.md/plugins/copilot/changes

**负面**
- 上手困惑：XDA 作者称桌面默认开 Agent Chat、本地模型不在其中，经典聊天改名 Quick Chat 需命令面板唤出，“confused me a little at first”。同上 XDA。
- Agent 直写风险有真实事故：GitHub issue #4865（2026-12-08）——Agent 改了打开中的笔记，diff 关闭后编辑器仍是旧 buffer，用户一点进去 autosave 覆盖 Agent 修改，大改写“lost almost every time”。来源：https://github.com/logancyang/obsidian-copilot/issues/4865
- 记忆可审计性缺口：issue #4993（2026-12-16）用户想做 blind memory audit，却无隔离 session driver，CLI 只打当前 vault。来源：https://github.com/logancyang/obsidian-copilot/issues/4993
- 归因缺失：issue #5049（2026-12-20）Agent 回复不显示模型/推理强度，保存的聊天无法追溯上下文。来源：https://github.com/logancyang/obsidian-copilot/issues/5049
- v4 初期稳定性：4.0.1/4.0.2 集中修本地模型失败、聊天历史消失、Agent Mode 启动挂死、6000 token 截断（2026-08 release notes）。来源：https://github.com/logancyang/obsidian-copilot/releases
- 结构性短板（独立评测）：Agent 桌面专属；多 Agent/托管模型需 Plus；托管后端闭源、请求经 Brevilabs；只能在 Obsidian 内用、非独立产品。来源：https://archestack.com/best-of-ai/projects/obsidian-copilot/ （2026-12-31 核查）

**未找到**：Reddit r/ObsidianMD 关于 v4/Teammates 的可核长帖、HN 近期讨论（仅 2023-11 旧帖 32 points）在本次检索中未找到可靠样本，不编造。

### 2.4 优劣势（基于证据）

**优势**：① 分发第一梯队（数百万下载、8.2k stars），AGPL 开源+免费 BYOK/订阅复用，获客摩擦极低；② Agent 宿主成熟：三后端、权限档、Skills 统一面、Projects/Commands；③ Miyo 把索引拆出插件、免费本地语义搜索（含 PDF/EPUB、ChatGPT/Claude 历史索引），避免插件内重复建索引；④ Teammates 把“指令+记忆文件在 vault”做成卖点，叙事与 EchoInk 所有权主张同源；⑤ 商业闭环已验证（Plus/Supporter/Miyo Relay 多层收费）。

**劣势**：① 记忆是 per-teammate/per-chat 的工作记忆，无用户全局画像、standing 声明、跨 Agent 统一事实层；② 写回是 Agent 直写+权限档，无提议收件箱/Dream 裁决，已有覆盖事故；③ 无 supersede/衰减/遗忘/来源治理，记忆文件靠 Agent 自律；④ 对外供给弱：主战场是 vault 内，外部 Agent 靠 Miyo Connector/Relay（付费远程），无标准 MCP 记忆工具面；⑤ 托管层闭源+AI boost 数据出境需用户留意；⑥ 功能蔓延同样明显（Teammates/Connectors/发布/搜索/首页），稳定性靠高频发版兜底。

### 2.5 截图

官网首页文本抓取未返回产品图直链（仅头像图），GitHub README 旧版图如下（v3 时代界面，v4 已改 Agent Chat，引用时注意时效）：

![Copilot Chat Mode：@ 引用笔记对话（GitHub README v3.3.3 图）](https://github.com/logancyang/obsidian-copilot/raw/3.3.3/images/Chat-Mode.png)
*来源页：https://github.com/logancyang/obsidian-copilot （README images 目录，经搜索索引核）*

现行产品页：https://www.obsidiancopilot.com/en （2027-01-02 查询）

### 2.6 与 EchoInk 差异

**它有、EchoInk 没有**：数百万级分发与 AGPL 免费核心；成熟 Agent 宿主（三后端+权限+Skills 面）；Miyo 本地语义索引（含文档解析、相关笔记浮现）；订阅复用（Claude/ChatGPT 已付费用户零新增成本）；Teammates 的多角色记忆文件产品化；移动 Quick Chat + Relay 远程读写通道。

**EchoInk 有、它没有**：用户级全局记忆与 standing 声明编译/更新；七类事实治理（来源/supersede/tombstone/衰减/Dream）；唯一写工具 propose 的强制隔离；面向任意外部 Agent 的 MCP 记忆工具面（get_context 一次接入）；陌生 Agent 接入协议。

**都有、做法不同**：
- **记忆存储所有权**：都主张文件在 vault。Copilot 是 teammate 指令/记忆普通文件（可见、可共享，但无 schema 治理）；EchoInk 是 `.echoink/` 结构化记忆（治理深、可见性弱）。
- **Agent 接入**：Copilot 把 Agent 拉进 vault（inbound 宿主）；EchoInk 把记忆推出去给外部 Agent（outbound MCP）。前者赢体验与分发，后者赢跨工具基础设施位。
- **双向写回治理**：Copilot 直写+权限档（快、有覆盖事故）；EchoInk propose+裁决（慢、抗污染）。
- **全局声明**：Copilot 无；Teammates 指令文件是 per-role 声明的雏形，若它把用户画像做成默认 teammate/全局文件，将逼近 EchoInk。
- **本地优先隐私**：Copilot 免费本地路径完整，Plus/AI boost 出境有文档明示；EchoInk 判断云依赖更隐蔽。
- **检索**：Miyo embedding 语义 vs EchoInk 词法+LLM 判断。
- **价格墙**：Copilot 核心免费、托管收费；EchoInk 接入收费。分发差距主因在此：Copilot 让已有订阅用户零成本开始，EchoInk 让陌生 Agent 先付费。

---

## 3. 增补：更相关的新项目与桥接层

### 3.1 Unabyss——云端个人上下文，Obsidian 只是数据源之一

**定位**： “shared memory for every AI tool”——连接 Gmail/Calendar/Notion/Slack/GitHub/Obsidian 等 25+ 应用，抽成结构化上下文（persona/voice/company 等可读文件），经 MCP 供 Claude/ChatGPT/Cursor 会话开始自动拉取。目标用户是多 AI 工具并用的知识工作者/团队。

**价格（官网 FAQ，2027-01-02 查询）**：无免费档，7 天试用免卡；Pro $15/月（年付 $13/月，至多 3 个 MCP Agent、20 个连接账号）、Max $89/月（年付 $79）、Team $49/席/月（年付 $39，至少 3 席）。来源：https://unabyss.com/faq ；https://ntsot.com/unabyss-review/ （2026-11-29 核价）

**Obsidian 关系**：官方插件做双向 OAuth 同步——vault 笔记以 hash 增量 delta 上推（5 秒 debounce+每日兜底、单篇 1MiB 上限、可选文件夹），Unabyss exports 拉回指定文件夹；插件本身不在 vault 内加 AI。来源：https://community.obsidian.md/plugins/unabyss ；https://github.com/unabyss/obsidian-plugin/blob/HEAD/README.md ；https://unabyss.com/blog/best-ai-plugins-for-obsidian

**场景/评价**：独立评测称其为“one memory for every AI”较完整选项，适合活在 Gmail/Slack/Notion 而非编辑器的人；MCP 工具含 query/store，每连接限 60 次深查+25 次保存/小时（二手转述 MCP 文档）。真实用户评价（Reddit/HN 可核原文）本次未找到，不编造。来源：https://ntsot.com/unabyss-review/ ；https://launchllama.co/p/unabyss-review

**与 EchoInk 差异**：它有冷启动连接器（25+ 源自动抽取、约 90 秒首抽为二手说法）、云端常驻（Obsidian 关着也在）、per-agent MCP token、团队席位；EchoInk 有文件真源所有权、本地优先、记忆治理与 standing 声明。Unabyss 的记忆真源在厂商云，vault 只是输入/导出面——所有权叙事正相反；但它证明“个人上下文层”叙事已有付费市场（$15/月），且获客靠连接器而非插件目录。截图：未取得官网产品图直链，官网 https://unabyss.com/faq 。

### 3.2 Enigma MCP——极客版“全局声明+共享记忆”

**定位**：单个 Rust 二进制 MCP server，vault 内 Markdown 文件夹作所有 Agent 的共享记忆；27 工具（搜/读/写/图谱/会话日志/任务/决策），混合检索（词+义+段落三路合并），实体即普通笔记（图谱可开），夜间 caretaker 索引/归档建议/健康报告。MIT，v2.1.3（官网，2027-01-02 查询）；GitHub 2026-11-12 创建，registry 快照时仅 1 star（2026-12-10）——极早期个人项目，作者自用五 harness。来源：https://rayhanson.tech/projects/enigma/ ；https://github.com/Rayhanson-Git/enigma ；https://protocolprobe.com/mcp/servers/io.github.Rayhanson-Git/enigma

**与 EchoInk 同构点**：个人 profile 经打字确认发布、会话开始展示给授权 Agent、夜间更新“current focus”，时限段落变更 7 夜后自动生效、其他行等用户勾选——这正是 standing 声明+治理的极客实现；写规则代码强制（只写 `Claude/` 文件夹、其外需确认）、`ENIGMA_AGENT_NAME` 记名、never-delete archive、dated facts。差异：无产品化 UI/分发/付费、需 Rust 构建、Windows profile 不展示、治理靠文件夹边界而非事实 schema。**启示**：需求已被极客独立验证且方案趋同，EchoInk 的优势在产品化与治理深度，不在想法独占。真实用户评价：未找到（项目太新）。

### 3.3 obsidian-mcp 长尾（以 maxkuminov/obsidian-mcp 为代表）

**定位**：自托管 MCP server 把 vault 变 Agent 长时记忆：33 工具、混合搜索（Postgres+pgvector，embedding 可选 Ollama/OpenAI/TEI）、wikilink 图、**change feed**（谁在何时改了什么）、任务、guarded atomic writes（expected_hash 防陈旧覆盖、create 不覆盖、删除进 .trash、dry_run 出 diff）。OAuth 2.0 PKCE+API key，claude.ai/ChatGPT/Claude Code/手机远程可达、多用户各限 vault 根。MIT，23 stars/9 forks（2026-12-27）。来源：https://github.com/maxkuminov/obsidian-mcp

**立场鲜明**：README 明说无抽取/衰减管线，“agent remembers because it wrote a note, forgets because someone deleted one”，巩固只做永不写文件的 hygiene report。与 EchoInk 正相反：它把 Agent 当作者、服务器只管存储与防撞；EchoInk 把系统当守门人、做事实裁决与遗忘。长尾的共同点是远程+OAuth+change feed 先行——EchoInk 缺的恰是这三件基础设施件。真实用户评价：未找到独立样本。

### 3.4 Local REST API with MCP——免费桥接层商品化

**定位**：老牌插件（coddingtonbear）自带 REST+MCP server：`https://127.0.0.1:27124/mcp/`（或 HTTP 27123），Bearer token、自签 CA、Streamable HTTP；工具覆盖 vault 读写/搜索/命令/活动文件/周期笔记，配置目录 `.obsidian` 禁读禁写；其他插件可注册自己的路由/MCP 工具/事件。免费开源，下载约 **712,443**（2026-09 社区统计口径）。来源：https://github.com/coddingtonbear/obsidian-local-rest-api ；https://balramr.in/bai-room-of-learning/second-brain-os/resources/plugins

**与 EchoInk 差异**：它是无语义的管道（文件级 CRUD+搜索），无记忆/画像/治理/声明；但它免费、成熟、可扩展，且 README 直言“第三方 Obsidian MCP server 已无必要”。对 EchoInk 的含义：不要卖管道，要卖管道之上的语义层；甚至可考虑兼容/复用其扩展接口而非自建传输。截图：未取得直链，文档 https://coddingtonbear.github.io/obsidian-local-rest-api/（经 README 引用）。

---

## 4. 本层对 EchoInk 的综合判断

1. **最危险的不是功能被抄，而是层被占**：Smart 占“审阅”、Copilot 占“宿主+队友记忆”、Unabyss 占“云上下文叙事”、Local REST API 占“免费管道”。EchoInk 独占的只剩“事实治理+声明编译”一层，必须把这层做成可见产品（审阅 UX 学 Smart、记忆文件可见性学 Copilot Teammates），而非藏在 `.echoink/` 与 PRO 墙后。
2. **价格墙位置决定分发**：本层赢家全是免费核心先行（Smart Core、Copilot BYOK、Local REST API 全免费），收费卖托管/增量/远程。EchoInk 把接入本身收费，与本层惯例逆行。
3. **检索短板已被对手产品化**：Smart 本地 embedding、Miyo 免费索引、Enigma/obsidian-mcp 混合检索——纯词法在 Obsidian 层已是明显异类，需可选本地 embedding 或兼容现成索引。
4. **远程与身份是入场券**：Remote MCP（Smart）、Relay（Copilot）、OAuth+per-agent token（Unabyss/obsidian-mcp）已是标配叙事；仅 127.0.0.1+单 token 会被直接对比出局。
5. **治理仍是真空**：全层无人做 supersede/衰减/来源/遗忘的完整事实治理，也无人做跨 Agent 全局声明自动更新（Enigma 极客版除外）。窗口还在，但 Smart 的“judgment carries forward”与 Copilot Teammates 表明对手正从两侧逼近。

## 5. 来源清单（主要）

- Smart Connections：https://smartconnections.app/pro/ ；https://smartconnections.app/connect-pro/ ；https://smartconnections.app/docs/connect-pro/ ；https://smartconnections.app/connect-pro/faq/ ；https://smartconnections.app/smart-connect/releases/2-0/ ；https://smartconnections.app/docs/context/ ；https://smartconnections.app/legal/license/ ；https://github.com/brianpetro/obsidian-smart-connections/discussions/1294
- Copilot：https://www.obsidiancopilot.com/en ；https://docs.obsidiancopilot.com/copilot-plus-and-self-host/ ；https://docs.obsidiancopilot.com/vault-search-and-indexing ；https://github.com/logancyang/obsidian-copilot/releases ；https://github.com/logancyang/obsidian-copilot/issues/4865
- Unabyss：https://unabyss.com/faq ；https://community.obsidian.md/plugins/unabyss
- Enigma：https://rayhanson.tech/projects/enigma/ ；https://github.com/Rayhanson-Git/enigma
- obsidian-mcp：https://github.com/maxkuminov/obsidian-mcp
- Local REST API：https://github.com/coddingtonbear/obsidian-local-rest-api
- 下载/star 统计：https://www.obsidianstats.com/most-downloaded ；https://agentgid.com/agents/obsidian-copilot/ ；https://ossaihub.com/tool/brianpetro-obsidian-smart-connections/

**未能核实**：Copilot 下载量各口径不一致（280 万–500 万）；Smart Pro 页文本抓取重定向、价格经搜索索引+多家独立核查交叉确认；Reddit/HN/X 原帖多未能直接打开，相关评价已标注转述；Connect Pro/Teammates/Unabyss 的独立长期用户评价未找到可靠样本。
