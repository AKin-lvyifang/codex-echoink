# EchoInk 竞品格局深度调研

> 日期：2027-01-02。方法：公开网页/GitHub/论坛核查，价格与 star 注明查询日期；用户评价短引文附来源链接与大致日期，找不到明说；截图优先官网/README 直链，找不到注明。EchoInk 现状以源码精读报告 report.md 为准。事实与判断分开。

## 0. 格局总览

```
个人上下文 / Agent 记忆赛道
├─ 记忆基础设施层（卖给开发者，记忆主人不是客户）
│   Mem0 · Zep/Graphiti · Cognee · Supermemory · Letta
│   判断：Supermemory 在个人编程 Agent 场景势头最值得盯；全层基准跑分不可信，接入免费是共识。
├─ 个人上下文产品（卖给终端用户）
│   Basic Memory ★正面战场 · Pieces · Personal AI（个人层基本退出）· Khoj（维护模式）
│   判断：Basic Memory 以免费接入+文件可见赢得心智，但治理在云端付费层补、本地直写无隔离。
└─ Obsidian 生态内（vault 是入口）
    Smart Connections ★最强对手 · Obsidian Copilot · Unabyss · Enigma · obsidian-mcp 长尾
    判断：免费核心先行者赢分发；Smart 从审阅侧、Copilot 从队友记忆侧向记忆层逼近。
EchoInk 位置：基础设施的接入能力 + 个人产品的文件所有权 + 事实治理，三者同体，目前无人完整占领；
但 MCP 整体 PRO 墙 + 绑 Obsidian 进程 + 单 token，让它在每一层的对比里都先输接入摩擦。
```

**一句话**：竞品赢在接入与分发，EchoInk 赢在治理与所有权；用户先感知前者、后感知后者，所以必须先补接入，再讲治理。

---


---

## 横向对比矩阵（全层 + EchoInk）

●强 ◐部分/付费/自托管 ○无/查不到（2027-01-02 核查）

| 产品 | 层 | 本地文件所有权 | MCP接入 | 双向写回 | 写回治理 | 全局声明更新 | 遗忘/衰减 | 语义检索 | 接入免费 | 分发信号 |
|---|---|---|---|---|---|---|---|---|---|---|
| **EchoInk** | 跨层 | ●Markdown真源 | ◐PRO+本机回环 | ◐propose裁决 | ●Dream+收件箱 | ●standing块 | ●半衰期+tombstone | ○纯词法 | ○PRO墙 | 58 stars |
| Mem0 | 基础设施 | ○云/自托管库 | ●托管 | ●云端直写 | ○ | ○ | ○ | ●向量 | ●免费层 | ~71k stars |
| Zep/Graphiti | 基础设施 | ◐Graphiti自托管 | ● | ● | ◐事实失效 | ○ | ◐失效保留 | ●图+向量 | ●免费层 | ~34k stars |
| Cognee | 基础设施 | ◐自托管 | ● | ◐摄入为主 | ○ | ○ | ○ | ●图+向量 | ●自托管免费 | ~34k stars |
| Supermemory | 基础设施 | ○闭源引擎 | ● | ●云端直写 | ○ | ○profile近似 | ○ | ●混合 | ●插件全免费 | ~32k stars |
| Letta | 基础设施/运行时 | ◐git Markdown | ○SDK为主 | ●Agent自写 | ◐dreaming | ○ | ◐巩固 | ◐ | ●本地免账户 | ~26k stars |
| Basic Memory | 个人产品 | ●Markdown真源 | ●stdio+云OAuth | ●文件直写 | ◐云端review queue | ○ | ○ | ●FTS+向量+rerank | ●本地免费 | 5,181 stars |
| Pieces | 个人产品 | ◐设备专有库 | ● | ◐直写无治理 | ○ | ○ | ◐手动删 | ● | ○无免费档 | PH 4.7/35 |
| Personal AI | 个人产品 | ○云绑模型 | ○ | ◐ | ◐可检视 | ○ | ◐手动删 | ● | ○个人层退出 | 企业定制 |
| Khoj | 个人产品 | ●自托管 | ○ | ○只读 | ○ | ○ | ○ | ● | ●AGPL免费 | 38,592 stars |
| Smart Connections | Obsidian | ●vault本地 | ◐Pro Connect | ◐Inbox审批 | ●逐条人审 | ○ | ○ | ●本地embedding | ●Core免费 | ~131万下载 |
| Obsidian Copilot | Obsidian | ●vault本地 | ○ | ●Agent直写 | ○曾有覆盖事故 | ○ | ○ | ◐Miyo索引 | ●免费BYOK | 8,179 stars |

读表要点：EchoInk 在「文件所有权+写回治理+全局声明+遗忘」四列同时强，全表独一份；短板集中在「接入免费、语义检索、分发」三列。补齐接入列，矩阵上没有对手全面压过它。

---

## 差异到底是什么

### 与记忆基础设施层的本质差异
它们卖记忆能力给开发者，终端用户不是客户、也不拥有文件；记忆是数据库里的向量/图节点，抽取丢细节、旧事实不退场是全层用户抱怨。EchoInk 卖给本人，记忆是 vault 里的 Markdown，人可读可改可带走。**真护城河**：所有权+治理语义。**自我感动**：以为治理深度能抵消接入摩擦——开发者选 Mem0/Supermemory 是因为三行代码+免费插件，不是因为跑分；EchoInk 要抄的是漏斗，不是架构。基准跑分全层不可信（Mem0↔Zep 互指、Supermemory 自承 stunt），不要参战。

### 与个人上下文产品的本质差异
Basic Memory 是正面战场：同为 Markdown+MCP+Obsidian，它赢在免费一条命令接入、stdio 独立进程、云端手机可达、混合检索；EchoInk 赢在 standing 全局声明编译、propose+Dream 裁决、七类语义/衰减/supersede。它的本地直写已有真实事故（自动改 frontmatter、存入未言明的推断、删笔记残留），这正是 EchoInk 治理叙事的活证据。Pieces 证明「每日简报」式即时回报能卖钱，全时捕获则带来 CPU/隐私负评。Personal AI 证明模型锁定会被 MCP 生态绕过。Khoj 证明只读 RAG+连接器堆砌会死。**用户为什么不选 EchoInk**：接入要先付费、Obsidian 必须开着、检索纯词法。**为什么会选**：怕记忆被污染、要跨 Agent 一致声明、要文件主权。

### 与 Obsidian 生态的本质差异
Smart Connections 审的是**笔记编辑**（每条人审、直写可绕过、无 Undo），EchoInk 裁的是**记忆事实**（自动裁决+冲突人工+强制隔离）；它无事实语义、无 standing 声明，但正用 Inbox 历史向记忆层延伸。Copilot 是 vault 内聊天+队友记忆，无用户全局声明与提议治理，且有直写覆盖事故。本层赢家全是免费核心先行。**真护城河**：事实治理+跨 Agent 声明自动更新，本层仍是真空。**自我感动**：58 stars 对 131 万下载，深度不等于分发；用户在插件市场先看到的是 Smart/Copilot。

