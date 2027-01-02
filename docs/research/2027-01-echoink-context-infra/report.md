# EchoInk 竞品与产品战略深度调研

> 日期：2027-01-02。方法：源码精读 `AKin-lvyifang/codex-echoink`（HEAD `2abf9b3`，tarball 解包精读 + GitHub 连接器核对，只读）；竞品与协议趋势用公开网页/GitHub 核查，价格与 star 数注明来源日期，查不到的明说。事实与判断分开标注。

---

## 1. 执行摘要与核心结论

### 一句话结论

**EchoInk 的愿景核心机制其实已经建成了，而且完成度超出一般插件——差距不在“有没有功能”，而在定位与分发：这套基础设施被锁在 PRO 付费墙 + 本机回环 + Obsidian 进程内 + 单 token 无身份体系里。它现在是“EchoInk 的一个 PRO 功能”，还不是“AI 时代的上下文基础设施”。** 海外没有一个产品完整做到“陌生 Agent 快速接入 + 全局声明自动更新 + 双向写回 + 治理闭环”；最接近的是 Basic Memory（Markdown+MCP+Obsidian 双向）和 Smart Connections Connect Pro（本地 vault 经 MCP 给外部 Agent + Inbox 审批写回）。EchoInk 的窗口真实存在，但最大风险不是 Mem0 们，而是 Obsidian 官方 MCP/CLI 与 Smart Connections Pro 向同一方向延伸的速度，以及自身功能面过宽稀释聚焦。

### 五个核心判断

1. **“很久没迭代”与仓库数据不符。** 【事实】EchoInk 当前 v2.10.8，CHANGELOG 有 74 个版本（2026-04-27 v0.1.0 → 2026-12-29 2.10.8），2026 年 12 月内多次发版，`src/` 约 40.8 万行 TypeScript、328 个测试文件。问题不是停滞，而是**功能蔓延**：对话、知识库、记忆、日记、财务、英文日记、PDF 精读、一人公司 Agent 团队、新闻、画廊、云同步、移动端同仓同进程。记忆基础设施的深度被生活功能的大量边角维护稀释了。

2. **愿景四件事代码里都有对应机制，且设计成熟。** 【事实】MCP server 9 个工具（`get_context` 一次接入、`get_standing_memory` 版本化常驻块、`propose_memory` 唯一写工具进收件箱、Dream 流程裁决入库）、standing 标记块写入 Agent 全局声明并靠 `standingVersion` 检测过期、dashboard 配对码 + bindings 主动把常驻块推送到各 Agent 全局文件、外部提议限流与回执状态机、秘密脱敏、不可信参考资料定位。这正是数据飞轮的闭环，且有外部记忆评测套件在测它。

3. **赛道没有标准解法，这是窗口也是风险。** 【事实】截至 2026 年 11 月不存在 agent memory 格式标准；“MCP standardises the call, not the record”——MCP 标准化调用、不标准化记录。2026-12-07 OpenAI/Microsoft/Nvidia/Notion 的 Interoperable Context 公开信承诺指令/技能/插件可携带，却**明确把记忆与个性化排除在外**。大厂愿意互通指令层、保留记忆层，第三方个人上下文基础设施的窗口因此存在，也可能被随时关上。

4. **竞品分三层，EchoInk 横跨空白区。** 记忆基础设施层（Mem0、Zep/Graphiti、Cognee、Supermemory、mcp-memory-service、Letta）卖给开发者，记忆存厂商云或自托管库，用户不拥有文件；个人上下文产品（Basic Memory、Pieces、Personal AI、Khoj、Reflect、Tana）给终端用户，只有 Basic Memory 与 Pieces 经 MCP 把上下文供给外部 Agent；Obsidian 生态内（Smart Connections、Obsidian Copilot）做 vault 内检索/聊天。**“基础设施的接入能力 + 个人产品的所有权”无人占领**，这正是 EchoInk 的位置。

5. **下一步的杠杆是开放与治理，不是再加生活功能。** 免费/开放的接入层、per-agent 身份与授权、脱离 Obsidian 进程的常驻形态（stdio/本地守护进程）、公开协议规范、记忆跨设备同步通道、持久审计——这六件事决定它能不能从 PRO 功能升级为基础设施。检索层（纯词法 bigram + LLM 判断、无 embedding）是潜在天花板，需要架构级决策。

---

## 2. EchoInk 现状（源码级）

### 2.1 仓库概览【事实，2027-01-02 查询】

| 项 | 值 |
|---|---|
| 定位 | “EchoInk Agent” Obsidian 社区插件（id `codex-echoink`，已上架社区目录）：和笔记对话、带引用从 vault 回答、Agent 整理知识库、可查看可编辑的长期记忆，自备 OpenAI 兼容 API Key |
| 版本 | 2.10.8，要求 Obsidian ≥1.11.4，非桌面专属（移动端 Beta） |
| 创建 / 最近更新 | 2026-04-27 / 2026-12-31 |
| Star / Fork / Open issues | 58 / 6 / 4 |
| 规模 | `src/` 1512 个 TS 文件约 40.8 万行（含测试约 13 万行）；`scripts/` 312 个文件；`styles.css` 2.1 MB |
| 技术栈 | TypeScript 5.8 + esbuild；React 19 + Tailwind 4 + Radix；Agent runtime 基于 Pi harness（`@earendil-works/pi-*` 0.82.1）；`@modelcontextprotocol/sdk` 1.32.2（既做 MCP client 也做 MCP server）；CodeMirror 6 |
| 商业 | 免费/PRO/Max 三档订阅（`echoink.cn/plans`）；MIT 基础版 + PRO 路径商业许可 |

关联仓库：`codex-memory-lite`（公开，15★，已收敛为 Codex Skill + AGENTS.md 片段）；`codex-cross-project-memory-kit`（公开，2★，项目记忆 + 全局记忆 + promote-global 模板包）；`echoink-web` 私有读不到，后端在 `echoink.cn`（账号/点数/云同步/DecisionClient/配套 Skill 托管）。

