# EchoInk 竞品调研【个人上下文产品层】：Basic Memory / Pieces / Personal AI / Khoj

> 查询日期：2027-01-02。方法：官网/GitHub README 原文核实价格与定位；真实评价取 Reddit/HN/Product Hunt/GitHub issue/用户博客的公开转述与短引，营销文案单独标注不冒充用户评价。star/价格均注明日期。EchoInk 基线按任务给定源码结论：Obsidian 插件、MCP 9 工具（get_context、get_standing_memory 版本化常驻块、propose_memory 唯一写工具进收件箱、Dream 裁决）、standing 标记块写进 Agent 全局声明、Markdown 文件真源无向量、七类记忆+来源标记+supersede/tombstone/半衰期衰减、MCP 整体 PRO 付费墙、仅 127.0.0.1 且 Obsidian 须开着、单 token 无 per-agent 身份、纯词法检索、58 stars。
>
> 一句话总览：这一层四家分别代表四种答案——**Basic Memory = 文件所有权 + MCP 双向（与 EchoInk 同构、正面竞争）**；**Pieces = 自动捕获 + MCP 供给（记忆的采集端）**；**Personal AI = 记忆与自有模型绑定、已上移企业/运营商（个人层基本退出）**；**Khoj = 只读 RAG 第二大脑、云已关停维护模式（教训样本）**。EchoInk 的差异不在「Markdown+MCP」本身，而在治理深度与全局声明编译；短板在分发、免费接入、常驻形态与语义检索。

---

## 1. Basic Memory（重点，最接近）

### 1.1 定位 / 目标用户 / 商业模式与价格