### 哪些差异是真护城河、哪些是自我感动
- 真护城河：standing 声明编译与过期检测、propose+Dream 治理闭环、来源/supersede/衰减/tombstone 语义、文件真源所有权、一键安装器若做满的适配矩阵。
- 自我感动：功能数量（40 万行含大量生活功能）、治理字段多但用户感知不到、PRO 墙当商业模式而非飞轮刹车、纯词法检索的「够用」假设、以为深度会自动带来分发。

---

## 从用户评价提炼的需求信号与 5 个机会点

全层用户反复抱怨：抽取丢细节、旧事实不退场、写入慢/贵、调参吃时间、直写污染文件、删不干净、价格墙与许可突变、记忆浑浊。反复渴望：免费试接入、文件可见可控、跨工具同一份记忆、写回可审可撤销、即时回报（简报）。

EchoInk 可借力的 5 个机会：
1. **免费开放接入层**：读+propose 免费，PRO 卖治理/云/远程——对齐全层共识，打开飞轮。
2. **「不污染」叙事产品化**：用 Basic Memory/Copilot 的直写事故做对照，把 propose+Dream+审计做成可视化卖点（谁写了什么、为何入库、可回滚）。
3. **一键安装器**：探测 Agent、写 MCP 配置+全局声明+读写规则，无人做满，是「快速接入」的产品时刻。
4. **每日简报仪式**：昨日写回待审+今日状态，借 Pieces 的即时回报、避开全时捕获。
5. **过期与纠错一等公民**：外部 supersede/close/forget 提议+状态查询，直击「旧事实不退场」这一全层第一抱怨。

---

## 附：分层深挖全文

以下为三层调研原文（含每竞品定位/价格、真实场景、用户评价、优劣势、截图、逐项差异与来源清单）。


# 第一层：记忆基础设施

# EchoInk 竞品深挖：记忆基础设施层

> 查询日期：2027-01-02。对象：Mem0、Zep/Graphiti、Cognee、Supermemory、Letta。方法：官网定价页/GitHub README 原页核实（star 为 2027-01-02 当日 GitHub 页面读数）；用户评价来自 Reddit/HN/GitHub issues/第三方汇总站对公开帖的逐字摘录，正负面并列，短引文转述或短英文原句，附来源与大致日期。官方宣称与用户/第三方实测分开标注；查不到的明说，不用营销文案冒充评价。
>
> EchoInk 基线（任务给定源码结论）：Obsidian 插件；MCP server 9 工具（`get_context`、`get_standing_memory` 版本化常驻块、`propose_memory` 唯一写工具进收件箱、Dream 裁决）；standing 标记块写进 Agent 全局声明；文件真源 Markdown、无向量；七类记忆+来源标记+supersede/tombstone/半衰期衰减；MCP 整体 PRO 付费墙；仅 127.0.0.1 且 Obsidian 须开着；单 token 无 per-agent 身份；纯词法检索；58 stars。

## 0. 本层共性结论（先读）

1. **五家全部卖给开发者/企业，不是卖给记忆的主人。** 记忆的“用户”是应用的终端用户（`user_id`/namespace），付费与控制权在应用开发者手里。EchoInk 是唯一以记忆主人本人为客户、文件归主人所有的形态——这是结构性差异，不是功能差异。
2. **接入摩擦已被打到极低，且免费层普遍存在。** Mem0 免费层+托管 MCP、Supermemory 插件全计划免费、Cognee 自托管免费+Cloud $0 起、Letta 本地 Apache-2.0 免账户、Zep Free 10k credits。EchoInk 的 MCP 整体 PRO 墙在本层是反常的：竞品把接入当获客漏斗，EchoInk 把接入当收费点。
3. **基准跑分全层不可信，已成公开争议。** Mem0↔Zep LoCoMo 互指对方配置错误（同一 Zep 被报出 58.44%–84% 四个分数）；Mem0 自报 LongMemEval 94.4 vs 独立论文 49.0；Supermemory ~99% 被自承为 stunt、97% 实为 Recall@20。结论：本层没有可跨厂商比较的分数，EchoInk 不应参战，应测自己的冷启动接续/写回保留/过期误用。
4. **真实用户抱怨高度一致：抽取丢细节、旧事实不退场、写入慢且贵、调参吃时间。** 这正是 EchoInk 治理设计（来源标记、supersede、衰减、收件箱裁决）对症的痛点——但竞品用户是开发者，他们的解法是换库或自研；EchoInk 用户是个人，解法只能是产品内治理。
5. **没有一家做“全局声明更新”。** 五家都是运行时检索（search/profile/context 调用），没有一家把常驻块写进 Agent 的全局声明文件并做版本失效管理。Letta 的 MemFS 根文件常驻最接近，但那是自家 Agent 的系统提示，不是第三方 Agent 的声明。EchoInk 的 standing 机制在本层无对应物。
6. **分发量级差 400–1200 倍。** star（2027-01-02）：Mem0 71,281 / Cognee 34,364 / Graphiti 34,103 / Supermemory 32,403 / Letta 25,885 / EchoInk 58。差距主要来自开发者漏斗（SDK+免费层+插件矩阵），不是产品深度。

---

## 1. Mem0

### 1.1 定位 / 用户 / 商业模式