### 2.2 架构文字图

```
┌──────────────────────── Obsidian 插件进程 ────────────────────────┐
│ UI层: 对话侧栏(ui/codex-view) 工作台(home) 记忆星图  设置页       │
│ 装配: main.ts + plugin/bootstrap.ts + pi-production-runtime-…    │
│ Agent层: harness/pi-native (Pi runtime) ── 工具集:               │
│    memory_search/read/write · knowledge_search/read · vault读写  │
│    obsidian CLI · finance · todo · pdf · skill · MCP client      │
│ 记忆层: harness/memory                                           │
│    PersonalMemoryRepository(4427行) ── .echoink/shared-user/     │
│    DreamEngine(夜间整理/画像/二级事实)  CognitiveSystem           │
│ 知识层: knowledge-base (raw→wiki 增量整理、体检、概念图、检索)    │
│ 对外层: mcp-server (127.0.0.1 Streamable HTTP, Bearer token)     │
│ 同步层: sync/ 设备镜像(EchoInk/同步数据) + sync/cloud 云同步      │
│ 商业层: membership/ 账号·订阅·点数·DecisionClient(云端判断)       │
└──────────────┬──────────────────────────────┬────────────────────┘
        Vault 文件 (Markdown 真源)        echoink.cn 后端
        .echoink/shared-user/…           账号/点数/云同步/PRO判断
               ▲
        外部本机 Agent (Codex/Claude Code/Cursor…)
        经 MCP get_context / propose_memory 双向接入
```

数据流主线：用户对话 → Pi runtime 组装上下文（USER.md 画像 + MEMORY.md 导航 + 自动召回记忆 + 知识候选）→ 模型经工具读写 vault/记忆 → DreamEngine 后台把对话经验整理成记忆、画像与二级事实 → 外部 Agent 经 MCP 读同一套记忆/知识，并以 `propose_memory` 把新事实投回待整理收件箱 → Dream 统一裁决入库。飞轮已闭环。

### 2.3 记忆系统细节【事实】

全仓做得最深的部分（`src/harness/memory/`，核心 `personal-memory-repository.ts` 4427 行）。

**存储：文件真源，无数据库、无向量。** 全部在 vault 隐藏目录 `.echoink/shared-user/`：`USER.md`（画像投影，用户确认/系统观察两组，128KiB 上限）、`MEMORY.md`（有界导航）、`memory/{facts,views,decisions,active,episodes,secondary}/`（一条记忆一个 .md）、`.runtime/`（manifest 元数据+哈希+tombstone、派生检索索引 v3、audit.jsonl、外部提议收件箱、dream 状态）。

每条记忆是带 YAML frontmatter 的 Markdown：`schema: echoink.memory.v1`、`id`、`kind`（fact/view/decision/goal/task/open_loop/episode 七类）、`status`（current/superseded/closed）、`basis`（explicit/observed/inferred）、`content_origin`（十种来源标记）、`recall_when`/`recall_unless`（何时召回/何时不召回，独特的触发条件设计）、`scope`、`supersedes`、`related`（≤5）、`pinned`、`due/remind_at`、`revision`。写入走事务目录 + 原子写 + 备份 + 审计，有外部编辑监听与对账（Markdown 是真源，manifest 是派生）。

**检索：词法 + LLM 判断，无 embedding。** 派生索引对标题+`recall_when`（routeTokens）与正文（contentTokens）分词（英文整词、中文双字 bigram），类 BM25 的 IDF 加权打分再乘生命周期衰减；知识库侧正文词法检索 + wiki 链接图探索 + 候选集交模型判断。MCP `get_context` 的判断模式用 PRO 云端 `DecisionClient`，不可用时降级 `self_serve` 返回未判断候选。

**更新与遗忘：** 写入操作集 create / supersede（保留取代链）/ close / forget（需显式、留 tombstone+备份可恢复）/ pin（上限 10）/ profile_update，带 `expectedRevision` 乐观并发、create 幂等与重复冲突返回。淡出不删除：按 kind 设半衰期（fact/view/decision/goal 60 天、episode 45、open_loop 21、task 14），召回延长半衰期；分层 core/frequent/peripheral/faded，faded 默认不进自动召回。Dream 整理把对话经验反思成新记忆、画像候选、二级事实（置信度阈值 0.60）、记忆间关联，含纠错与对账。分层：常驻（画像+pinned）→ 导航 → 按需召回 → 二级事实 → 历史（superseded/closed/tombstone）。

### 2.4 Obsidian 集成【事实】

标准插件 API 用得很全：13+ 视图、ribbon、5 个命令、设置页（含设置搜索）、editor/file 菜单、vault/workspace 事件、状态栏。Vault 读写双通道：Obsidian API + 桌面端直连 Node fs（处理隐藏目录）。2.10.7 起可调用本机 Obsidian CLI 操作书签/移动笔记/改属性（查询直执行、修改需确认、删除需本人批准）。知识库角色化目录 raw/wiki/projects/outputs/inbox/journal/templates，支持绑定已有文件夹、已有笔记原地不动。移动端独立实现、功能子集、自标 Beta 未真机验证。

### 2.5 Agent 接入（愿景核心）【事实】

**MCP Server**（`src/mcp-server/`）：Streamable HTTP，仅监听 `127.0.0.1`，Bearer token（timingSafeEqual）、Host/Origin 防 DNS rebinding、64KB 上限、无状态、撤销即断连。**默认关闭、仅桌面端、仅 PRO 可用**。知识/记忆/回写三组独立授权开关。