- **一句话定位**：MCP 原生的个人/团队知识库——知识以 Markdown 文件存在，人和任意 AI 都能读写搜，Obsidian 直接打开同一批文件。官网原话大意：「每个 Agent 都从零开始，你的不必」；README：「Your AI never forgets again… Your knowledge lives as Markdown files that both you and your AI can read, write, and search.」来源：[官网](https://www.basicmemory.com/)、[GitHub README](https://github.com/basicmachines-co/basic-memory)（2027-01-02 查询）。
- **目标用户**：已在用 Claude/Codex/Cursor/ChatGPT 的开发者与知识工作者，及 2026 年起明显上移的小团队/MSP（Teams、Business、MSP partner 计划）。官网叙事已从个人转向「给团队和每个 Agent 一份共享记忆、文件归公司所有」。
- **规模**：GitHub **5,181 stars、432 forks、AGPL-3.0**，2024-12-02 创建（2027-01-02 GitHub 页面核实）；官网自称 25K+ downloads/mo（官网营销数字，未独立核实）。
- **价格（官网核实，2027-01-02）**：本地开源**免费**（AGPL-3.0，`uv tool install basic-memory`）；Cloud **$19/月/workspace**（2 成员、1,900 credits、最多 3 个 agent API key、7 天试用）；Pro **$99/月**（10 成员、9,900 credits、10 个含只读/项目级 scoped key、invite-only 项目）；Business **$249/月**（25 成员、24,900 credits、无限 key、audit log）；SSO/BAA 为付费 add-on；credits $0.01/个、默认消费上限 Cloud $38/Pro $297/Business $498。来源：[basicmemory.com/pricing](https://www.basicmemory.com/pricing)。
  - 注意新证据：2026-10-26 起从按席位改为 usage credits 定价，官方博客承认一小撮重度用户把 flat 定价拖进亏损才改。来源：[Context Clues #2](https://basicmemory.com/blog/context-clues-2-basic-memory-1-0)、[Bluewhen 实测转述](http://bluewhen.com/wiki/basic-memory)。
  - 旧报告写的「Cloud 约 $19 起」仍成立，但结构已变：**收费点是同步/托管/agent 运行时，不是接入本身**——本地 MCP 完全免费。

### 1.2 核心使用场景（真实）

1. **跨 Agent 接续项目决策**：官网示例——Claude 里存的发布延期决策，几天后全新 Codex 会话问「为什么 Harbor 发布推到 3 月 12 日」，能答出原因并指出 checklist 仍是旧日期，答案可溯源到 `decisions/harbor-launch-date.md`（官网标注为 example exchange，属演示场景非用户案例）。[官网](https://www.basicmemory.com/)
2. **Claude 写、Obsidian 里看图谱与手改**：用户博客 Samuel Lawrentz（2026-06）：Claude 把学到的写成 Markdown，Obsidian 打开 `~/basic-memory/` 即 vault，graph/backlinks/Canvas 直接可用，笔记数秒内实时出现；他手改笔记后 Claude 下个会话把修正当真相。[samuellawrentz.com](https://samuellawrentz.com/blog/basic-memory-mcp-obsidian/)
3. **Claude Code 会话桥**：官方 Claude Code 插件做 session-start briefing、pre-compaction checkpoint、`/basic-memory:remember/share/status`，解决压缩丢上下文；另有 Codex/Hermes/OpenClaw/Pydantic AI 官方包。[README Official agent packages](https://github.com/basicmachines-co/basic-memory)
4. **团队共享知识库**：Teams 场景——同事写的会议纪要、PM 文档、创始人 Slack 决策存入后，任何人的 AI 都能拉取（官方博客场景）。[Teams 发布文](https://basicmemory.com/blog/basic-memory-teams-launch)

### 1.3 真实用户评价（正负面）

> 说明：HN 只有 2025-03 的 Show HN（4 points、0 评论），公开讨论主要在 Reddit 与 GitHub；以下聚合站数据标注口径，短引为转述或 ≤30 字原句。

**正面**
- Reddit/HN 聚合（2027-01-01 评分，22 位一手用户：20 正 2 负，92% approval）：「Basic Memory is my favorite context management tool」（r/ClaudeAI）；「I use Basic Memory across Claude and Codex… Works pretty good.」[superintelligence-plugins 聚合页](https://superintelligence-plugins.com/tools/basic-memory/)（二手聚合，原始帖链接在该页内）
- 用户博客（2026-06）：手改笔记后 Claude 下个会话以修正为准——「shared brain that neither of us has to rebuild」。[Samuel Lawrentz](https://samuellawrentz.com/blog/basic-memory-mcp-obsidian/)
- README 引用的用户语（官网筛选，属营销陈列，仅作参考）：TrainerDay 的 Alex 称因此从 GPT/Gemini 全面切到 Claude 并重构公司流程。[README What people are saying](https://github.com/basicmachines-co/basic-memory)

**负面 / 摩擦（新证据，旧报告没有）**
- **默认先存后告知、会存未言明的推断**：Bluewhen 2026-12-08 实测 v1.1.0+Claude Code：未提记忆时 AI 自行存笔记并附一行撤销说明，同时把「部分现有文件可能已损坏」这一用户从未说过的推断以 `[open]` 存入——推断与事实同格式。创始人已开 issue #2405/#2406 回应。[Bluewhen 实测](http://bluewhen.com/wiki/basic-memory)（2026-12-19 更新）
- **首次连接就改你的文件**：同一实测中，启动后、任何 AI 调用前，6 个现有文件被自动加上 `permalink/title/type` frontmatter；删除笔记无回收站、靠 Git 恢复，且删后文本字节仍残留在本地 SQLite 索引里（issue #2405）。
- **删除/回滚长期未解**：GitHub issue #59（Claude 删有用笔记）2026-12-13 以 not_planned 关闭；issue #124（Git 回滚）2025-10 起仍 open，有用户称五分钟内意识到 checkpoint 必需、转投 Git。[Bluewhen 转述 issue](http://bluewhen.com/wiki/basic-memory)
- **Agent 不主动用、需纪律**：Reddit 负面转述——「requires a lot of discipline with how you tell your agents to contribute」；大文件夹下 orientation 问题未解；给了 MCP 也不保证模型会用。[聚合页 Complaints](https://superintelligence-plugins.com/tools/basic-memory/)
- **安装体积与门槛**：实测首次约 830MB 下载（764MB uv 缓存 + 64MB 本地 embedding 模型）；需 Python/uv 终端操作，非终端用户摩擦大。[Bluewhen](http://bluewhen.com/wiki/basic-memory)
- **召回默认窗口窄**：`bm_context` 默认 1 hop、近 7 天、10 条，旧决策常需手动指路（实测分析）。[Bluewhen](http://bluewhen.com/wiki/basic-memory)

### 1.4 优劣势（基于证据）

**优势**
- 文件真源 + 真双向：人/AI/Obsidian/VS Code/Git 同一批 Markdown，退出零锁定；frontmatter+Observations（`- [decision] …`）+Relations（typed wikilink）语法简单、可读。
- 检索已混合化：本地 SQLite FTS5 + sqlite-vec/FastEmbed（bge-small）语义向量 + 可选 cross-encoder rerank，另有 frontmatter 结构化过滤与 schema 推断/校验。[README What's New](https://github.com/basicmachines-co/basic-memory)、[Shared Brain 审计](https://sharedbrain.fyi/articles/review-basic-memory-mcp)
- 接入面最宽：stdio 本地 + Cloud https/OAuth 远程、ChatGPT Custom GPT search/fetch、每客户端一键配置片段、Claude Code/Codex/Hermes/OpenClaw 官方包、skills 分发；工具带 MCP behavior hints 做渐进发现。
- 商业闭环已跑通：免费本地获客 → Cloud 同步/移动/快照收费 → Teams/Pro/Business 上移，credits 定价透明且有消费上限；自称 bootstrapped profitable（官方对比页自述，未审计）。[对比页](https://basicmemory.com/blog/basic-memory-vs-mem0-vs-letta)
- 治理在补：`locked: true` 人类锁定（Agent 不可解锁）、只读模式（`BASIC_MEMORY_READ_ONLY`）、Pro scoped/read-only API key、Business audit log、Cloud agents 变更进 review queue 可 undo、comments/suggestions（1.0）。

**劣势**
- 写回治理仍是「先存后告知」默认：无收件箱裁决、无来源/置信度强制字段，推断冒充事实、误删无回收站是实测级问题；本地无审计/回滚（靠用户自备 Git）。
- 无全局声明/画像常驻注入：靠 server instructions + 用户在各 Agent 指令里引用 + Claude Code 插件 briefing；陌生 Agent 接入后不会自动把「我是谁」写进其全局文件，跨工具仍需逐个配置与纪律。
- 无遗忘/衰减生命周期：有 `@effective` 时间限定符（文档未突出、藏在代码里）但无半衰期、supersede 链、tombstone 语义；笔记只增不减，orientation 随规模恶化。
- 本地形态门槛：Python/uv、830MB 首装、Windows Smart App Control 需绕行启动器（README 专门说明）；AGPL-3.0 对嵌入式商用不友好、贡献需签 CLA。
- Cloud 仍是托管数据库（Neon Postgres+Tigris S3+rclone 同步）：文件可导出，但实时协作/移动/agent 运行时在云端，隐私叙事弱于纯本地。

### 1.5 截图

官网与 GitHub README 本次抓取未返回产品图直链（Images 脚注仅徽章图），不编造。产品演示视频（官网直链）：[basic-memory-workday.mp4](https://www.basicmemory.com/videos/basic-memory-workday.mp4)（来源页：[basicmemory.com](https://www.basicmemory.com/)）；官网首页与 [GitHub 仓库](https://github.com/basicmachines-co/basic-memory) 含产品界面图，请直接查看。

### 1.6 与 EchoInk 差异（特别细）

**同构之处**：Markdown 文件真源、MCP 双向、Obsidian 同文件、本地优先、wikilink 图谱——用户心智里两者是同一品类，Basic Memory 是默认选项（5,181 vs 58 stars，约 89 倍；分发差距本身就是产品差距）。

**它有我没有**
| 维度 | Basic Memory | EchoInk 现状 |
|---|---|---|
| 免费接入 | 本地 MCP 完全免费、AGPL 开源 | MCP 整体 PRO 墙 |
| 常驻形态 | stdio 独立进程（uvx 拉起），不依赖 Obsidian 开着；Cloud https 远程 + OAuth，手机/网页可用 | 仅 127.0.0.1、Obsidian 须开着、无远程 |
| 语义检索 | FTS+向量混合+可选 rerank+结构化过滤+schema | 纯词法 bigram+LLM 判断（判断依赖 PRO 云端） |
| 跨设备/团队 | rclone 双向同步+冲突解决、快照、实时协作、成员/角色/invite-only 项目 | `.echoink/` 不在云同步范围，记忆跨端通道不明；单用户 |
| per-agent 身份（云端） | Pro/Business scoped/read-only API key、Business audit log | 单 token、agentName 自报 |
| 分发 | MCP 注册表、skills、Claude Code/Codex/Hermes/OpenClaw 官方包、Discord、对比页 SEO 矩阵 | Obsidian 社区目录单点 |

**我有它没有**
| 维度 | EchoInk | Basic Memory |
|---|---|---|
| 全局声明更新 | standing 版本化常驻块写进各 Agent 全局声明、哈希版本检测过期、dashboard bindings 推送+diff 预览 | 无；靠 server instructions 与用户手写指令，插件 briefing 只覆盖 Claude Code |
| 写回治理 | propose_memory 唯一写口→收件箱→Dream 裁决（link/needs_review/create）、限流、回执状态机、防遗忘复活 | 默认直写文件、先存后告知；locked 只读是粗粒度开关，无裁决队列（Cloud agents review queue 是例外、仅云端付费） |
| 记忆语义 | 七类 kind、basis/content_origin 来源标记、recall_when/recall_unless 触发条件、supersede 链、tombstone、半衰期衰减、pinned、乐观并发 | Entity/Observation/Relation 通用笔记语法；`@effective` 时间限定但无衰减/取代/来源强制语义 |
| 画像层 | USER.md 画像投影（用户确认/系统观察分组）、get_user_profile、get_context 一次任务包（24KB 预算） | 无画像概念，靠搜索+图遍历临时拼装，bm_context 默认窗口窄 |
| 安全细节 | 秘密脱敏、Host/Origin 防 rebinding、撤销即断连、外部提议限流 | 本地 stdio 无鉴权（进程即信任）；云端靠 OAuth/key |

**都有但做法不同**
- **所有权**：都说文件归你；Basic Memory 文件在 vault 可见层、用户日常编辑即策展；EchoInk 记忆在 `.echoink/shared-user/` 隐藏目录、经星图 UI 管理——前者「笔记即记忆」，后者「记忆是独立子系统」。前者冷启动零学习、后者语义更强但需用户理解新概念。
- **双向同步**：Basic Memory 是文件级实时双写（谁写都立即生效）；EchoInk 读实时、写异步裁决。前者飞轮转速快但污染风险实测可见（推断入库、误删）；后者慢但可信——这是定位分水岭，应明说而非含糊。
- **Obsidian 关系**：Basic Memory 把 Obsidian 当查看器（不依赖插件）；EchoInk 是 Obsidian 插件本体（UI/治理在内）。前者可被任何编辑器替代、抗平台风险；后者体验整合深但被 Obsidian 进程与官方 MCP 路线图绑架。
- **价格墙位置**：Basic Memory 墙在同步/托管/团队（接入免费）；EchoInk 墙在接入本身。基础设施叙事下这是最致命的一格。
- **检索哲学**：向量混合（规模化、需下载模型）vs 词法+LLM 判断（可解释、判断成本与云依赖）。

**用户为什么选它（证据归纳）**：①免费本地、一条命令接入主流 Agent，不用先付费/装插件生态；②文件就在眼前，Obsidian 图谱立刻给「AI 记住了什么」的可见回报；③跨 Claude/Codex/ChatGPT 同一份记忆且云端解决手机与远程；④社区与文档密度（注册表、skills、对比页）让陌生用户搜得到、信得过。EchoInk 要抢的不是「也做 Markdown+MCP」，而是 Basic Memory 用户已经感受到的痛：**写回污染、旧事实不失效、每个新 Agent 还要重新教规矩**——即治理+声明编译，且必须先把接入免费与常驻形态补上，否则治理再好也进不了比较集。

---

## 2. Pieces

### 2.1 定位 / 目标用户 / 商业模式与价格

- **一句话定位**：「AI memory layer for modern work」——后台每 2 秒从你用的 app 形成记忆，建成可搜索时间线，再经 MCP 把历史带进每个 AI 工具。来源：[pieces.app](https://pieces.app/)（2027-01-02）。
- **目标用户**：开发者与知识工作者（起家于代码片段管理），现向组织治理上移（Enterprise）。
- **价格（官网核实，2027-01-02）**：**无免费档**；Pro **$18.99/用户/月**（月付，年付约 25% 折扣、二手核查 $169.99/年），Enterprise **$22.99/用户/月**或 $69.99/季；7 天试用需绑卡、14 天退款。免费 Individual 档已于 2026 年取消（2025-12/2026-04 尚有、2026-08 只剩付费，二手核查）。来源：[pieces.app/pricing](https://pieces.app/pricing)、[Techpresso 核查 2026-11-27](https://academy.techpresso.co/reviews/is-pieces-worth-it)。

### 2.2 核心使用场景

1. **一键 standup/晨报/会议准备/日复盘**：从真实捕获历史生成，官网主打「hours of retracing, one click」。[官网](https://pieces.app/)
2. **跨 app 回忆**：按时间/主题/人物/工具问「我上周在哪看到那个决策」，覆盖研究、聊天、邮件、笔记、会议、代码活动的时间线检索。[定价页功能区](https://pieces.app/pricing)
3. **MCP 供给编码 Agent**：Claude/Cursor/Codex/Antigravity 经 Pieces MCP 问历史上下文；官方博客示例为让 Agent 生成昨日工作报告，`ask_pieces_ltm` 返回 summaries/events JSON 由客户端 LLM 处理。[官方博客](https://pieces.app/blog/inside-mcp-server-implementation)

### 2.3 真实用户评价

**正面**
- Product Hunt 4.7 分/35 条评价（2026-12-21 更新）：「Pieces is a fantastic solution for companies and individuals who value data privacy.」转述要点：易装、集成广、离线/设备端、减少上下文切换。[Product Hunt reviews](https://www.producthunt.com/products/pieces-for-developers/reviews?page=2)
- 独立聚合 26 条评价 77% 正面（2026-12-23 更新，多为 2024–2025 初评价）：开发者看重在编辑器内找回工作上下文、离线可用。[UsefulAI](https://usefulai.com/tools/pieces)

**负面**
- 「The premise is amazing! But the CPU usage is through the roof right now.」（Product Hunt 短引）更新后 bug、查询限流、防火墙后不可达亦为常见抱怨。[Product Hunt](https://www.producthunt.com/products/pieces-for-developers/reviews?page=2)
- 用数月后记忆变浑浊/不准、高 CPU 为二手评测共识；全屏/剪贴板持续捕获与雇主隐私政策冲突，组织控制只在 Enterprise。[UsefulAI](https://usefulai.com/tools/pieces)、[Gappsy 2026-12-23](https://www.gappsy.com/tools/pieces/)
- Reddit 一手长帖本次未检索到可核实原文，明说不编造；评价证据以 Product Hunt 与独立评测为主。

### 2.4 优劣势

**优势**：零策展自动捕获解决冷启动（EchoInk/Basic Memory 都要用户或 Agent 主动写）；设备端存储+按 app/网站/时段/捕获方式细粒度暂停与删除、会议音频 opt-in；MCP 工具面深（第三方核查 PiecesOS 12.3.x 暴露 30–39 个工具：`ask_pieces_ltm`、`create_pieces_memory`、全文/向量检索、批量快照）；即时回报钩子强（standup/简报）。来源：[tryglen 核查](https://tryglen.com/mcp/servers/pieces)、[Pieces MCP playbook](https://github.com/anthony-at-pieces/pieces-mcp-playbook-skill/commit/e35216533ca1655b31e7f91a03f3b316f0be655a)
**劣势**：记忆是专有库非用户文件，不可移植/不可在 Obsidian 编辑；持续捕获的隐私与性能成本（CPU、政策冲突）；无免费档且试用绑卡，获客摩擦大；写回虽有 `create_pieces_memory`（旧报告「偏供给」需修正：**有写工具**），但无治理/裁决/来源语义，写进去即「never-forgotten」；MCP 本地无鉴权（localhost 直连，二手核查）；产品方向多次变更（片段→LTM），旧文档易过期。

### 2.5 截图

官网本次抓取未返回图片直链，不编造。官网首页含产品时间线界面图：[pieces.app](https://pieces.app/)；定价与功能图：[pieces.app/pricing](https://pieces.app/pricing)。

### 2.6 与 EchoInk 差异

- **它有我没有**：自动捕获采集端（每 2 秒、跨 app/剪贴板/会议 opt-in）、时间线产品形态、standup/简报即时回报、成熟桌面常驻服务（PiecesOS 不依赖 Obsidian）、Enterprise 组织治理（捕获控制、批准供应商、BYOK）。
- **我有它没有**：文件所有权与可编辑记忆、全局声明更新、写回裁决治理、七类语义/衰减/supersede、Obsidian 原生整合、BYOK 式模型自由（Pieces Pro 内置多模型但记忆绑其库）。
- **都有但做法不同**：都经 MCP 供给外部 Agent 且都有写工具——Pieces 写是直写专有库、EchoInk 写是提议进收件箱裁决；都宣称本地优先——Pieces 是设备端专有存储+可选云模型处理（文本/视觉/音频派生数据经脱敏尝试后可送云端 AI，二手核查），EchoInk 是明文 Markdown+自备 key；价格墙都挡接入（Pieces 无免费档、EchoInk MCP PRO），但 Pieces 卖的是捕获本身、EchoInk 卖治理却把接入也墙了。**借鉴**：每日简报/写回待审仪式做轻量版回报钩子；**不借鉴**全时捕获。

---

## 3. Personal AI

### 3.1 定位 / 目标用户 / 商业模式与价格

- **一句话定位（2026 现状）**：「The AI Memory Platform」——My AI（终端应用）+ Persona Studio（无代码 persona 构建）+ Memory Core（记忆基础设施），2026-10-20 发布 MODEL-4 面向电信运营商的网内部署。个人数字分身已非主推。来源：[Futurepedia 2026-12-21](https://www.futurepedia.io/tool/personalai)、[ai-twin 核查 2026-12-15](https://www.ai-twin.co.uk/personal-ai-alternatives)
- **目标用户**：历史为个人/prosumer，现为运营商与大企业（合作方自述含 NVIDIA、Comcast、Verizon 等，未独立核实）。
- **价格（官网核实口径，2027-01-02）**：**官网不公布个人价格**——pricing 页只有按运营商范围定制的部署/许可/支持协议，走 Talk to Sales / Book a Carrier Briefing；2026-11-11 与 2026-12-15 两次独立核查一致。历史个人档约 $40/月或 $400/年（50k memory、单 digital twin）、企业 $1,000/月起，均为目录站旧数据、**不应再当现价引用**。来源：[mentalclone 核查](https://mentalclone.com/blog/personal-ai-pricing)、[101aitools](https://101aitools.com/tool/personal-ai)
  - 本次直接抓取 personal.ai 首页未获可读文本，价格结论以两家独立核查+目录站交叉为准，明说。

### 3.2 核心使用场景

1. **数字分身代答/代拟**：喂入消息、文档、Slack/Gmail 后训练专属小模型（PLM），Copilot 模式以本人语气拟稿、人审后发送；公开 Twin 链接供他人对话。（历史个人产品场景）[ToolSpotter 实测](https://toolspotter.co/tool/personal)
2. **Memory Stack 可视策展**：查看/删除被吸收的每条记忆，回复带 **Personal Score**（多少来自记忆栈 vs 模型发挥）。[ToolSpotter](https://toolspotter.co/tool/personal)
3. **运营商网内个人模型**：MODEL-4 为每个订阅用户维护持久个人模型、部署在运营商自有网络（厂商宣称）。[ai-twin 转述发布稿](https://www.ai-twin.co.uk/personal-ai-alternatives)

### 3.3 真实用户评价

> 公开一手评价稀薄：G2 仅 4 条（4.5 分，二手聚合）；Reddit/HN 可核实长帖本次未找到，明说。以下为实测评测与聚合转述，非营销文案。

**正面**
- 实测者称 Memory Stack 可检视性真实：训练后能看到吸收了什么、逐条删除再影响回复；Personal Score 是可用的信任仪表。[ToolSpotter](https://toolspotter.co/tool/personal)
- 聚合转述：用户对隐私叙事与 Personal Score 印象好。[Oryndex](https://oryndex.co/tools/personal-ai)

**负面**
- 「setup fatigue」为常见抱怨：喂不够数据就不好用、稀疏时幻觉、训练耗时且需持续更新。[Oryndex](https://oryndex.co/tools/personal-ai)、[MethodLab 实测](https://methodlab.ai/multi-agent/creating-my-digital-twin-an-in-depth-personal-ai-review/)
- 历史 $40/月远高于通用助手、性价比受质疑；现个人价格不透明、必须走销售，个人用户基本被劝退。[101aitools](https://101aitools.com/tool/personal-ai)
- 记忆下载/可移植长期「未来机制」：其 memory 页自述下载机制将来才有（二手核查引原文），锁定风险明确。[ai-twin](https://www.ai-twin.co.uk/personal-ai-alternatives)

### 3.4 优劣势

**优势**：记忆生命周期概念完整（encode/stabilize/store/retrieve/update 五原语）、context（静态上传）与 memory（累积经验）分离、Personal Score 可解释性、Persona Studio 把身份/指令/知识域/护栏产品化、企业网内部署的数据驻留叙事。
**劣势**：记忆与自有模型/云绑定、不可移植、无 MCP 给外部 Agent（API/Zapier 历史为付费项）、个人层退出导致个人用户无路可走、公开文档薄、安全/部署宣称难独立验证、冷启动策展负担重。

### 3.5 截图

官网本次抓取无可读文本与图片直链，不编造。官网：[personal.ai](https://www.personal.ai/)（产品图见首页 My AI / Persona Studio / Memory Core 区）。

### 3.6 与 EchoInk 差异

- **它有我没有**：专属小模型训练、Personal Score 式逐回复溯源、persona 公开分身与代拟工作流、运营商级部署与销售体系。
- **我有它没有**：文件所有权与导出、MCP 接入任意外部 Agent、全局声明编译、写回裁决、本地优先、Obsidian 生态、个人可自助购买（相对其销售制）。
- **都有但做法不同**：都讲「记忆归你」——它归在厂商模型与云里（下载机制未兑现），EchoInk 归在 vault 明文；都做画像/身份——它把身份训进模型权重，EchoInk 把身份写成可读声明文件供任意模型读；价格墙它已整层撤掉个人档，EchoInk 至少有个人 PRO。**借鉴**：声明引用溯源（回答标注依据记忆条目）与 identity/directive 分离；**教训**：个人上下文若只绑自有模型、不可携带，个人市场会被 MCP 生态绕过，最终只能上移企业。

---

## 4. Khoj

### 4.1 定位 / 目标用户 / 商业模式与价格

- **一句话定位**：「Your private AI second brain」——索引你的笔记/文档+联网，任意本地或云端 LLM 回答，自定义 agent、定时自动化、深度研究。来源：[GitHub README](https://github.com/khoj-ai/khoj)（2027-01-02）。
- **目标用户**：Obsidian/Emacs 用户、研究者、愿自托管的隐私敏感知识工作者。
- **规模与状态**：**38,592 stars、2,616 forks、AGPL-3.0**（2027-01-02 GitHub 核实，远高于旧报告约 37k）；README 明示 **maintenance mode**，只收 bug fix 与高价值请求，团队转向 Pipali/Open Paper。
- **价格**：开源自托管**免费**（付模型 API 或本地模型成本）；**Khoj Cloud 已于 2026-04-15 关停**，WhatsApp bot 随之关闭，现仅自托管。旧云价 Humanist 免费/Futurist $30/月已失效。来源：[README FAQ](https://github.com/khoj-ai/khoj)、[OpenBotList 2026-12-21](https://openbotlist.com/tools/khoj/)

### 4.2 核心使用场景

1. **在 Obsidian/Emacs 里问自己的笔记**：索引 Markdown/Org/PDF/Word/Notion/GitHub/图片，语义检索+引用回答，插件在写作处直接查询。[README](https://github.com/khoj-ai/khoj)
2. **定时研究简报**：automation 按计划跑查询、邮件送达（自托管需自备 Resend/SMTP 与鉴权）。[OpenBotList](https://openbotlist.com/tools/khoj/)
3. **自定义 agent + 深度研究**：persona+知识库+模型+工具（含可接 MCP server 作工具源）组合，多步研究循环、代码沙箱、语音/生图。[README](https://github.com/khoj-ai/khoj)

### 4.3 真实用户评价

**正面**
- HN 历史评价（2023–2024 聚合）：早期易用的本地/开源 chat-with-docs、创始人活跃答疑；有用户持续用数月。[HackerProducts HN 聚合 2026-12-06](https://hackerproducts.org/en/products/khoj)
- XDA 实测转述：「first open-source tool I've found that closely matches NotebookLM」——联网搜索默认开是相对优势。[unsubbed 转述](https://unsubbed.co/tools/khoj/)

**负面**
- HN 用户（2024-10-31）：org 笔记上「fails to find much while a mere rg succeed」——语义检索不如 ripgrep 的个案。[HackerProducts](https://hackerproducts.org/en/products/khoj)
- 安装与维护：pip 需 Python <3.13、Debian 13 安装失败（2026-10 issue）、新模型因固定 temperature 被拒、PDF 在 Windows 不索引等问题久置；二手评测称搭好需 2–4 小时、有人称「very cumbersome」。[ReviewRamble](https://www.reviewramble.com/github-repos/khoj)、[ToolGPA 2026-11-18](https://toolgpa.com/tools/khoj)
- 云关停伤害：导出丢数月聊天（二手核查）、自托管成唯一选择；遥测默认开（2026-08 才修掉误发 client IP）、2026-06 曾有未授权路径穿越读文件 advisory。[ToolGPA](https://toolgpa.com/tools/khoj)、[ReviewRamble](https://www.reviewramble.com/github-repos/khoj)

### 4.4 优劣势

**优势**：多源索引面宽（Org-mode/Emacs 是独一份）、模型完全自由（含本地 Ollama/LM Studio/vLLM）、多客户端（浏览器/Obsidian/Emacs/桌面）、自动化简报、38.6k stars 的社区存量、AGPL 开源可自托管多用户（OAuth/OIDC/magic link）。
**劣势**：本质只读 RAG——无写回治理、无记忆生命周期/遗忘、无全局声明、不是给外部 Agent 的上下文供给层（它消费 MCP 工具而非提供个人上下文 MCP）；维护模式+云关停后安装腐烂、安全修复慢；自托管运维（Postgres+pgvector、Docker）门槛高；六客户端+手工连接器被官方自认拖垮云服务。

### 4.5 截图

![Khoj Web 对话演示（来源：GitHub README See it in action）](https://github.com/khoj-ai/khoj/raw/master/documentation/assets/img/quadratic_equation_khoj_web.gif?raw=true)

来源页：[github.com/khoj-ai/khoj](https://github.com/khoj-ai/khoj)

### 4.6 与 EchoInk 差异

- **它有我没有**：多源文档索引（PDF/Word/Notion/GitHub/Org/图片）、语义向量检索、联网研究+代码沙箱、定时简报自动化、Emacs 客户端、多用户自托管鉴权、38.6k stars 分发存量。
- **我有它没有**：双向写回与裁决、全局声明更新、记忆语义与衰减、MCP 向外部 Agent 供给个人上下文、Obsidian 内原生治理 UI、持续活跃开发（相对其维护模式）。
- **都有但做法不同**：都本地优先+Obsidian——Khoj 是外置服务器索引 vault 回答问题，EchoInk 是 vault 内插件维护记忆并供给 Agent；都免费层存在——Khoj 全免费但无人维护，EchoInk 免费层不含接入；检索 Khoj 向量语义 vs EchoInk 词法+判断。**教训**（强化旧报告）：连接器与客户端面宽是云服务死因，EchoInk 应克制摄入面、把 MCP 供给一条路做透；同时 Khoj 存量用户（Obsidian+隐私+自托管）是 EchoInk 可承接的人群，导入其索引源清单不如承接其「问笔记」需求到 get_context。

---

## 5. 横向对比（个人层四家 + EchoInk）

| 维度 | Basic Memory | Pieces | Personal AI | Khoj | EchoInk |
|---|---|---|---|---|---|
| 存储所有权 | Markdown 文件，用户拥有 | 专有设备端库 | 厂商云/模型内 | 自托管索引（源文件归用户） | Markdown 文件（隐藏目录） |
| Agent 接入 | MCP stdio+云 https/OAuth，免费本地 | MCP 本地（付费 Pro） | 无 MCP，API 历史付费 | 消费 MCP，非供给 | MCP 仅本机 PRO |
| 双向写回治理 | 直写先存后告知，locked 粗粒度 | 直写 create，无治理 | 喂入训练，人审代拟 | 无写回 | 提议收件箱+Dream 裁决 ★ |
| 全局声明更新 | 无（指令手写/插件 briefing） | 无 | 身份训进模型 | 无 | standing 版本块+bindings ★ |
| 本地优先隐私 | 本地免费全功能，云可选 | 设备端存储，云模型可选 | 云/运营商网内 | 自托管，遥测默认开 | 本地，判断依赖云端 |
| 检索 | FTS+向量+rerank+结构化 | 语义+全文（专有） | 记忆栈检索（不透明） | 向量 RAG+联网 | 纯词法+LLM 判断 |
| 价格墙 | 墙在同步/团队，接入免费 | 无免费档 $18.99 起 | 个人价不公布，销售制 | 全免费，维护模式 | 墙在接入（PRO） |
| 分发 | 5,181★、注册表/skills/官方包 | 桌面 app+PH 口碑 | 企业销售 | 38,592★ 存量 | 58★，Obsidian 目录 |

## 6. 对 EchoInk 的结论（本层证据）

1. **正面战场只有 Basic Memory**，且它 2026 年已补齐云同步、团队、scoped key、audit、agents review queue——旧报告「缺治理」判断需更新为「治理在云端付费层补、本地仍直写」。EchoInk 的窗口是**本地治理+声明编译**，不是泛泛的双向。
2. **价格墙位置是四家对照下最刺眼的自伤**：Basic Memory 接入免费、Khoj 全免费、Pieces 墙在捕获、Personal AI 退出个人——只有 EchoInk 把基础设施接入本身设墙。飞轮要转，先拆这一格。
3. **常驻形态决定品类上限**：PiecesOS/Basic Memory stdio 都不依赖笔记 app 开着；EchoInk 绑 Obsidian 进程，在「陌生 Agent 快速接入」叙事上先天输一截。
4. **可借鉴清单**：Basic Memory 的免费本地+云收费结构与对比页分发、Pieces 的每日简报回报仪式、Personal AI 的 Personal Score 溯源、Khoj 的多源问答需求承接（而非连接器堆叠）。
5. **不可借鉴**：Pieces 全时捕获、Personal AI 模型锁定、Khoj 客户端/连接器蔓延、Basic Memory 先存后告知的默认写（正是 EchoInk 裁决制的卖点，应拿实测污染案例做对比叙事）。

## 来源清单（主要）

- Basic Memory：https://www.basicmemory.com/ ；https://www.basicmemory.com/pricing ；https://github.com/basicmachines-co/basic-memory ；http://bluewhen.com/wiki/basic-memory ；https://samuellawrentz.com/blog/basic-memory-mcp-obsidian/ ；https://superintelligence-plugins.com/tools/basic-memory/ ；https://sharedbrain.fyi/articles/review-basic-memory-mcp
- Pieces：https://pieces.app/ ；https://pieces.app/pricing ；https://www.producthunt.com/products/pieces-for-developers/reviews?page=2 ；https://pieces.app/blog/inside-mcp-server-implementation ；https://tryglen.com/mcp/servers/pieces
- Personal AI：https://mentalclone.com/blog/personal-ai-pricing ；https://www.ai-twin.co.uk/personal-ai-alternatives ；https://toolspotter.co/tool/personal ；https://www.futurepedia.io/tool/personalai
- Khoj：https://github.com/khoj-ai/khoj ；https://openbotlist.com/tools/khoj/ ；https://hackerproducts.org/en/products/khoj ；https://toolgpa.com/tools/khoj

**未能核实**：Basic Memory 官网 25K+ downloads/mo、bootstrapped profitable 为自述；Pieces 年付 $169.99、MCP 工具数 30–39 为二手核查；Personal AI 官网本次抓取无可读文本，价格以独立核查交叉；三家官网产品图无直链返回，未嵌入冒充截图（Khoj 除外）。