- **一句话定位**：给 AI 应用开发者的即插即用记忆层——LLM 从对话抽取事实、存向量库、按 `user/agent/app/run` 多级作用域检索，`add/search` 两动词接入。
- **目标用户**：做个性化助手/客服/教育/医疗应用的开发者与产品团队；终端用户是被记忆的对象，不是客户。
- **商业模式/价格**（官网核实，2027-01-02）：[mem0.ai/pricing](https://mem0.ai/pricing) 现只挂两档——**Free**（无限终端用户；前 30 天 10,000 adds + 1,000 retrievals/月含模型调用，自带 LLM key 后 50,000 adds + 10,000 retrievals/月，超限按量计费可设月上限）与 **Custom**（图记忆、用户画像、Dream 巩固、高级分析、SSO/审计/SLA/on-prem 全在此档，价格不公开、需谈判）。注意官网 FAQ 仍残留旧档文案（Hobby/Starter $19/Pro $249），与主表不一致，属官网自身未清理。开源版 Apache-2.0 自托管免费。GitHub 71,281 stars（2027-01-02）；2025-10 融资 $24M（既有报告，已核 TechCrunch）。

### 1.2 核心使用场景（真实案例）

1. **教育个性化**：RevisionDojo 考试辅导记住每名学生的强弱项与学习风格，跨会话接续（官网客户故事）；OpenNote 以记忆检索替代全量历史注入，宣称 token 成本降 40%（官网宣称，未独立核实）。
2. **健康/康复陪伴**：Sunflower 康复支持应用记住用户旅程、触发因素与支持偏好，宣称扩展到 80,000 用户（官网宣称）。
3. **客服/销售 Agent**：记住历史工单与客户上下文，避免重复询问（官网 use case 页，属场景宣称而非具名案例）。

来源：[mem0.ai/llms-full.txt](https://mem0.ai/llms-full.txt) 客户故事索引（2027-01-02 读取）；第三方核查称 21 家具名公司中仅 2 家有公开案例/引言确认（[usedby.ai](https://www.usedby.ai/tools/mem0)，2026-12-23 核查）——logo 墙与可核实案例之间有落差。

### 1.3 真实用户评价

**正面：**
- “working very well…不用担心 /new 后全忘”——Reddit 用户装本地版后的评价（2026-03，[Useful AI 汇总](http://usefulai.com/tools/mem0/reviews) 摘录，2026-12-23 更新）。
- 生态与集成广度被反复肯定：Reddit 200 条提及中 44% 正面，赞点集中在集成数量与社区规模（[trustmebro 汇总](https://www.trustmebro.reviews/p/mem0-2e8888d2?list=x5l6b5ef&i=20)，样本至 2026-09）。

**负面：**
- “97.8% junk”——用户生产跑 32 天后 10,134 条记忆仅 224 条可用（GitHub 摘录，[Useful AI](http://usefulai.com/tools/mem0/reviews)）。
- “searching was terrible”——写入容易、找回困难（Reddit 摘录，同上）。
- 精确细节在抽取中丢失（PR 编号类），自测 60% vs 可搜索笔记 76–78%（Reddit 摘录，同上）。
- 成本：有用户称 $250/月“mostly paying for storage and retrieval”，后以约 750 行自研代码替代（Reddit/LinkedIn 摘录，同上）；独立基准称其比全量长上下文贵 14–77 倍、事实召回低约 30%（Reddit r/LocalLLaMA，2025-11，[trustmebro Zep 页转引](https://www.trustmebro.reviews/p/zep-d085aeb0?list=4mil0wft&i=37)）。
- 汇总口径：38 条独立评价中 21% 正面、42% 混合、37% 负面（Useful AI，2026-12-23）——本层口碑最分化的一家。

**官方宣称 vs 实测（基准争议）：** 官方 README（2027-01-02 读）宣称 2026-04 新算法 LoCoMo 92.5、LongMemEval 94.4，并自注“分数反映托管平台专有优化，开源 SDK 不保证同分”。第三方梳理：独立论文（arXiv 2603.04814，2026-03）同基准测得 49.0，差距来自版本与配置（[dev.to 梳理](https://dev.to/lcanady/mem0-says-944-a-research-paper-says-49-whos-right-53hc)，2026-12）。2025 年 Mem0 论文把 Zep 报为 65.99%，Zep 回击称配置错误、自测 75.14%（[KoalaFix 梳理](https://www.koalafix.com/docs/research/why-locomo-scores-disagree)）。**结论：Mem0 的分数只能当营销材料读。**

### 1.4 优劣势（基于证据）

- **优**：接入最快（SDK/REST/托管 MCP/CLI/插件矩阵齐全）；多级作用域是本层最成熟的隔离模型；开源可自托管；社区与集成生态最大。
- **劣**：抽取式记忆的固有病——丢细节、存垃圾、旧事实与新事实并存（2026 新算法改 ADD-only 只增不改，冲突靠检索时排序，治理外包给模型）；图记忆/画像/Dream 全锁 Custom 谈判档，免费层与生产能力之间无自助付费阶梯；基准信誉受损；无公开遗忘/衰减机制。

### 1.5 截图

GitHub README 头图为品牌图、其余为徽章，browser.open 的 Images 脚注未给出稳定产品截图直链（2027-01-02 核查）。产品页：[github.com/mem0ai/mem0](https://github.com/mem0ai/mem0) / [mem0.ai](https://mem0.ai/pricing)。

### 1.6 与 EchoInk 差异

| 维度 | Mem0 | EchoInk |
|---|---|---|
| 它有我没有 | 语义向量+BM25+实体链接混合检索；多租户作用域（user/agent/app/run）；托管 MCP 远程接入；插件/SDK 分发矩阵；71k stars 漏斗 | — |
| 我有它没有 | — | 文件真源归用户所有、可读可改；七类记忆+来源标记；supersede/tombstone/半衰期衰减；写回进收件箱经 Dream 裁决（Mem0 写即生效、无人审）；standing 全局声明更新 |
| 都有但做法不同 | 记忆更新：ADD-only 累积、检索时消歧 | supersede 链显式取代、旧版保留可追溯 |
| 存储所有权 | 厂商云或自托管向量库，记忆是抽取后的事实条目，原话不保留为主形态 | Markdown 原文即真源，Obsidian 里直接编辑 |
| Agent 接入 | 远程托管 MCP + API key，任意地点 | 仅 127.0.0.1、Obsidian 须开着、单 token |
| 双向写回治理 | 无治理：add 直接入库，质量靠抽取模型 | propose→收件箱→裁决，限流+回执+防复活 |
| 全局声明更新 | 无（运行时 search 注入） | standing 版本化标记块+过期检测 |
| 本地优先/隐私 | 自托管可选；云版数据在厂商（2026-12 曾报未授权访问事件，见 ai.info 汇总，[来源](http://ai.info/tools/mem0)，未独立核实细节） | 本地文件默认不出机 |
| 检索 | 语义混合检索强 | 纯词法 bigram+LLM 判断 |
| 价格墙 | 接入免费，图/画像/Dream 锁谈判档 | 接入本身 PRO 墙——与 Mem0 漏斗逻辑正相反 |
| 分发 | 开发者 SDK+插件+免费层 | Obsidian 插件目录，58 stars |

**借鉴**：多级作用域进 MCP 参数；“免费接入、治理收费”的漏斗顺序。**攻击点**：抽取丢细节+旧事实不退场，正是 EchoInk 来源标记与 supersede 的卖点素材。

---

## 2. Zep / Graphiti

### 2.1 定位 / 用户 / 商业模式

- **一句话定位**：企业级时序上下文图谱——事实带有效期（valid_at/invalid_at），旧事实失效而非覆盖，可查“当时为真 vs 现在为真”；Graphiti 是其开源引擎，Zep 是托管+治理的商业层。
- **目标用户**：企业 Agent 团队（医疗、金融、客服等事实频繁变更且需审计的场景）；Graphiti 面向愿自运维图数据库的开发者。
- **商业模式/价格**（官网核实，2027-01-02）：[getzep.com/pricing](https://www.getzep.com/pricing/)——**Free** 10,000 credits/月（1 credit=每 Episode ≤350 字节，检索/存储/用户不计费）；**Flex $125/月**（50k credits、5 项目、5 个 Context MCP 席位）；**Flex Plus $375/月**（200k credits、webhooks、自定义抽取）；**Enterprise 定制**（BYOC/BYOK、SOC 2 Type II、HIPAA BAA、SSO/SCIM、审计日志）。Graphiti Apache-2.0 免费自托管（需自备 Neo4j/FalkorDB/Neptune+LLM），34,103 stars（2027-01-02）。融资额未查到可靠公开数字，明说查不到。旧自托管 Community Edition 已于 2025-04 停维。

### 2.2 核心使用场景

1. **医疗健康 Agent**：官网定价页客户墙含 Twin Health、Thrive AI Health、Praktika.ai（2027-01-02 读）——患者状态随时间变化、需时序事实的典型场景（logo 为官方宣称，案例细节未公开核实）。
2. **企业多源上下文统一**：把聊天、CRM、文档、业务事件汇入同一治理图谱供多 Agent 共用（官方定位；第三方企业档案称客户含 Samsung、Zscaler，[akta.pro](https://akta.pro/company-profiles/0000jnm/zep-ai)，2026-12，未独立核实）。
3. **开发者自建时序图**：Graphiti 被用作长时记忆图层，Reddit 用户称“works extremely well…for long term memories”（[Useful AI Zep 汇总](https://usefulai.com/tools/zep/reviews) 摘录）。

### 2.3 真实用户评价

**正面：**
- “immediately started solving problems”——Reddit 用户对比其他方案后的评价（2025-12，同上）。
- “about as rad a KG as you can ask”——Reddit 对 Graphiti 的评价（2025-08，同上）。
- 汇总：29 条独立评价 52% 正面、34% 混合、14% 负面，赞点集中在“事实随时间变化”的处理（Useful AI，2026-12-23）。

**负面：**
- “retrieval…50 seconds minimum”——Reddit 用户报检索极慢（2026-02，同上）。
- 全本地部署“days of fixes”、抽取延迟 70–350 秒需异步隐藏（Reddit 摘录，同上）。
- 写入成本：ThoughtWorks 提醒“per-write LLM extraction costs”（同上转引）；独立基准称 Mem0 与 Zep 均比长上下文贵 14–77 倍、召回低约 30%（r/LocalLLaMA 2025-11 / r/LLMDevs 2026-01，[trustmebro](https://www.trustmebro.reviews/p/zep-d085aeb0?list=4mil0wft&i=37)）。
- GitHub 实测问题（2026-12）：单实体数值事实（如“Q2 margin 14.6%”）抽不出边、默认检索查不到，20 场景评测 0/10 命中（[graphiti#2358](https://github.com/getzep/graphiti/issues/2358)，2026-12-19）；大图搜索成本随图规模膨胀、实体消歧不确定导致节点分叉（生产 fork 复盘，[graphiti-redux](https://git.mitgai.net/Netgear/graphiti-redux)，2026-12 前后）；REST 层 202 接受但不落库的已知投诉（[bigiron.cc 复现](https://www.bigiron.cc/guides/graphiti-accepts-messages-but-stores-nothing)，2026-11-25）。

**官方宣称 vs 实测：** Zep 自报 LoCoMo 75.14%（纠正 Mem0 配置后）vs Mem0 报的 65.99%，且 Zep 自己指出 LoCoMo 对话短到可整段塞进窗口、全量上下文基线约 73% 反超所有记忆层（[KoalaFix](https://www.koalafix.com/docs/research/why-locomo-scores-disagree)）。时序建模是真差异化，但抽取质量（数值事实丢失、误失效）是实测短板：有开源 issue 记录宽泛失效扫描误退约 41% 事实（第三方 2026-12-21 核查转引，[axorail](https://axorail.com/best/best-ai-agent-memory-systems/)）。

### 2.4 优劣势

- **优**：双时态事实模型本层最严谨（有效期+溯源到 episode）；混合检索（语义+BM25+图遍历）读路径快；企业治理齐全（SOC2/HIPAA/BYOC/审计）；Graphiti 开源可自托管。
- **劣**：贵（$125/月起步、无个人档）；写入多段 LLM 抽取慢且贵；自托管运维重（图库+抽取+租户全自建）；抽取漏数值事实、误失效；个人用户完全不在目标内。

### 2.5 截图

Graphiti README 的时序演示图在 browser.open 脚注中为带签名的 private-user-images 链接（会过期，不宜嵌入）；官网定价页图片为客户 logo 与装饰画。注明来源页：[github.com/getzep/graphiti](https://github.com/getzep/graphiti)（README 含 “Graphiti temporal walkthrough” 图）/ [getzep.com/pricing](https://www.getzep.com/pricing/)。

### 2.6 与 EchoInk 差异

| 维度 | Zep/Graphiti | EchoInk |
|---|---|---|
| 它有我没有 | 双时态有效期+历史时点查询；图遍历检索；企业治理（SSO/审计/BYOC）；托管 Context MCP 远程席位；Agent Skills | — |
| 我有它没有 | — | 个人文件所有权；声明文件更新；写回人审裁决；衰减遗忘（Zep 是失效保留、无衰减）；Obsidian 原生 |
| 都有但做法不同 | 旧事实处理：invalid_at 失效、图上保留 | supersede 链+tombstone+半衰期淡出，文件层可读 |
| 存储所有权 | 厂商图库（Konig）或自托管图库，原始 episode 保留溯源 | Markdown 真源，用户可直接改 |
| Agent 接入 | 托管 MCP（按席位计费）+SDK | 本机 MCP、单 token、PRO 墙 |
| 双向写回治理 | episode 摄入即抽取入图，无人审；治理在企业权限层 | propose 收件箱+Dream 裁决，治理在记忆内容层 |
| 全局声明更新 | 无 | standing 标记块 |
| 本地优先/隐私 | BYOC 可进企业 VPC；个人本地需自运维 Graphiti 全栈 | 本地优先开箱即用 |
| 检索 | 语义+BM25+图遍历 | 纯词法+LLM 判断 |
| 价格墙 | Free 试用→$125/月企业价，个人被价格筛掉 | PRO 个人订阅价，但接入本身收费 |
| 分发 | 企业销售+开源引擎漏斗 | 插件目录 |

**借鉴**：事实有效期字段（EchoInk 可在 frontmatter 加 valid_from/valid_until 与 supersede 互补）；溯源到原始 episode 的纪律（EchoInk 已有来源标记，可强化到原文锚点）。

---

## 3. Cognee

### 3.1 定位 / 用户 / 商业模式

- **一句话定位**：开源 AI 记忆平台——把文档/代码/对话建成知识图谱+向量混合记忆，`remember/recall/improve/forget` 四动词，回答带引用，主打 Company Brain（公司大脑）。
- **目标用户**：要把企业文档与会话沉淀为共享图谱记忆的团队与开发者；也有个人开发者用其 Claude Code/Codex 插件做跨会话记忆。
- **商业模式/价格**（官网文档核实，2027-01-02）：开源 Apache-2.0 自托管免费；Cloud 按 token 计量——[docs.cognee.ai 计费页](https://docs.cognee.ai/cognee-cloud/functionality/account-and-billing)：$0.10/1M tokens、新 workspace 送 $10 额度、首个 workspace 免费、额外 workspace $5/月、Premium Ontology $99/月。第三方 2026-12-23 核官网定价页：Standard $0/月、Premium $99/月、Business $499/月（[usefulai](https://usefulai.com/tools/cognee)）。GitHub 34,364 stars（2027-01-02）；2026-02 Seed $7.5M（既有报告）。

### 3.2 核心使用场景

1. **教育研究助手**：University of Wyoming 特殊教育教师助手，PDF 转带引用证据图，官方称首个记忆系统 30 天上线（[cognee.ai/customers](https://www.cognee.ai/customers)，2027-01-02 读，官方案例）。
2. **学习者关系图**：Knowunity 对 40,000 名学生做邻近/需求连接 POC，官方称 2 天完成（同上，官方宣称）。
3. **企业知识/合规**：Bayer 临床前文献研究 Agent；法律团队跨数千合同追踪上下文（[cognee.ai/ai-memory-use-cases](https://www.cognee.ai/ai-memory-use-cases)，官方汇总，多为匿名/NDA 案例，独立核实有限）；个人侧：Claude Code/Codex 插件把会话教训蒸馏回图谱、下次会话注入（README，2027-01-02 读）。

### 3.3 真实用户评价

**正面：**
- “I prefer Cognee…after trying mem0 and Graphiti”——Reddit（[Useful AI Cognee 汇总](https://usefulai.com/tools/cognee/reviews)，2026-12-23 更新）。
- “quite enjoying myself using cognee as an external memory”——Reddit（同上）。
- 自建图谱逻辑/检索方式的自由度被称赞；30 题测试全命中（第三方测试转引，同上）。汇总：Reddit/HN 31 名用户 61% 认可，赞功能与可靠性（[SI Plugins](https://superintelligence-plugins.com/tools/cognee/)，2026-12-31 核查）。

**负面：**
- “kept failing in weird ways”——索引全部对话反复失败（Reddit，2026-09，同上）。
- “building just 100 facts took over 3 minutes”；“document ingestion is very slow”（HN/Reddit 摘录，[SI Plugins](https://superintelligence-plugins.com/tools/cognee/)）。
- “not production ready code…fix 10 things myself”——Docker 干净安装需自修十处（Reddit，2025-02，Useful AI 摘录）；700K PDF 上传一小时仍未处理完（Reddit，2026-11，同上）。
- 生产问题清单（GitHub issues 审计，2026-04 前后）：关系库 9 天涨到 28GB 无淘汰、日志 3 天 22GB、cognify 慢到“40+ hours to process our initial data”、本体约束不强制产生重复关系变体（[kairos-ai 审计](https://github.com/0xyush/kairos-ai/blob/HEAD/docs/research/08-cognee-faults.md)）。
- 汇总口径分化：17 条独立评价 53% 正面/24% 混合/24% 负面，共识是“跑起来后答得深，跑起来最难”（Useful AI，2026-12-23）。

**官方宣称 vs 实测：** 官方称 500+ 公司生产使用（[company-brain 页](https://www.cognee.ai/company-brain)），但第三方核查指出具名客户无独立付费证据、多为官方案例页自述（[aiolum](https://aiolum.com/story/cognee/)，2026-11）。README 称无 key 时本地小模型（GLiNER）也可跑，但自注为 demo 级、生产精度需联系厂商——本地免费路径的上限写在自家文档里。

### 3.4 优劣势

- **优**：文档→图谱是本层最强项（多源连接器、引用溯源、auto-ontology）；四动词 API 干净，`improve` 把会话教训蒸馏回永久记忆与 EchoInk Dream 同构；开源自托管完整、Cloud 计量便宜；COGX 交换格式可导入 Mem0/Letta/Zep 记忆（README）。
- **劣**：摄入慢、调参重、文档跟不上开发速度；图谱质量不稳定（重复边、本体不强制、冲突节点删除后留孤儿，[axorail 转引 issue](https://axorail.com/best/best-ai-agent-memory-systems/)）；运维面宽（图库+向量库+关系库）；个人场景过重。

### 3.5 截图

![Cognee 官方演示视频封面（来源：github.com/topoteretes/cognee README）](https://camo.githubusercontent.com/492d8e1f03a8feb3634aa6ae8239e0eac1dc71ec114390f5fe567a048874bb03/68747470733a2f2f696d672e796f75747562652e636f6d2f76692f38686d71533259355256512f6d617872657364656661756c742e6a7067)

来源页：[github.com/topoteretes/cognee](https://github.com/topoteretes/cognee)（README 另有 Claude Code 插件冲突提示截图与架构图，browser.open 脚注未给稳定直链）。

### 3.6 与 EchoInk 差异

| 维度 | Cognee | EchoInk |
|---|---|---|
| 它有我没有 | 文档/代码图谱化+引用；多源连接器（Slack/Notion/GitHub 等）；auto-ontology；语义混合检索；COGX 跨系统导入；Cloud 远程 MCP | — |
| 我有它没有 | — | 个人声明更新；写回裁决治理（Cognee 摄入即入图，冲突靠 FactConflict 节点事后标记）；衰减遗忘（Cognee forget 是删数据集）；文件真源可读可改；零运维 |
| 都有但做法不同 | 会话蒸馏：improve 把 session 教训写回图谱 | Dream 把对话+外部提议裁决入库——同构，但 EchoInk 有人审/冲突进核对，Cognee 自动 |
| 存储所有权 | 自托管图库/向量库或厂商 Cloud，记忆是图节点 | Markdown 文件 |
| Agent 接入 | 插件（Claude Code/Codex）+MCP+SDK，远程可用 | 本机 MCP、PRO 墙 |
| 双向写回治理 | Agent 写回自动入图，治理靠权限与冲突节点 | propose 收件箱裁决 |
| 全局声明更新 | 无（插件在会话开始注入检索结果） | standing 标记块 |
| 本地优先/隐私 | 自托管可全本地但运维重；无 key 本地模型为 demo 级 | 本地文件、Obsidian 内运行 |
| 检索 | 向量+图+精确词多策略自动路由 | 纯词法+LLM 判断 |
| 价格墙 | 自托管免费、Cloud $0 起按量——接入几乎无墙 | MCP 整体 PRO |
| 分发 | 开源+插件+Cloud 漏斗，34k stars | 插件目录，58 stars |

**借鉴**：`improve` 动词与会话蒸馏的产品化表达；COGX 式导入（从 Mem0/Supermemory 迁入是获客武器）；引用溯源呈现。**警示**：Cognee 的慢与调参抱怨说明图谱路线对个人用户是负担，EchoInk 不应追图谱。

---

## 4. Supermemory

### 4.1 定位 / 用户 / 商业模式

- **一句话定位**：记忆 API + 编程 Agent 插件双线——对话/文档抽取为版本化事实+每用户 profile，混合检索（记忆+RAG 一次查询），插件覆盖 Claude Code/Cursor/Codex 等。
- **目标用户**：两类——做 AI 产品的开发者（namespace 多租户），与用编程 Agent 的个人开发者（插件免费获客）。2026-09 关停消费端应用、全押开发者（既有报告）。
- **商业模式/价格**（官网核实，2027-01-02）：[supermemory.ai/dev/pricing-old](https://supermemory.ai/dev/pricing-old/)——**Free $0**（每月 $5 用量额度、全部插件、完整 API）；**Pro $19/月**（含 $20 用量）；**Max $100/月**（含 $130）；**Scale $399/月**（含 $600、自托管选项、SOC2/HIPAA）；**Enterprise 定制**。计量：记忆纯文本 $5/1M SM tokens、搜索 $5/1M 查询。引擎闭源：MIT 仅 SDK/MCP/插件，本地版是免费闭源二进制（上限 10,000 文档）。GitHub 32,403 stars（2027-01-02）；2025-10 Seed 约 $2.6–3M（既有报告，另有来源称累计约 $5.6M，未统一核实）。

### 4.2 核心使用场景

1. **编程 Agent 跨会话记忆**：插件自动捕获对话、下一会话注入偏好/项目上下文——用户称“Now Claude knows who I am, what I'm building”（YouTube 评测摘录，[Useful AI](https://usefulai.com/tools/supermemory/reviews)，2026-12-23 更新）。
2. **多工具共享个人上下文**：同一记忆供 Claude/Cursor/Codex 共用，个人/职业双 container 分开召回（Reddit 用户自述，同上）。
3. **产品内多租户记忆**：每终端用户一个 namespace，profile（静态事实+动态近况）一次调用注入系统提示（README，2027-01-02 读；官方宣称 profile 约 50ms）。

### 4.3 真实用户评价

**正面：**
- “powerful and easy to integrate”——Reddit（2026-04，Useful AI 摘录）。
- 汇总：17 条独立评价 59% 正面，赞连接容易、多工具一份记忆（Useful AI，2026-12-23）。
- 第三方同题实测（75 题，2026-12）：纠错/长线程/两步问题表现最好，9/9 纠错全对（[Medium 对比实测](https://medium.com/codetodeploy/mem0-vs-supermemory-2026-we-tested-both-on-the-same-hard-data-they-tie-and-so-does-plain-search-37d72ee33923)）——但同测纯 embedding 搜索总分反超两家记忆工具。

**负面：**
- “results can be stale, duplicated or only partially supported”——Reddit（2026-07，Useful AI 摘录）。
- “burnt my usage in a couple of days on the paid tier”+“not relevant memories”——X 用户（同上摘录）。
- “too extremely inconsistent for big, complex, or long-term projects”——Reddit（2026-11，同上）。
- 记忆延迟：默认 dynamic dreaming 下新记忆数分钟不出现、profile 为空，文档自认“several minutes”（第三方实测，[agentsystems.blog](https://agentsystems.blog/supermemory-review)，2026-11 前后）。
- 供应商锁定担忧：“main concern is vendor lock-in since it's a managed service”（Reddit，2026-04，Useful AI 摘录）；自托管版无连接器/MCP、质量问题被点名（Reddit，2026-08，同上）。
- 真实口碑稀薄：Reddit 讨论称两家（Mem0/Supermemory）“zero real user feedback”、演示与实际不符、上下文 messy（[Reddit 快照](https://reddit.sentinel-team.org/posts/1w4gfiu/snapshots/2026-09-04T22%3A56%3A39.755559Z)，2026-09）。

**官方宣称 vs 实测（基准争议最重）：** README 宣称三大基准 #1、95% Recall@15。第三方拆解：2026-05 LongMemEval 报告头条 97% 实为 Recall@20（证据是否进前 20），同报告判分口径为 84.6–85.2%（[graphon.ai](https://graphon.ai/blog/supermemory-alternatives)，2026-12）；2026-03 曾发布 ~99% 后自承为 stunt（70 秒延迟、12 并行 Agent、不可生产），引发同行公开批评（[buttondown](https://buttondown.com/nicoloboschi/archive/thats-not-how-you-do-business/)）；用户在 GitHub 要求开源基准复现被以 not planned 关闭（issue #1787，2026-10/11，graphon 转引）。**结论：Supermemory 的分数是本层营销化最严重的一家。**

### 4.4 优劣势

- **优**：插件矩阵+免费层是本层最强的个人开发者分发；profile 自动维护（静态+动态）与 EchoInk 画像同构且交付形态成熟（一次调用注入）；连接器广（Drive/Gmail/Notion/GitHub）；纠错/时序实测相对好；定价透明、计量细。
- **劣**：引擎闭源、本地版受限，信任与锁定问题；自动捕获存太多、召回不相关、用量烧得快；记忆延迟分钟级；基准信誉受损；API v3/v4 于 2026-12-31 关停的强制迁移（第三方记录，[opensourcedrop](https://www.opensourcedrop.com/tools/supermemoryai/supermemory)，2027-01-01 更新）。

### 4.5 截图

README 产品图在 browser.open 脚注中为带签名的 private-user-images 链接（会过期，不宜嵌入）。来源页：[github.com/supermemoryai/supermemory](https://github.com/supermemoryai/supermemory) / [supermemory.ai 定价页](https://supermemory.ai/dev/pricing-old/)。

### 4.6 与 EchoInk 差异

| 维度 | Supermemory | EchoInk |
|---|---|---|
| 它有我没有 | 插件矩阵免费分发；远程托管 MCP；连接器自动同步；语义混合检索；profile API 成熟交付；透明计量定价 | — |
| 我有它没有 | — | 文件所有权+可审计；写回裁决（它自动捕获即入库）；来源标记/衰减/tombstone 显式治理；声明文件更新；引擎逻辑可查（它闭源） |
| 都有但做法不同 | 画像：profile static/dynamic 自动维护、云端生成 | USER.md 画像投影+standing 常驻块，本地文件、版本化、写进 Agent 声明 |
| 存储所有权 | 厂商云 namespace；本地二进制闭源、10k 文档上限 | Markdown 真源无上限 |
| Agent 接入 | 一条 OAuth 命令装插件、远程 MCP | 本机 MCP、手动配 token、PRO 墙 |
| 双向写回治理 | 自动捕获、无人审，靠抽取质量 | propose 收件箱+Dream 裁决 |
| 全局声明更新 | 无（/context 注入 profile） | standing 标记块+过期检测 |
| 本地优先/隐私 | 本地版存在但闭源受限；主路径云端 | 本地优先 |
| 检索 | 语义混合（记忆+RAG） | 纯词法+LLM 判断 |
| 价格墙 | 插件/API 免费层慷慨，靠用量计量收费 | 接入 PRO 墙——与它正相反，它用免费插件换漏斗 |
| 分发 | 32k stars+插件矩阵 | 58 stars |

**借鉴**：免费插件铺渠道、profile 静态/动态分层表达、透明计量。**攻击点**：闭源引擎+基准 stunt+自动捕获污染，是 EchoInk“可审计、可治理、文件归你”的直接对照面。Supermemory 是本层与 EchoInk 用户重叠最高的一家（个人编程 Agent 记忆），也是最该盯的分发对手。

---

## 5. Letta

### 5.1 定位 / 用户 / 商业模式

- **一句话定位**：不是记忆 API，而是带记忆的 Agent 运行时/harness（MemGPT 团队）——2026 年重心转 Letta Code，记忆为 MemFS：每 Agent 一个 git 版本化 Markdown 仓库，根文件常驻、子目录按需、后台 dreaming 巩固。
- **目标用户**：愿意把 Agent 本体建在 Letta 上的开发者；以及用 Letta Code 做编程 Agent 的个人。
- **商业模式/价格**（官网文档经第三方 2026-12 核查，2027-01-02 复核搜索结果）：**Free $0**（3 个有状态 Agent、每记忆仓库 5 MiB、自带 key）；**Pro $20/月**（含 $20 credits、20 Agent、50 MiB/仓库）；**Teams Pro $20/席/月**；**Enterprise 定制**；云沙箱 $0.24–0.70/小时另计。本地 Letta Code Apache-2.0 免账户。来源：[docs.letta.com/pricing](https://docs.letta.com/pricing)（经 [graphon.ai](https://graphon.ai/blog/letta-pricing) 2026-12 核查转引）。GitHub letta-ai/letta 25,885 stars（2027-01-02；活跃源码已迁 letta-code 仓库，旧仓 README 自注为历史源）；2024-09 Seed $10M（既有报告）。

### 5.2 核心使用场景

1. **编程 Agent 自我学习**：Letta Code 在工作中把教训写进 MemFS 并 commit，下次会话根文件常驻加载（官方文档/第三方梳理，[memory-layer-index](https://www.memory-layer-index.info/tools/letta/)，2026-10-18 核查）。
2. **长驻个人/团队 Agent**：Slack/Telegram/Discord 渠道上的有状态 Agent，记忆跨机器同步（README，2027-01-02 读）。
3. **文档密集型长上下文工作**：HN 用户称 MemGPT/Letta 式记忆让长文档工作可管理（[harness-hub 汇总](https://www.harness-hub.org/projects/letta)，2026-10-29）。

### 5.3 真实用户评价

**正面：**
- “readable memory blocks make immediate sense”——可读记忆块符合排障直觉（Reddit/HN 摘录，[SI Plugins](https://superintelligence-plugins.com/tools/letta/)，2027-01-01 核查）。
- “memory feature really helps”——日常创作/讨论重度用户（同上）。
- 架构影响力被公认：MemGPT 三层记忆是本地自研方案的共同模板（[practitioner 综述](https://github.com/mohamedabdallah-14/unslop/blob/HEAD/docs/research/20-memory-personalization/E-practical.md)，2026-04）。

**负面：**
- 汇总口径本层最差：36 名 Reddit/HN 用户仅 44% 认可，投诉集中在可靠性、成本、token 用量、隐私（SI Plugins，2027-01-01）。
- “0/10, would not make the mistake of installing Letta again”；“slow and stupid…migrated away”（同上摘录）。
- dreaming 成本：每检查点开新 dream 实例分析全部历史，“not economical”（同上）。
- 本地 UI 需云登录、与本地私有预期冲突；旧假设泄漏进新上下文（[trustmebro](https://www.trustmebro.reviews/vs/mem0-2e8888d2-vs-letta-ea4afde9) 汇总）。
- 安全事件：2026-12 用户报告 Letta Cloud API key 泄漏/被黑（HN/Reddit，SI Plugins 新闻栏转引，未独立核实处置细节）。
- 官方宣称 vs 实测：Letta 2025-08 公开质疑 Mem0 的 MemGPT 基准数无法复现，并以纯文件系统 Agent 跑 LoCoMo 得 74.0%——既打 Mem0，也证明“文件记忆”路线不输专用层（[dev.to 梳理](https://dev.to/lcanady/mem0-says-944-a-research-paper-says-49-whos-right-53hc)）。这对 EchoInk 是利好证据。

### 5.4 优劣势

- **优**：MemFS 是本层与 EchoInk 哲学最接近的存储（Markdown+git 版本化、可读可回滚）；Agent 自写记忆+sleep-time 巩固完整；开源本地免账户；学术品牌（MemGPT）强。
- **劣**：记忆属于单个 Agent 而非用户全局层，换 harness 即失联；必须用它的运行时，接入成本最高；可靠性/成本口碑差；记忆仓库容量上限小（5/50 MiB）；无语义索引默认（文档自认）；产品重心多次迁移（blocks→MemFS、旧仓归档）带来迁移负担。

### 5.5 截图

letta-ai/letta 仓库 README 现为迁移说明、无产品图（2027-01-02 读）。产品页：[letta.com](https://docs.letta.com/pricing) / [github.com/letta-ai/letta](https://github.com/letta-ai/letta)。未找到稳定产品截图直链，明说。

### 5.6 与 EchoInk 差异

| 维度 | Letta | EchoInk |
|---|---|---|
| 它有我没有 | git 版本化审计/回滚开箱即用；完整 Agent 运行时+渠道（Slack/Telegram）；云沙箱/跨机同步；sleep-time 子 Agent 巩固成熟表达 | — |
| 我有它没有 | — | 记忆属于用户而非某 Agent，任意第三方 Agent 可接入；声明文件更新到外部 Agent；写回裁决治理；七类记忆+来源/衰减体系；Obsidian 知识库一体 |
| 都有但做法不同 | 常驻记忆：MemFS 根文件进自家 Agent 系统提示 | standing 块写进任意 Agent 全局声明+版本失效检测 |
| 存储所有权 | Markdown+git，可导出，但组织在 Agent 仓库内 | Markdown 在用户 vault 内 |
| Agent 接入 | 用它的 harness，或 SDK 嵌入；非通用 MCP 记忆服务为主路径 | MCP 给任意本机 Agent（但 PRO+本机限制） |
| 双向写回治理 | Agent 自写自 commit，无人审 | propose 收件箱裁决 |
| 全局声明更新 | 仅自家 Agent | 跨 Agent 声明编译（独有） |
| 本地优先/隐私 | 本地开源可跑；云版有 key 泄漏报告 | 本地文件默认 |
| 检索 | 文件按需读取为主、无向量默认——与 EchoInk 同为非向量路线 | 纯词法+LLM 判断 |
| 价格墙 | 本地免费、Pro $20 卖 credits/容量 | MCP 接入 PRO 墙 |
| 分发 | 25.9k stars+学术品牌 | 58 stars |

**借鉴**：git 版本化审计（EchoInk 可给记忆目录做可选 git 快照/回滚）；dreaming 的成本教训（巩固必须增量、限预算）。**定位对照**：Letta 证明文件记忆路线成立，但把记忆锁进单个 Agent；EchoInk 的“用户层记忆、多 Agent 共用”正是其空白。

---

## 6. 横向矩阵（本层 vs EchoInk）

| 维度 | Mem0 | Zep/Graphiti | Cognee | Supermemory | Letta | EchoInk |
|---|---|---|---|---|---|---|
| 客户 | 应用开发者 | 企业 | 团队/开发者 | 开发者+个人编程者 | Agent 构建者 | 记忆主人本人 |
| 存储真源 | 向量库事实条目 | 时序图谱 | 知识图谱 | 闭源事实图 | git Markdown | vault Markdown |
| 所有权 | 厂商/自托管库 | 厂商/自托管图库 | 自托管/厂商云 | 厂商云为主 | Agent 仓库 | 用户文件 |
| 接入 | SDK/托管 MCP，免费层 | SDK/托管 MCP，$125 起 | 插件/MCP，自托管免费 | 插件/MCP，免费层 | 自家 harness | 本机 MCP，PRO 墙 |
| 写回治理 | 无，写即生效 | 无人审，企业权限 | 冲突节点事后标记 | 自动捕获无人审 | Agent 自写 | 收件箱+Dream 裁决 |
| 声明更新 | 无 | 无 | 无 | 无 | 仅自家 Agent | **独有** |
| 遗忘/衰减 | 无公开机制 | 失效保留 | 删数据集 | 宣称自动遗忘（闭源不可查） | dreaming 巩固 | 半衰期衰减+tombstone |
| 检索 | 语义混合 | 语义+BM25+图 | 向量+图多策略 | 语义混合 | 文件按需读 | 纯词法+LLM 判断 |
| 本地优先 | 自托管可选 | 自托管重 | 自托管重 | 本地版闭源受限 | 本地开源 | **开箱本地** |
| 开源 | Apache-2.0 | Graphiti Apache-2.0 | Apache-2.0 | 仅 SDK/插件 MIT | Apache-2.0 | MIT+PRO 商业 |
| stars（2027-01-02） | 71,281 | 34,103（Graphiti） | 34,364 | 32,403 | 25,885 | 58 |
| 口碑样本 | 21% 正面（38 条） | 52% 正面（29 条） | 53–61% 认可 | 59% 正面（17 条） | 44% 认可（36 条） | 样本不足 |

口碑样本来源：Useful AI / SI Plugins 对 Reddit/HN 公开帖的汇总（2026-12-23 至 2027-01-01），样本小、口径不一，仅作量级参考。

## 7. 对 EchoInk 的结论

1. **不要在本层的主战场作战**（语义检索、图谱、多租户 API、企业治理）——五家融资与人力都在那里，且用户抱怨证明抽取/图谱路线对个人场景过重、丢细节、旧事实不退场。EchoInk 的治理+文件所有权+声明更新是本层无人占的格子。
2. **必须抄的是分发与漏斗，不是架构**：免费接入层（Supermemory/Mem0/Cognee/Letta 全免费接入）、插件/一键安装矩阵、profile 静态/动态的交付表达、COGX 式导入。当前 PRO 墙+本机+单 token 把飞轮入口堵死，是与本层共识最冲突的一点。
3. **基准话术用 Letta 的证据反打**：纯文件 Agent LoCoMo 74.0% 不输专用层（Letta 实测）；本层分数互斥不可比。EchoInk 应公开自己的接续/保留/过期误用评测，而非加入跑分。
4. **最该盯的对手是 Supermemory**（个人编程 Agent 记忆、免费插件、profile 同构），其次 Cognee 插件线（会话蒸馏同构）；Mem0/Zep 是开发者/企业市场，与 EchoInk 用户不重叠，主要是叙事参照。
5. **可直接借鉴清单**：Mem0 多级作用域、Zep 事实有效期字段、Cognee improve 动词与导入格式、Supermemory 免费插件+透明计量、Letta git 审计快照。

## 8. 来源清单

- 官网/仓库（2027-01-02 读）：[mem0.ai/pricing](https://mem0.ai/pricing)、[github.com/mem0ai/mem0](https://github.com/mem0ai/mem0)、[getzep.com/pricing](https://www.getzep.com/pricing/)、[github.com/getzep/graphiti](https://github.com/getzep/graphiti)、[docs.cognee.ai 计费](https://docs.cognee.ai/cognee-cloud/functionality/account-and-billing)、[cognee.ai/customers](https://www.cognee.ai/customers)、[github.com/topoteretes/cognee](https://github.com/topoteretes/cognee)、[supermemory.ai 定价](https://supermemory.ai/dev/pricing-old/)、[github.com/supermemoryai/supermemory](https://github.com/supermemoryai/supermemory)、[github.com/letta-ai/letta](https://github.com/letta-ai/letta)
- 用户评价汇总（Reddit/HN/GitHub 摘录）：[Useful AI Mem0](http://usefulai.com/tools/mem0/reviews)、[Useful AI Zep](https://usefulai.com/tools/zep/reviews)、[Useful AI Cognee](https://usefulai.com/tools/cognee/reviews)、[Useful AI Supermemory](https://usefulai.com/tools/supermemory/reviews)、[SI Plugins Cognee](https://superintelligence-plugins.com/tools/cognee/)、[SI Plugins Letta](https://superintelligence-plugins.com/tools/letta/)、[trustmebro Mem0](https://www.trustmebro.reviews/p/mem0-2e8888d2?list=x5l6b5ef&i=20)
- 基准争议：[KoalaFix LoCoMo 梳理](https://www.koalafix.com/docs/research/why-locomo-scores-disagree)、[dev.to Mem0 94.4 vs 49](https://dev.to/lcanady/mem0-says-944-a-research-paper-says-49-whos-right-53hc)、[Supermemory stunt 批评](https://buttondown.com/nicoloboschi/archive/thats-not-how-you-do-business/)、[graphon Supermemory 拆解](https://graphon.ai/blog/supermemory-alternatives)、[Medium 同题实测](https://medium.com/codetodeploy/mem0-vs-supermemory-2026-we-tested-both-on-the-same-hard-data-they-tie-and-so-does-plain-search-37d72ee33923)
- 问题实证：[graphiti#2358](https://github.com/getzep/graphiti/issues/2358)、[graphiti-redux 生产复盘](https://git.mitgai.net/Netgear/graphiti-redux)、[Cognee issues 审计](https://github.com/0xyush/kairos-ai/blob/HEAD/docs/research/08-cognee-faults.md)、[axorail 五系统核查](https://axorail.com/best/best-ai-agent-memory-systems/)

**未能核实/明说**：Zep 融资额；Supermemory 累计融资口径（$2.6–3M seed vs 约 $5.6M 累计两说）；Mem0 2026-12 安全事件细节（仅第三方汇总提及）；Letta 2026-12 key 泄漏处置；各家客户 logo 的付费真实性；Product Hunt/X 原帖多数经汇总站转引、未逐条回原帖核对。


---

# 第二层：个人上下文产品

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


---

# 第三层：Obsidian 生态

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