9 个工具：`get_context`（一次拿任务上下文包，24KB 预算，含 standing 版本状态）、`get_standing_memory`（版本化常驻块 ≤20KB 供写入全局说明）、`get_user_profile`、`search_memory`、`read_memory`、`propose_memory`（**唯一写工具**，进收件箱不直接生效）、`explore_concept`、`search_knowledge`、`read_note`。

**陌生 Agent 接入协议**（`instructions.ts`）：生成可粘贴给任意 Agent 的接入指令——自识别客户端、写 MCP 配置、从 `echoink.cn/skills/echoink/SKILL.md` 装配套 Skill、首次 `get_standing_memory` 经用户同意后把 `<!-- echoink:standing v=… -->` 标记块写进其用户级全局说明、之后每任务 `get_context` 带 `standingVersion` 校验过期才更新。常驻块有内容哈希版本、秘密脱敏、超限 omittedIds 续取。同一端口挂 `/dashboard` 本地管理页：6 位配对码、登记各 Agent 全局说明文件路径（bindings，含安装哈希戳）、预览 diff 后由插件直接写入/更新常驻块、查看近 20 次外部读取记录。

**飞轮写侧**：`propose_memory` → 收件箱（限流 pending ≤32、5/分钟、30/天）→ Dream 裁决（语义相同 link、冲突/证据不足 needs_review、确为新增才 create，且标题/recall 条件只能从提议原文摘录防编造）→ 入库后成为所有 Agent 下次上下文。回执状态机 pending/accepted/linked/needs_review/revoked/forgotten，防重复与“遗忘后复活”。

**双向同步现状**：读实时（每次读 vault 当前状态，带 contentRevision）；写异步裁决（无即时生效、无状态查询工具）。跨设备有设备镜像同步与加密云同步（PRO 1GB/Max 5GB），但云同步范围函数拒绝以 `.` 开头的路径段，即 **`.echoink/` 记忆目录不在云同步范围内**，记忆跨端一致性通道代码里未见明确机制，存疑。

### 2.6 功能清单三栏

**已有（完整可用，有测试）**：长期记忆全生命周期；词法检索+衰减+LLM 判断召回；知识库 raw→wiki 整理/体检/概念图/带引用问答；MCP 9 工具 + standing 协议 + 接入指令生成；外部提议收件箱 + Dream 裁决（附评测套件）；dashboard 绑定管理与常驻块推送；内部 Agent 工具集；云同步/设备镜像/订阅点数；记忆星图 UI（浏览/修正/固定/忘记/导出/恢复）。

**半成品/受限**：移动端独立实现 Beta；`get_context` 智能判断依赖 PRO 云端 DecisionClient；外部写回只有 propose 一条路（不能 supersede/close/forget、不能写笔记、不能查提议状态）；单一共享 Bearer token，`agentName` 纯自报，无 per-agent 凭据/权限/配额；审计仅内存近 20 条，重启即失；Windows/Linux 原生验证未完成，Android 未验证。

**缺失（愿景需要但没有）**：远程/云端 Agent 接入（仅 127.0.0.1 + Obsidian 必须开着；无 stdio、无远程网关、无 OAuth）；免费层接入（MCP 整体 PRO 墙）；语义向量检索；多 vault/多用户/项目级 scope 对外部 Agent 的暴露（记录有 `scope` 字段但 MCP 工具无 scope 参数）；公开协议规范/SDK/版本化 API 文档（配套 Skill 托管在 echoink.cn 不在仓库）；记忆跨设备同步明确通道；事件推送/订阅（Agent 无法被通知记忆已更新）；面向其他记忆系统的导入/导出格式。

### 2.7 代码质量与技术债【事实+判断】

强项：测试 328 文件约 13 万行（占 src 近三分之一），74 个 `test:*` 脚本，CI 跑 public 检查+lint+typecheck+test+bundle 并在三操作系统验 bundle 加载；`any` 仅 2 处、ts-ignore/eslint-disable 为 0、TODO 近乎为零；安全细节扎实（路径逃逸防护、脱敏、事务恢复、tombstone、限流、撤销语义逐条注释）。

技术债：上帝文件（`settings-tab.ts` 6072 行、`message-list.ts` 5946、`personal-memory-repository.ts` 4427、`main.ts` 3317）；功能蔓延（home+ui+settings 约 10 万行 UI）；仓库臃肿（发布图占 tarball 绝大部分约 91MB，clone 成本高；`styles.css` 2.1MB）；测试基础设施自研、无覆盖率统计、测试不被类型检查覆盖；无架构/开发者/协议文档；桌面与移动双实现靠测试而非共享代码保一致；依赖面宽。

---

## 3. 竞品全景

> 数据日期 2027-01-02；价格/star 为检索到的最近公开核查值（多为 2026 年 11–12 月），来源见第 8 节。查不到的明说。

### 3.1 分类

| 类别 | 成员 | 本质 |
|---|---|---|
| 记忆基础设施层（给开发者/Agent） | Mem0、Zep/Graphiti、Cognee、Supermemory、mcp-memory-service、Letta（运行时） | API/SDK/MCP 卖给应用开发者，记忆存厂商云或自托管库，用户不拥有文件 |
| 个人上下文产品（给终端用户） | Basic Memory、Pieces、Personal AI、Khoj、Reflect、Tana、Limitless†、Mem† | 用户直接使用的记忆/笔记产品；只有 Basic Memory、Pieces 经 MCP 供给外部 Agent |
| Obsidian 生态内 | Smart Connections、Obsidian Copilot、长尾 obsidian-mcp 类 | vault 内检索/聊天，或把 vault 暴露给 Agent |

† Limitless 2025-12-05 被 Meta 收购并停服多地区、Rewind 关闭；Mem 2026-11-16 宣布关停、2027-01-15 彻底关闭。两者降为教训样本：云端 lifelog/纯云 AI 笔记的信任与存续风险，及“数据在你 vault、公司消失也不丢”的卖点价值。Mem 官方迁移指南含 Obsidian，是获客窗口。

