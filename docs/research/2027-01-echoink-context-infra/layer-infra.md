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