### 3.2 逐个竞品要点

**Mem0 / OpenMemory**（基础设施，约 71k stars 2027-01-01 GitHub API；2025-10 融资 $24M）。给开发者的记忆层，add/search，SDK/REST/托管 MCP；OpenMemory 本地版已下线（2026-03 文档移除、07 代码移除），主推托管 MCP。LLM 抽取事实存向量库，`user/agent/app/run` 多级作用域可组合检索，同一 user 可被多 Agent 共同读写；图记忆仅 Platform Custom；无公开遗忘机制。开源 Apache-2.0 可自托管。2026-10 改价后 Free+Custom。借鉴：多级作用域 + “三行代码接入”的开发者叙事。

**Zep / Graphiti**（基础设施/企业，Graphiti 约 32.5–34k stars；融资查不到）。时序知识图谱：实体/关系带有效期，旧事实失效而非覆盖，可查“当时为真 vs 现在为真”；检索融合 embedding+BM25+图遍历。SDK/API、托管 Context MCP、Graphiti 参考 MCP、2026-11 新增 Agent Skills。价格 Free 10k credits/月、Flex $125/月起。借鉴：事实有效期与失效保留历史。

**Letta (MemGPT)**（Agent 运行时，约 25.6k stars；2024-09 Seed $10M）。2026 年重心转 Letta Code；经典 memory blocks 已 legacy，新默认 MemFS——每 Agent 一个 git 版本化 Markdown 记忆仓库，根文件常驻、子目录按需，后台 dreaming 巩固。记忆属于某个 Agent 而非用户全局层。Apache-2.0 本地免账户；Pro $20/月。借鉴：git 版本化审计/回滚 + sleep-time 巩固。

**Cognee**（基础设施，约 34.2k stars；2026-02 Seed $7.5M）。文档/对话/代码建成知识图谱+向量，remember/recall/improve，回答带引用；Cloud 连接器读 Slack/GitHub/Notion/Obsidian 等多为单向摄入。Apache-2.0 自托管免费，Cloud 按 token。借鉴：improve 动词、引用溯源、auto-ontology 自适应分类。

**Supermemory**（基础设施；2025-10 Seed 约 $2.6–3M）。记忆 API/MCP，2026-09 关停消费端全押开发者。事实抽取、每用户 profile、时序事实图谱+混合检索；插件覆盖 Claude Code/Cursor/Codex 全计划免费。引擎闭源（MIT 仅 SDK/插件），本地版是闭源二进制。Free $5 额度、Pro $19/月。借鉴：profile 自动维护 + 免费插件铺渠道；其闭源正是可攻击的信任点。

**Basic Memory ★最接近**（个人产品，约 5.1k stars，PyPI 约 11.3k 下载/周）。MCP 原生个人知识库：Markdown 文件为真相源（frontmatter+WikiLink 关系），本地 SQLite 索引，Obsidian 直接读写同一批文件真双向；Cloud rclone 双向同步+冲突解决；Claude Code 插件做 session-start 简报、pre-compaction 检查点。本地 AGPL-3.0 免费，Cloud 约 $19/月起。缺：全局声明/画像自动注入与治理、遗忘机制。这是 EchoInk 的地基形态，应在其上加声明治理而非另起炉灶。

**mcp-memory-service (doobidoo)**（开源自托管，star 查不到可靠值）。SQLite-vec 本地向量+FTS5 混合检索，本地 ONNX embedding 免 key；知识图谱类型边；**store→consolidate→quality-score→forget 生命周期**是少数公开做遗忘的；`X-Agent-ID` 溯源、SSE 事件通知其他 Agent 写入。Apache-2.0 免费。借鉴：遗忘生命周期 + 事件总线 + Agent 溯源。

**Khoj**（约 37k stars；Cloud 2026-04-15 关停，维护模式）。开源 AI 第二大脑，索引多源问答，无图谱、无写回/遗忘，是“读库回答”非记忆层。教训：六客户端+手工连接器拖垮云服务，EchoInk 应克制连接器、先把 MCP 一条路做透。

**Pieces**（个人产品，traction 查不到）。设备端 Long-Term Memory 每 2 秒形成记忆，跨 app 捕获成时间线+知识图谱；MCP 把历史供给 Claude/Cursor/Codex（偏供给，外部写回查不到）。记忆默认存设备。无免费档，Pro $18.99/月。借鉴：“记忆的即时回报”（每日简报/standup）钩子；全屏捕获隐私门槛高，EchoInk 用 vault 写回做轻量版。

**Personal AI**（个人产品，价格约 $40/月）。个人语言模型/数字分身，Memory Stack 训练专属小模型，每回复带 Personal Score（多少来自你的记忆栈）；云端、与自有模型绑定不可移植；2026 年重心上移企业。借鉴：Personal Score 式可解释性——声明引用溯源。

**Smart Connections ★Obsidian 内最强对手**（约 5,400 stars、约 120 万下载）。本地 embedding 语义相关笔记+Lookup，零配置；Pro 含 Smart Graph、Context Pro（发送前审阅上下文包）；**Connect Pro 经 MCP 把桌面 vault 给 ChatGPT/Claude，提议编辑先进 Inbox 审阅再批准**——关键写回治理设计。Core 免费，Pro $30/月或 $299/年；v4 起 source-available。借鉴：Inbox 审批写回 + 上下文包审阅。

**Obsidian Copilot**（8,179 stars）。vault 内 AI 聊天/Agent 面板，v4 内嵌 OpenCode/Claude Code/Codex 可读 vault 写笔记；旧向量库移除、语义搜索拆独立 app；无长期记忆/画像层。AGPL-3.0 免费，付费档 $7.99/月起。借鉴：BYOK/订阅复用降付费摩擦；教训是索引层要轻、别重复建索引。

**Reflect / Tana**（PKM 本体参照）。Reflect 双链+日历+内置 AI，2026-07 推开源本地 Markdown 的 Reflect Open——连它都在向本地文件靠拢。Tana supertag 类型化节点，桌面本地 MCP 免费全计划、外部 Agent 可搜/读/写。借鉴：日历驱动每日入口；声明条目类型化（偏好/事实/决策/约束）；本地 MCP 免费开放姿态。

**长尾信号**：maxkuminov/obsidian-mcp（2026-03，23 stars）自托管 MCP 把 vault 变 Agent 长时记忆，混合搜索+链接图+change feed+guarded atomic writes，主张“Agent 写笔记才算记住”；Enigma MCP 个人 profile 经确认发布、session 开始展示给授权 Agent，与“全局声明”高度同构。需求已被极客验证，缺产品化与治理。官方侧：Local REST API 插件 4.0 起自带 MCP、Obsidian CLI 1.12 可读写搜——平台方把“vault 给 Agent 用”变基础设施，EchoInk 须做在其上。

### 3.3 功能对比矩阵

●强 ◐部分/付费/自托管 ○无/查不到

| 竞品 | 本地优先 | MCP 接入 | 双向写回 | 图谱 | 遗忘/衰减 | 跨Agent共享 | Obsidian集成 | 开源 |
|---|---|---|---|---|---|---|---|---|
| **EchoInk（现状）** | ● | ◐PRO+本机 | ◐propose裁决 | ◐链接图 | ●衰减+tombstone | ◐单token | ●原生 | ◐MIT+PRO商业 |
| Mem0 | ◐自托管 | ●托管 | ●云端 | ◐仅Custom | ○ | ●user_id | ○ | ●Apache |
| Zep/Graphiti | ◐Graphiti | ● | ●云端 | ●时序图 | ◐失效非删除 | ● | ○ | ◐Graphiti |
| Letta | ● | ○SDK为主 | ●Agent自写 | ○ | ◐dreaming巩固 | ◐共享block | ○ | ●Apache |
| Cognee | ◐自托管 | ● | ◐摄入为主 | ● | ○ | ● | ◐连接器读 | ●Apache |
| Supermemory | ◐闭源本地版 | ● | ●云端 | ●事实图 | ○ | ● | ○ | ◐仅SDK |
| Basic Memory | ● | ● | ●文件级 | ◐wikilink | ○ | ● | ●同文件 | ●AGPL |
| mcp-memory-service | ● | ● | ●记忆库 | ●类型边 | ●巩固+遗忘 | ●Agent-ID+SSE | ○ | ●Apache |
| Khoj | ●自托管 | ○ | ○只读问答 | ○ | ○ | ○ | ◐插件 | ●AGPL |
| Pieces | ●设备端 | ● | ○偏供给 | ◐ | ◐手动删 | ●供给侧 | ○ | ○ |
| Personal AI | ○ | ○API | ◐ | ○ | ◐手动删 | ○绑自有模型 | ○ | ○ |
| Smart Connections | ● | ◐Pro Connect | ◐Inbox审批 | ◐Pro聚类 | ○ | ◐Pro | ●原生 | ◐source-available |
| Obsidian Copilot | ◐本地模型 | ○ | ●Agent写笔记 | ○ | ○ | ○ | ●原生 | ●AGPL |
| Reflect | ◐Open版 | ○ | ○ | ◐双链 | ○ | ○ | ○ | ◐Open版 |
| Tana Outliner | ○云端 | ●本地MCP免费 | ● | ●supertag | ○ | ● | ○ | ○ |

读矩阵的要点【判断】：EchoInk 在“本地优先 + 遗忘/衰减 + Obsidian 原生”三列同时强，这是独一份；短板集中在 MCP 接入的开放程度（PRO+本机）与跨 Agent 共享的身份体系。补齐这两格，矩阵上就没有对手全面压过它。

### 3.4 协议与趋势（生态位判断）

- **MCP 无 memory 原语**：记忆靠各 server 自行用 tools 实现，工具名/参数/schema 全无约定；resources 理论上适合自动注入，但 host 支持远不如 tools 统一。可靠路径只有声明文件（启动必读）+ tools（模型按声明指令主动调用）。装上 memory server ≠ Agent 会用它——是否读写取决于声明文件里的规则。**声明文件是记忆闭环的调度器**，现有 memory server 普遍把声明留给用户手写，这正是 EchoInk“更新全局声明”一环的价值。
- **AGENTS.md 已是跨工具事实标准**（OpenAI 2025-08 发布，年底转 AAIF；2026-05 二手统计 6 万+仓库采用）。Codex/Cursor/Copilot 等原生读；Claude Code v2.1.277 起无 CLAUDE.md 时回退读 AGENTS.md（有 CLAUDE.md 则默认不读，需 `@AGENTS.md` import）；Gemini CLI 需配置才读。用户级全局文件各家位置互不相同、无人读别家的，社区靠 symlink。**启动加载机制已标准化，个人上下文存放/格式/更新完全没有。**
- **各家自写记忆互不读取**：Claude Code auto memory（本地、按仓库隔离）、Codex memories（默认关）、Copilot Memory（服务端 90 天过期）、ChatGPT/Claude 内置记忆互不读取，导入都是一次性复制。实测主流记忆普遍缺过期/来源/置信度/写入者字段。
- **Context engineering 共识顺风**：Anthropic 2025-09 指南主张最小高信号 token 集、compaction、结构化笔记写到窗口外文件、just-in-time 检索。“状态写进用户拥有的文件、启动读摘要、需要时检索细节”正是大厂推荐架构。
- **2026 年重心从召回转向新鲜度与可信度**：decay/expiry/supersession/deletion 四分法；Graphiti 双时态是代表。基准 LoCoMo/LongMemEval 分数互相打架、跨厂商不可比；个人产品不该拼跑分，应测冷启动接续、写回保留率、过期误用率。
- **Obsidian 官方**：本体不内置 AI，CEO 隐私优先、“File over app”；官方 skills/CLI/headless Sync 已发布，官方 MCP 截至 2026-11 未发布、路线图进行中。纯接入层会被官方免费化，EchoInk 必须站在官方不会做的一层：跨 Agent 个人上下文语义与治理。插件全权限模型意味着写全局配置文件必须把变更预览/回滚做成核心体验。Sync 是现成跨设备通道，EchoInk 要卖语义同步/声明编译而非文件同步。

---

## 4. 差距分析：值得跟进的功能（按价值排序）

| # | 功能 | 谁有 | 为什么值得 | EchoInk 现状 |
|---|---|---|---|---|
| 1 | **免费开放的接入层** | Basic Memory 本地免费、Tana 本地 MCP 全计划免费、Supermemory 插件全免费 | 基础设施的飞轮转速由接入摩擦决定；PRO 墙把“每个 Agent 快速接入”挡在门外，陌生 Agent 不会为试用付费 | MCP 整体 PRO |
| 2 | **per-agent 身份、授权与配额** | mcp-memory-service X-Agent-ID、Smart Connections Inbox 分级 | 单 token 无身份 = 无法做 per-agent ACL、审计、撤销单个 Agent；这是信任与治理的地基 | 单共享 token，agentName 自报 |
| 3 | **脱离 Obsidian 进程的常驻形态**（stdio/本地守护进程） | Basic Memory、mcp-memory-service、Tana 本地 MCP | Obsidian 关着记忆就断，移动/网页/云端 Agent 完全接不进来；纯插件形态有天花板 | 仅 127.0.0.1 + Obsidian 开着 |
| 4 | **一键安装器/适配器**：自动探测已装 Agent、写 MCP 配置、生成/更新各自全局声明、注入读写规则 | 无人做满（Basic Memory 需逐工具配置） | 把“快速接入”从口号变产品时刻；维护 Agent 适配矩阵本身是护城河 | 有接入指令文本生成 + dashboard bindings，但靠用户粘贴/手动登记 |
| 5 | **写回治理升级**：Inbox 审批分级、提议状态查询、外部 supersede/close/forget 提议 | Smart Connections Inbox、EchoInk 已有收件箱 | 现在外部写只有 propose 且无状态回查，Agent 不知道写没写进去，飞轮反馈断裂 | propose+裁决有，状态查询/纠错类写无 |
| 6 | **事件通知**：记忆更新时通知已接入 Agent（SSE/webhook/standing 失效推送） | mcp-memory-service SSE | 现在只能下次调用靠 standingVersion 发现，常驻块旧副本无法撤销 | 无推送 |
| 7 | **持久审计与变更 feed**：谁在何时读/写了哪条记忆，可查可回滚 | obsidian-mcp change feed、Letta git 历史 | 记忆投毒与信任的生存条件；dashboard 近 20 条内存记录远远不够 | 记忆侧 audit.jsonl 有，外部访问审计不持久 |
| 8 | **记忆跨设备同步通道** | Basic Memory Cloud rclone、Obsidian Sync | `.echoink/` 被自家云同步排除，桌面记忆到不了移动端，飞轮在设备间断裂 | 通道不明/缺失 |
| 9 | **本地 embedding 语义检索**（可选、本地模型） | Smart Connections、mcp-memory-service、Basic Memory 混合检索 | 纯词法+LLM 判断在规模增长后召回与判断成本成瓶颈；且判断依赖自家云 DecisionClient 是单点 | 无 embedding |
| 10 | **作用域暴露**：全局/项目/Agent 私有 scope 进 MCP 参数与声明编译 | Mem0 多级作用域 | 记录已有 scope 字段但工具不暴露，单 vault 单画像限制多项目用户 | 字段有、工具无 |
| 11 | **声明引用溯源（Personal Score 式）**：Agent 使用记忆时标注依据条目 | Personal AI、EchoInk 已有出处片段 | 可解释性即信任，也帮用户发现过期/错误记忆 | get_context 带出处，缺使用侧标注约定 |
| 12 | **公开协议规范 + 配套 Skill 开源 + 导入导出** | Portable Memory 提案、Basic Memory 文件开放 | 第三方无法独立实现兼容客户端 = 生态长不出来；与 memory-lite/cross-project-kit 三套约定并行也应收敛 | Skill 托管 echoink.cn，仓库内无规范 |
| 13 | **每日简报/晨间确认仪式**：昨日 Agent 写回待审、今日状态摘要 | Pieces standup、Reflect 每日笔记 | 让用户感知飞轮价值的钩子，审核负担产品化 | Dream 有，面向用户的日仪式弱 |
| 14 | **冷启动导入**：从现有笔记/聊天记录生成初始画像与声明 | Unabyss 连接器、Claude 导入 | 空/未策展 vault 给不出好上下文，激活率决定生死 | 知识整理有，个人上下文冷启动弱 |

---

## 5. 差异化机会与护城河

**定位建议【判断】**：不是“Obsidian 的 AI 插件”，也不是“又一个 memory MCP”，而是**“个人上下文的编译器与守门人”**——vault 是源码，声明文件是编译产物，MCP 是运行时接口，治理（来源/取代/过期/审批）是类型系统。

**护城河构成**：
1. **治理深度已领先**：七类记忆、basis/content_origin 来源标记、recall_when 触发条件、supersede 链、tombstone、半衰期衰减、Dream 裁决、证据要求、冲突进人工核对——主流内置记忆实测普遍缺这些字段，EchoInk 已有。把这套做成公开 schema 与可视化审计界面，是向量库/云端记忆结构上给不了的信任形态。
2. **声明编译**：把 vault 身份/偏好/项目状态编译成一页纸声明并同步到所有 Agent 全局文件（控制在各 Agent 上限内、机器区与手写区共存）——目前无人产品化，与愿景严丝合缝。
3. **Agent 适配矩阵**：各 Agent 声明位置/回退规则/配置格式快速变化，长期维护这张矩阵是持续成本也是壁垒。
4. **本地文件所有权叙事**：Limitless/Mem 关停后，“数据在你 vault、公司消失也不丢、随时导出”是首页级承诺，且与 Obsidian 人群数据主权敏感天然契合。
5. **双向飞轮的完整性**：读（standing+get_context）、写（propose+裁决）、更新声明（bindings 推送）三环都在一家手里，竞品各缺一环。

**打法要点**：接入层免费开放换飞轮转速，PRO 卖治理/云同步/智能判断/远程端点；先把 MCP 一条路做透，克制连接器数量（Khoj 教训）；不与 Copilot 拼聊天界面、不与 Smart Connections 重复建索引（可考虑复用/兼容其索引或明确分工）；预设与官方 MCP 共存，始终比官方高一层。

---

## 6. 功能路线图（P0/P1/P2，约 6–8 周）

节奏按用户“每两天一个小功能、每周一个大功能”。工作量 S=≤2 天、M=约 1 周、L=2 周+。

### P0（第 1–2 周：把飞轮打开）

| 项 | 用户价值 | 工作量 | 依赖 |
|---|---|---|---|
| MCP 接入层免费开放（读+propose 免费，PRO 保留智能判断/云同步/远程） | 陌生 Agent 零门槛接入，飞轮启动 | S（改授权校验+定价文案） | 定价决策 |
| 提议状态查询工具 `get_proposal_status` + 回执完善 | Agent 知道写没写进去，飞轮反馈闭环 | S | 无 |
| 持久审计日志（外部读/写落盘，dashboard 可查） | 信任地基，投毒可追溯 | S–M | 无 |
| **大功能：per-agent 身份与授权**（每 Agent 独立 token、读写开关、配额、撤销） | 分级信任、单 Agent 可撤销 | M | 审计日志 |

### P1（第 3–5 周：接入体验与常驻）

| 项 | 用户价值 | 工作量 | 依赖 |
|---|---|---|---|
| 外部纠错类写提议（supersede/close/forget 走同一收件箱裁决） | Agent 能修正过期记忆而不只是新增 | M | per-agent 身份 |
| scope 参数进 MCP 工具（全局/项目/Agent 私有） | 多项目用户上下文不串 | S–M | 无 |
| 记忆跨设备同步通道（`.echoink/` 纳入加密云同步或明确通道） | 桌面记忆到移动端 | M | 同步层改造 |
| 每日简报：昨日写回待审 + 今日状态摘要 | 感知飞轮价值、审核仪式 | S–M | 审计/提议状态 |
| **大功能：一键安装器/适配器 v1**（探测 Claude Code/Codex/Cursor，写 MCP 配置+全局声明+读写规则，变更预览/回滚） | “快速接入”成为产品时刻 | L | per-agent 身份 |
| **大功能：本地守护进程/stdio 形态**（脱离 Obsidian 进程常驻读写 vault） | Obsidian 关着也能接，移动/云端 Agent 的前置 | L | 安装器 |

### P2（第 6–8 周：生态与天花板）

| 项 | 用户价值 | 工作量 | 依赖 |
|---|---|---|---|
| 公开协议规范 + 配套 Skill 开源 + 与 memory-lite/kit 约定收敛 | 第三方能实现兼容客户端，生态长出来 | M | 形态稳定 |
| 事件通知（SSE standing 失效/记忆更新推送） | Agent 第一时间知道声明过期 | M | 守护进程 |
| 本地 embedding 混合检索（可选开关，本地模型） | 大规模召回质量与判断成本 | L | 检索架构决策 |
| 冷启动导入（现有笔记/聊天→初始画像与声明草稿，人审后生效） | 激活率 | M | 声明编译 |
| 声明引用溯源约定（Agent 回答标注依据记忆条目） | 可解释性、发现错误记忆 | S | 协议规范 |
| 远程端点（可选，明确隐私模型） | 网页/移动 Agent 接入 | L | 守护进程+身份体系 |

每周大功能排法示例：第 1 周 per-agent 身份 → 第 2 周安装器 v1 → 第 3 周守护进程 → 第 4 周跨设备同步 → 第 5 周协议公开 → 第 6 周 embedding 混合检索；小功能每两天穿插上表 S 项。每个大功能后留观察期，避免连续大改叠加风险。

---

## 7. 风险与不建议做的事

**风险**：
1. **官方下场**：Obsidian 官方 MCP 在路线图上，skills/CLI/headless 已逐块免费化接入层。纯桥接价值会归零，必须始终比官方高一层（语义与治理），并预设兼容共存。
2. **近邻竞品**：Basic Memory（Markdown+MCP+云版）、Unabyss（个人上下文叙事+Obsidian 插件+云分发）、Smart Connections Pro（Inbox 审批+MCP）向同一方向延伸的速度。
3. **大厂关门**：大厂保留记忆层互通，若推出跨工具个人记忆或收紧第三方 MCP 权限，分发受制于人。
4. **信任与安全**：插件全权限 + 改用户全局配置文件 + 记忆投毒（恶意内容写回 vault 再被其他 Agent 当事实读入）三重考验。写回隔离、来源标注、预览/回滚、per-agent 权限是生存条件不是锦上添花。
5. **形态天花板**：纯插件覆盖不了移动/网页/云端 Agent；组合形态工程与支持成本上升。
6. **冷启动与策展**：未策展 vault 给不出好上下文；让用户先整理一周必死。
7. **功能蔓延继续**：40 万行里生活功能持续消耗发版与维护精力，基础设施叙事被稀释；58 stars 与产品深度严重不匹配，分发与叙事是当前最大短板之一。

**不建议做**：
- 不拼 LoCoMo/LongMemEval 跑分（开发者中间件指标，口径混乱）；自建冷启动接续/写回保留率/过期误用率评测并公开方法。
- 不做全屏/全时捕获（Pieces/Limitless 路线，隐私门槛与信任成本过高）。
- 不堆连接器（Khoj 教训）；先把 MCP 一条路做透。
- 不与 Copilot 正面拼聊天界面、不重复建语义索引与 Smart Connections 内耗。
- 不把记忆全塞进声明文件（全量加载耗上下文、无过期标记）；声明只放一页纸摘要+指针+读写规则。
- 写回不追求即时生效而牺牲治理；记忆产品死于污染，不死于慢。
- 不在接入层收费卡飞轮；收费点放在治理、云、智能判断与远程。

---

## 8. 来源链接清单

**EchoInk 本体**：仓库 `AKin-lvyifang/codex-echoink`（HEAD `2abf9b3`，源码精读）；`codex-memory-lite`、`codex-cross-project-memory-kit` 公开仓库；echoink-web 私有未读到。

**竞品**：
- Mem0：https://aiagentmemory.org/articles/mem0-memory/ ；https://techcrunch.com/2025/10/28/mem0-raises-24m-from-yc-peak-xv-and-basis-set-to-build-the-memory-layer-for-ai-apps/ ；https://theaiagentindex.com/agents/mem0
- Zep/Graphiti：https://exabase.io/comparison/zep-review ；https://theaiagentindex.com/agents/zep
- Letta：https://freakyjolly.com/letta-tutorial/ ；https://github.com/imtiazrayhan/agentscamp/blob/HEAD/src/content/tools/letta.md
- Cognee：https://theaiagentindex.com/agents/cognee ；https://usefulai.com/tools/cognee
- Supermemory：https://aimoahub.com/ai_tool/supermemory/ ；https://supermemory.ai/dev/pricing-old/
- Basic Memory：https://github.com/basicmachines-co/basic-memory ；https://mcpshelf.co/servers/basic-memory
- mcp-memory-service：https://github.com/doobidoo/mcp-memory-service
- Khoj：https://openbotlist.com/tools/khoj/
- Pieces：https://academy.techpresso.co/reviews/is-pieces-worth-it
- Limitless：https://limitlessalternative.com/what-happened
- Personal AI：https://toolspotter.co/tool/personal
- Smart Connections：https://techvernia.com/pages/reviews/data/obsidian-smart-connections.html ；https://toolwiseai.online/tools/obsidian-smart-connections/
- Obsidian Copilot：https://www.opensourcedrop.com/tools/logancyang/obsidian-copilot ；https://kunavo.com/guides/obsidian-copilot-api-cost
- Mem 关停：https://the64th.com/mem-pricing/
- Reflect：https://topreviewed.ai/products/reflect ；http://beingaiready.com/tools/note-taking/reflect
- Tana：https://academy.techpresso.co/reviews/is-tana-worth-it ；https://dexi.net/compare/roam-research-vs-tana
- 长尾：https://github.com/maxkuminov/obsidian-mcp ；https://rayhanson.tech/projects/enigma/
- 收录政策先例：https://raw.githubusercontent.com/lidge-jun/opencodex/HEAD/SPONSORS.md

**协议与趋势**：
- MCP 记忆生态：https://liantio.com/en/guides/mcp-memory-server/ ；https://www.agentmemorytools.com/guides/memory-mcp-server-claude-cursor
- 记忆格式无标准：https://stackness.dev/blog/agent-memory-format-standard-none-exists-what-ports-between-agents
- Interoperable Context：https://www.i-scoop.eu/interoperable-context/
- 声明文件：https://codex.danielvaughan.com/2026/05/27/agent-instruction-files-agents-md-claude-md-cross-tool-portability-codex-cli/ ；https://interfaice.dev/blog/agents-md-vs-claude-md ；https://nisai.dev/guides/agents-md-vs-claude-md ；https://agent-tune.com/guides/ai-coding-agent-rules-files-matrix
- 内置记忆：https://aq.dev/guides/coding-agent-memory-explained/ ；https://noteheld.com/guides/memory-for-claude-code-and-codex
- 工具对比：https://dev.to/zlareb1/i-built-an-agent-memory-tool-heres-how-it-compares-to-the-ones-youve-heard-of-48al ；https://zekra.dev/en/blog/ai-agent-memory-compared-mem0-zep-letta-basic-memory ；https://unabyss.com/blog/best-ai-memory-tools-individuals
- Context engineering：https://bombos.ai/en/questions/context-engineering/what-does-anthropic-say-about-context-engineering/
- 基准争议：https://theowf.org/viewtopic.php?t=7386 ；https://rohithhn.github.io/brain-site/blog/ai-memory-benchmarks-longmemeval-locomo.html ；https://www.ajayk.sh/blog/agent-memory-systems-2026/
- 遗忘/取代：https://providia.app/learn/agent-memory/forgetting-and-supersession
- Portable Memory：https://research.macpaw.com/publications/portable-memory/portable-memory.pdf
- Obsidian 生态：https://mythos.one/me/brianswichkow/9da83a ；https://unabyss.com/blog/best-ai-plugins-for-obsidian ；https://github.com/maxpetretta/zettelclaw/blob/HEAD/docs/obsidian-ai-integration-research.md
- Obsidian 定价/安全：https://fewertools.com/tools/obsidian/ ；https://asonlinesvc.dev/journal/obsidian-free-for-work-plain-files-plugin-setting

**未能核实**：MCP 2026-07-28 规范修订仅二手转述；AGENTS.md 采用量、插件下载量、部分 star/价格为二手统计只宜作量级参考；Obsidian 插件审核细则未核官方原文；echoink-web 后端、Obsidian 插件下载量、测试覆盖率、记忆跨设备同步实际通道、DecisionClient 云端实现未核实。
