# Changelog

## 2.10.9 - 2027-01-02
<!-- release-type: improve -->
### 2.10.9 · 活动套餐随官网更新

![EchoInk 2.10.9 活动套餐随官网更新](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.10.9/assets/releases/echoink-agent-2.10.9-release.png)

### 中文

类型：体验改进

#### 更新内容

- 官网更换活动后，「账号与会员」会显示新的活动套餐。已结束的活动会从列表中移除。
- 订阅活动每 30 天赠送的 AI 点数与官网一致。没有赠点时，套餐卡片会隐藏这一行。

#### 如何使用

打开 EchoInk 设置中的「账号与会员」即可查看最新活动。如果页面已经打开，切回窗口时会自动更新。在手机和平板上，切回这个标签页也会更新。

#### 下载与升级

在 Obsidian 的第三方插件页检查更新。手动升级时，从本页下载 `main.js`、`manifest.json` 和 `styles.css`，替换插件目录里的同名文件，保留 `data.json`。EchoInk 需要 Obsidian 1.11.4 或更新版本。

### English

**2.10.9 · Membership offers stay in sync with the website**

Type: Improved

#### What's new

- **Account & membership** now shows the latest offers from the EchoInk website. Offers disappear from the list when they end.
- Subscription offers show the same number of bonus AI points per 30 days as the website. If an offer includes no bonus points, the card leaves out that line.

#### How to use

Open **Account & membership** in EchoInk settings to see current offers. If the page is already open, it refreshes when you switch back to the window. On phones and tablets, it also refreshes when you return to the tab.

#### Download and upgrade

Check for updates in Obsidian’s Community plugins settings. To upgrade manually, download `main.js`, `manifest.json` and `styles.css` from this release and replace the matching files in your plugin folder. Keep `data.json`. EchoInk requires Obsidian 1.11.4 or later.

## 2.10.8 - 2026-12-29
<!-- release-type: fix -->
### 2.10.8 · 修复记忆优化中断和 PDF 译文缺页

### 中文

类型：修复

#### 更新内容

- 「优化记忆」遇到内容不足的 Wiki 页面时，会跳过并保留原文。单条记忆生成失败时，其他条目可以继续处理。中断后改过记忆再点「继续」，会按修改后的内容重新处理。
- 本地精读或摘要遇到全是图片、没有可提取文字的 PDF 时，会保留页面图像，提示先识别文字，不再生成空分析。同时选择精读和翻译时，译文按原顺序保留纯图页。
- 增强解析失败时，会显示可确认的原因或提示你核对原任务。本次解析没有可用正文时，不再沿用上一份 PDF 的来源。

#### 如何使用

1. 在工作台提醒中点「优化记忆」。如果网络、账号或额度问题让任务暂停，处理后点「继续」。
2. 使用 PDF 精读时，扫描件先做文字识别，再选择带文字的 PDF。图文混排的文件可以同时勾选精读和翻译。

#### 下载与升级

在 Obsidian 的第三方插件页检查更新。手动升级时，从本页下载 `main.js`、`manifest.json` 和 `styles.css`，替换插件目录里的同名文件，保留 `data.json`。EchoInk 需要 Obsidian 1.11.4 或更新版本。

### English

**2.10.8 · Fixes for interrupted memory optimization and missing pages in PDF translations**

Type: Fixes

#### What's new

- Optimize memory now skips wiki pages that lack enough information and leaves the original text intact. If one memory fails to generate, the others can still be processed. If you edit a memory after an interruption, resuming the task uses your latest changes.
- When local extraction finds no text in a PDF, reading and summary tasks keep the page images and prompt you to run text recognition first. When you select both reading and translation, image-only pages stay in their original order in the translation.
- If enhanced extraction fails, EchoInk shows the reason when available or asks you to check the original task. A PDF with no usable text no longer inherits sources from a previous PDF.

#### How to use

1. Select **Optimize memory** in workbench reminders. If a network, account or quota issue pauses the task, resolve it and select **Continue**.
2. For scanned PDFs, run text recognition first and select the PDF with a text layer. For PDFs with a mix of text and images, you can select both reading and translation.

#### Download and upgrade

Check for updates in Obsidian’s Community plugins settings. To upgrade manually, download `main.js`, `manifest.json` and `styles.css` from this release and replace the matching files in your plugin folder. Keep `data.json`. EchoInk requires Obsidian 1.11.4 or later.

## 2.10.7 - 2026-12-29
<!-- release-type: feat -->
### 2.10.7 · Agent 帮你操作 Obsidian

![EchoInk 2.10.7 Agent 帮你操作 Obsidian](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.10.7/assets/releases/echoink-agent-2.10.7-release.png)

### 中文

类型：新功能

#### 更新内容

- **查书签、改笔记、勾待办，直接跟 Agent 说。** 电脑端的 Agent 现在能用本机 Obsidian 支持的大部分命令。你可以让它给笔记改名、移动到指定文件夹，或把「阶段」改成「已完成」。装好并启用支持命令行的 Excalidraw 插件后，还能让它帮你画图。
- **查询直接执行，修改前先确认。** 你可以在确认卡上核对要改什么。删除或覆盖文件，必须由你本人批准。
- 恢复笔记历史版本、插入模板后，Agent 能正确告诉你是否成功。查看打开的标签页时，不再带出私有笔记的标题。
- 修复了总助按文件类型查找时可能报错的问题。找不到文件或文件夹时，会提示你核对路径。只是打个招呼或感叹一句时，总助也不容易误用工具了。
- 修复了收起侧栏或把对话移到新窗口后，上下文用量弹窗可能关不掉的问题。点开弹窗时，圆环下方的灰底也去掉了。

#### 如何使用

1. **仅限电脑端。** 使用 1.12.7 或更新版本的 Obsidian 安装程序，在 Obsidian「设置 → 通用 → 高级」中开启「命令行界面」。能用哪些命令，取决于本机 Obsidian 版本和已启用的插件。
2. 在 EchoInk 对话里说“列出我的书签”，或“把《旅行清单》里的订酒店勾为完成”。要改笔记时，在可写的对话里核对目标和内容，再点「批准」。

#### 下载与升级

在 Obsidian 的第三方插件页检查更新。手动升级时，从本页下载 `main.js`、`manifest.json` 和 `styles.css`，替换插件目录里的同名文件，保留 `data.json`。EchoInk 需要 Obsidian 1.11.4 或更新版本。

### English

**2.10.7 · Your agent can run Obsidian commands for you**

Type: New

#### What's new

- **Ask your agent to list bookmarks, edit notes or check off tasks.** On desktop, agents can now use most commands available in your copy of Obsidian. Try renaming a note, moving it to a folder or setting its Status property to Done. With a CLI-compatible version of the Excalidraw plugin installed and enabled, you can also ask your agent to create drawings.
- **Queries run immediately. Changes require approval.** Review the proposed changes on the approval card. Only you can approve deleting or overwriting a file.
- Agents now report the outcome correctly after restoring a note from local history or inserting a template. Lists of open tabs no longer reveal private note titles.
- Fixed a problem that could cause the assistant to fail when looking up files by type. If a file or folder is missing, you’ll see a prompt to check the path. The assistant is also less likely to run a tool when you’re just saying hello or reacting to a reply.
- Fixed a context usage popover that could get stuck after you collapsed the sidebar or moved a chat to another window. Opening the popover no longer adds a gray background to the ring.

#### How to use

1. **Desktop only.** Use Obsidian installer version 1.12.7 or later. In Obsidian, go to **Settings → General → Advanced** and enable **Command line interface**. Available commands depend on your Obsidian version and enabled plugins.
2. In EchoInk, try “List my bookmarks” or “Check off Book a hotel in my Travel checklist note.” To make changes, use a chat with write access, review the target and the proposed change, then select **Approve**.

#### Download and upgrade

Check for updates in Obsidian’s Community plugins settings. To upgrade manually, download `main.js`, `manifest.json` and `styles.css` from this release and replace the matching files in your plugin folder. Keep `data.json`. EchoInk requires Obsidian 1.11.4 or later.

## 2.10.6 - 2026-12-25
<!-- release-type: feat -->
### 2.10.6 · 总助能办小事，也会帮你招人

![EchoInk 2.10.6 总助能办小事，也会帮你招人](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.10.6/assets/releases/echoink-agent-2.10.6-release.png)

### 中文

类型：新功能

#### 更新内容

- **小事直接交给总助。** 总助可以查笔记、改一小段文字、记一笔账。电脑端还能加待办、用 Obsidian 命令行查询。写文档、整理大量资料这类大活，仍然交给员工。记账需要开启财务并具备 PRO 或 Max 权益。
- **长期工作缺人手，总助会申请招人。** 电脑端的招聘卡会列出岗位、职责和首项任务。你可以核对岗位知识，勾选需要的技能和 MCP 工具。点「同意招聘」后，新员工才会上岗并接手任务。
- **给现有员工补上新方法。** 已有合适的普通员工时，总助可以在电脑端申请给他补充岗位知识、技能或工具。点「同意补充」后才会保存。你也可以在员工编辑页自己修改「岗位知识」。
- **让 Agent 帮你改设置。** 在电脑端说“把自动归档改成 30 天”，Agent 会列出修改前后的差异，你确认后才保存。API Key、云同步和员工审批仍需自己到设置里改。
- 修复电脑端总助调用 Obsidian 命令行查询失败的问题。
- **补记 2.10.4 的两项修复。** 修改笔记时，批准按钮不再随滚动消失。会话文件的修改时间变化后，消息也能正常发出。

#### 如何使用

1. 在电脑端打开总助对话，直接说“帮我加一条待办，明天交报告”。已开启财务的 PRO 或 Max 用户也可以说“早餐 16 元，帮我记一笔”。
2. 在可写的对话里，看到招聘卡、补充能力卡或「修改 EchoInk 设置」卡时，先核对内容，再决定是否点「同意招聘」「同意补充」或「确认修改」。

#### 下载与升级

在 Obsidian 的第三方插件页检查更新。手动升级时，从本页下载 `main.js`、`manifest.json` 和 `styles.css`，替换插件目录里的同名文件，保留 `data.json`。需要 Obsidian 1.11.4 或更新版本。

### English

**2.10.6 · Your chief assistant handles small tasks and helps you hire**

Type: New

#### What's new

- **Give your assistant a small task.** It can find a note, edit a passage or log an expense. On desktop, it can also add a to-do and run Obsidian CLI queries. It still delegates larger jobs like drafting reports or organizing a collection of notes. Logging expenses requires PRO or Max with Finance enabled.
- **Hire for ongoing work.** When your team needs a specialist, the **Hire** card on desktop shows the role, duties and first task. Review any role knowledge and select the skills and MCP tools you want to grant. The new employee joins and gets the assignment only after you select **Hire**.
- **Teach an existing employee a new method.** On desktop, the assistant can propose adding role knowledge, skills or tools to a regular employee. Select **Approve update** to save the changes. You can also edit **Role knowledge** in the employee editor.
- **Ask an agent to change a setting.** On desktop, try “Archive conversations after 30 days.” Review the old and new values before you confirm. You still manage API keys, Cloud Sync and employee approvals yourself in settings.
- Fixed an issue that prevented the assistant from running Obsidian CLI queries on desktop.
- **Two fixes shipped in 2.10.4.** The approval button now stays visible when you scroll while reviewing a note edit. You can send messages even if the conversation file’s modification time has changed.

#### How to use

1. Open a chat with your assistant on desktop and say “Add a to-do to submit my report tomorrow.” If you have PRO or Max with Finance enabled, try “Log 16 yuan for breakfast.”
2. In a chat with write access, review the **Hire**, **Update capabilities** or **Change EchoInk settings** card. If you agree, select **Hire**, **Approve update** or **Confirm changes**, respectively.

#### Download and upgrade

Check for updates in Obsidian’s Community plugins settings. To upgrade manually, download `main.js`, `manifest.json` and `styles.css` from this release and replace the matching files in your plugin folder. Keep `data.json`. Requires Obsidian 1.11.4 or later.

## 2.10.5 - 2026-12-25
<!-- release-type: feat -->
### 2.10.5 · 打开 Life，看看最近过得怎么样

![EchoInk 2.10.5 打开 Life，看看最近过得怎么样](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.10.5/assets/releases/echoink-agent-2.10.5-release.png)

### 中文

类型：新功能

#### 更新内容

- **一页看完近况。** Life 首页重新排过，从上到下依次是人生刻度和时间余量、今日关注和接下来、情绪与日记画像、作息与身体、财务状况、年度足迹。
- **AI 帮你读懂这一周。** 开启日记整理或自动日记后，Life 可以根据记录总结一周的情绪和睡眠。比如“这周偏焦虑，主要来自交稿日提前。”点「依据」能看到原句，说得不对可以修改，也可以勾选「以后都这样理解」。
- **随手记一句，自动整理成日记。** 打字或用输入法听写都行。开启自动日记后，EchoInk 会把当天的随记和对话整理成一段小结，直接写进日记。最多补写过去 7 天，不改你手写的内容。
- **iPhone 也能用 Life。** 电脑和手机上接着聊的同一个会话，同一天只算一次。
- **今日关注和财务状况需要 PRO 或 Max。** 这次新增的其他 Life 功能免费。
- 修复从一段对话另开新对话后，第一条消息偶尔发不出去的问题。

#### 如何使用

1. 打开「工作台 → Life」。电脑点「随记」，iPhone 点「说点什么」。自动日记默认关闭，需要时在 Life 设置中开启「每天自动写日记」。
2. 今日关注默认关闭。看板会先列出要发送的资料，点「开启」后才会发给当前所选模型。要停用，电脑在「EchoInk 设置 → 通用 → 工作台 Life 模式 → Life 模式展示板块」取消勾选「今日关注」，iPhone 在「EchoInk 设置 → Life」关闭「每天挑选新闻」。
3. 周结论、自动日记和今日关注使用当前所选模型。选择小 echo 会消耗点数，使用自备模型按所选服务的规则计费。

#### 下载与升级

在 Obsidian 的第三方插件页检查更新。手动升级时，从本页下载 `main.js`、`manifest.json` 和 `styles.css`，替换插件目录里的同名文件，保留 `data.json`。需要 Obsidian 1.11.4 或更新版本。

### English

**2.10.5 · Open Life to see how you’ve been doing**

Type: New

#### What's new

- **See how things are going in one place.** The redesigned Life dashboard starts with your lifespan and time remaining, followed by Today’s picks, Up next, mood and journal persona, sleep and health, finances, and your activity this year.
- **Look back on your week with AI.** Turn on journal organization or auto-journal to get weekly insights into your mood and sleep. For example, “You felt anxious this week, mostly because your deadline moved up.” Check the supporting excerpts, correct the interpretation, or select **Remember this interpretation**.
- **Turn quick notes into a journal entry.** Type or use your keyboard’s dictation feature. With auto-journal on, EchoInk adds a summary of your quick notes and conversations directly to that day’s journal. It can catch up on the past seven days and leaves your own writing untouched.
- **Life is now on iPhone.** Continue the same conversation across your computer and phone and it counts just once that day.
- **Today’s picks and Finances require PRO or Max.** The other new Life features are free.
- Fixed an issue that could prevent the first message from being sent when you started a new conversation from an existing one.

#### How to use

1. Open **Workbench → Life**. Select **Quick note** on desktop or **Say something** on iPhone. Auto-journal is off by default. Turn on **Daily auto-journal** in Life settings when you want to use it.
2. **Today’s picks** is off by default. The card lists what will be shared. EchoInk sends those details to your selected model only after you select **Enable**. To stop recommendations on desktop, clear **Today’s picks** under **EchoInk settings → General → Workbench Life mode → Life sections**. On iPhone, turn off **Daily news picks** under **EchoInk settings → Life**.
3. Weekly insights, auto-journal and Today’s picks use your selected model. Little Echo uses credits. If you bring your own model, your provider’s rates apply.

#### Download and upgrade

Check for updates in Obsidian’s Community plugins settings. To upgrade manually, download `main.js`, `manifest.json` and `styles.css` from this release and replace the matching files in your plugin folder. Keep `data.json`. Requires Obsidian 1.11.4 or later.

## 2.10.4 - 2026-12-22
<!-- release-type: improve -->
### 2.10.4 · 挑笔记时看得更全

![EchoInk 2.10.4 挑笔记时看得更全](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.10.4/assets/releases/echoink-agent-2.10.4-release.png)

### 中文

类型：体验改进

#### 更新内容

- **挑笔记时，每篇最多看 2000 字。** 短笔记能放下就看全文。长笔记围绕命中的位置往前后看，下一节里的关键句也能看到。
- **MCP 一次最多带上 20 篇笔记。** 选中主页面时，会把关联的约束页一起交给助手。多篇笔记共用同一条规则，只带一次。笔记较长时，实际返回的篇数会少一些。

#### 如何使用

在 EchoInk 对话里照常提问。已通过 MCP 接入的助手可以调用 `get_context`。比如复盘一次活动时，助手拿到「活动复盘方法」，也能一起看到它关联的「成交额口径」。

#### 下载与升级

在 Obsidian 的第三方插件页检查更新。手动升级时，从本页下载 `main.js`、`manifest.json` 和 `styles.css`，替换插件目录里的同名文件，保留 `data.json`。需要 Obsidian 1.11.4 或更新版本。

### English

**2.10.4 · More context when choosing notes**

Type: Improved

#### What's new

- **EchoInk considers up to 2,000 characters per note.** Short notes fit in full. For longer notes, EchoInk looks on both sides of the match, even across section headings.
- **MCP can return up to 20 notes at once.** Your assistant also receives the rules linked to selected pages. Shared rules appear only once. Longer passages can reduce the number of notes returned.

#### How to use

Ask a question in EchoInk as usual, or have your MCP-connected assistant call `get_context`. For example, when reviewing a campaign, your assistant can get the review checklist along with its linked rules for calculating revenue.

#### Download and upgrade

Check for updates in Obsidian’s Community plugins settings. To upgrade manually, download `main.js`, `manifest.json` and `styles.css` from this release and replace the matching files in your plugin folder. Keep `data.json`. Requires Obsidian 1.11.4 or later.

## 2.10.3 - 2026-12-18
<!-- release-type: fix -->
### 2.10.3 · 更新后界面排版乱了，可以一键修复

### 中文

类型：修复

#### 更新内容

更新时如果样式文件没下完整，EchoInk 的按钮和文字可能会挤在一起。现在，EchoInk 启动时会自动检查样式，发现文件缺失或没下完就会提醒你。我们也压缩了几个记账用的商家图标，让样式文件更小。

#### 如何使用

看到「EchoInk 样式文件下载不完整」时，点「修复」。EchoInk 会从 GitHub 重新下载当前版本的样式文件，自动重载插件，恢复正常排版。如果下载失败，等网络稳定后再点一次。

#### 下载与升级

在 Obsidian 的第三方插件页检查更新。手动升级时，从本页下载 `main.js`、`manifest.json` 和 `styles.css`，替换插件目录里的同名文件，保留 `data.json`。需要 Obsidian 1.11.4 或更新版本。

### English

**2.10.3 · Fix a broken layout after an update in one click**

Type: Fixes

#### What's new

If an update leaves the stylesheet missing or incomplete, buttons and text can bunch together. EchoInk now checks for this when it starts and lets you know if anything is missing. We also compressed a few merchant icons in Finance to make the stylesheet smaller.

#### How to use

When you see “EchoInk styles are incomplete,” select **Repair**. EchoInk downloads the stylesheet for your installed version from GitHub and reloads the plugin to restore the layout. If the download fails, try again when your connection is stable.

#### Download and upgrade

Check for updates in Obsidian’s Community plugins settings. To upgrade manually, download `main.js`, `manifest.json` and `styles.css` from this release and replace those files in the plugin folder. Keep `data.json`. Requires Obsidian 1.11.4 or later.

## 2.10.2 - 2026-12-18
<!-- release-type: feat -->
### 2.10.2 · 外挂记忆，换个 AI 也记得你的偏好

![EchoInk 2.10.2 外挂记忆，换个 AI 也懂你](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.10.2/assets/releases/echoink-agent-2.10.2-release.png)

### 中文

类型：新功能

#### 更新内容

- **换个 AI，少交代一遍。** 比如你习惯「周报先写结论，方案对比用表格」。现在可以把 EchoInk 里的合作守则、画像和固定记忆导入同一台电脑上的 Codex、Claude Code 等助手。下次开新会话，它们就能读到这些偏好。
- **谁在用哪份记忆，一眼能看清。** 在本机的「外挂记忆」状态页，可以查看哪些助手需要更新、最近取用了哪些资料。导入、更新或移除时，EchoInk 会让你在 Obsidian 里逐个文件确认，只改自己添加的那一段。
- **其他助手也能提议记住新偏好。** 提议先进入「外部提交」，待整理时可以撤销。整理时会比对已有记忆，重复的关联到原条目，可能冲突的留给你核对。
- **查资料时多找一步。** 比如你问报销流程，EchoInk 还能沿知识库里的关联找到费用上限，并提供原文供你核对。向外部助手提供资料时，会遮盖识别出的密钥和本机绝对路径。
- **修复自定义模型接口地址校验。** 现在可以填写公网 `http://` 地址。HTTP 会明文传输 API Key 和请求内容，设置时会提示风险，建议优先用 HTTPS。

#### 如何使用

1. 在电脑端打开「EchoInk 设置 → 能力 → MCP → EchoInk MCP 服务」（需 PRO 或 Max），开启服务并勾选「个人记忆与画像」。首次接入时，点「复制接入文字」，只发给你信任的本机助手，里面含有访问令牌。
2. 在「已接入的 Agent」里点「+」，选择助手实际使用的全局说明文件。点「打开状态页」，输入一次性配对码，选「导入本机」，回到 Obsidian 确认。再开一个新会话试试。
3. 开启记忆共享后，默认允许提交记忆提议。只想让助手读取时，取消勾选「允许提交记忆，整理后才生效」。关闭共享不会清除已导入的内容，需要时可在状态页逐个移除。

#### 下载与升级

在 Obsidian 的第三方插件页检查更新。手动升级时，从本页下载 `main.js`、`manifest.json` 和 `styles.css`，替换插件目录里的同名文件，保留 `data.json`。需要 Obsidian 1.11.4 或更新版本。

### English

**2.10.2 · Bring your preferences to other AI assistants with EchoInk memory**

Type: New

#### What's new

- **Explain your preferences once.** Like your weekly reports to open with the conclusion and your comparisons in a table? Import your collaboration guidelines, profile and pinned memories into assistants like Codex and Claude Code on the same computer. They can use those preferences in new sessions.
- **See which assistants need an update.** The local memory dashboard shows what each assistant has recently accessed. When you import, update or remove memory, EchoInk asks you to confirm each file in Obsidian and changes only its own section.
- **Let assistants suggest new memories.** You can withdraw pending suggestions in the dashboard. During review, EchoInk links duplicates to existing memories and flags possible conflicts for you to check.
- **Find related rules alongside the answer.** When you ask how to claim expenses, EchoInk can follow links in your knowledge base to find spending limits and show the original passages. It masks detected credentials and absolute local paths in material shared with assistants.
- **Fixed custom model endpoint validation.** Public `http://` addresses are now accepted. Settings warn that HTTP transmits your API key and requests in plain text. Use HTTPS when available.

#### How to use

1. On desktop, go to **EchoInk settings → Capabilities → MCP → EchoInk MCP server** (PRO or Max). Enable the server and select **Personal memory and profile**. For a new connection, use **Copy setup text** and share it only with a trusted local assistant. It contains an access token.
2. Under **Connected Agents**, select **+** and choose the global instructions file the assistant actually loads. Select **Open status page**, enter the one-time pairing code and select **导入本机** (Import locally). Confirm in Obsidian and start a new session.
3. Memory proposals are enabled by default when sharing memory. For read-only access, clear **Allow memory proposals for review**. Turning off sharing leaves imported copies in place. You can remove them individually on the dashboard.

#### Download and upgrade

Check for updates in Obsidian’s Community plugins settings. To upgrade manually, download `main.js`, `manifest.json` and `styles.css` from this release and replace those files in the plugin folder. Keep `data.json`. Requires Obsidian 1.11.4 or later.

## 2.10.1 - 2026-12-15
<!-- release-type: fix -->
### 2.10.1 · 修复短链接识别错误和知识梳理卡住的问题

### 中文

类型：修复

#### 更新内容

- 整理知识时，旧笔记里的来源链接如果只写了文件名，EchoInk 以前可能认不出来，导致整理中断。现在，只要能确定链接指向哪份资料，就能继续整理。
- 梳理知识体系时，如果还有任务在维护同一张知识地图，EchoInk 会告诉你要先完成哪项任务。原方案失效时，可以重新生成方案，避免点「继续」后又在同一处中断。

#### 如何使用

看到维护提示，点「查看维护任务」。完成相关任务后，回到梳理会话点「继续」。如果提示原方案已失效，点「重新梳理」，在新会话里确认新方案。

#### 下载与升级

在 Obsidian 的第三方插件页检查更新。手动升级时，从本页下载 `main.js`、`manifest.json` 和 `styles.css`，替换插件目录里的同名文件，保留 `data.json`。需要 Obsidian 1.11.4 或更新版本。

### English

**2.10.1 · Fixes for short source links and stalled knowledge organization**

Type: Fixes

#### What's new

- EchoInk could stop updating an older note if a source link contained only the file name. It now recognizes the link when it can identify the source unambiguously.
- When another task is updating the same knowledge map, EchoInk now tells you which task to finish first. If the proposal is out of date, you can generate a new one instead of repeatedly resuming a task that cannot finish.

#### How to use

Select “View maintenance” and finish the listed tasks. Return to the original conversation and select “Continue”. If the proposal is out of date, select “Reorganize” and confirm the new proposal in the new conversation.

#### Download and upgrade

Check for updates in Obsidian’s Community plugins settings. To upgrade manually, download `main.js`, `manifest.json` and `styles.css` from this release and replace those files in the plugin folder. Keep `data.json`. Requires Obsidian 1.11.4 or later.

## 2.10.0 - 2026-12-13
<!-- release-type: feat -->
### 2.10.0 · 工作台新增 Life 模式

![EchoInk 2.10.0 工作台新增 Life 模式](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.10.0/assets/releases/echoink-agent-2.10.0-release.png)

### 中文

类型：新功能

#### 更新内容

- **在桌面工作台切换到 Life。** 查看人生刻度、重要日子、日记里的情绪和身体记录、写作时段与年度足迹。也可以在这里勾掉今天到期的待办，打开等你回答的会话。
- **大库打开和长列表浏览更轻。** 工作台先显示任务和已经读到的待办，知识提醒随后补齐。编辑长笔记、浏览历史对话或滚动任务时，插件减少重复读盘和画面更新。
- **任务能保留更多可用结果。** 日记和待办整理会保留输出里有效的条目。日记整理能识别明确的中文日期。对话被打断后，重新打开可以看到已经收到的内容。

#### 如何使用

打开桌面「工作台」，点标题下方的「Life」。想每次打开都进 Life，到「设置 → 通用 → 工作台 Life 模式 → 启动首页」更改。情绪和身体记录随日记整理生成，可在「设置 → 模块 → 日记」开启。

#### 下载与升级

在 Obsidian 的第三方插件页检查更新。手动升级时，从本页下载同一版本的 `main.js`、`manifest.json` 和 `styles.css`，替换插件目录里的同名文件，保留 `data.json`。需要 Obsidian 1.11.4 或更新版本。

### English

**2.10.0 · Life mode comes to the workbench**

Type: New

#### What's new

- **Switch to Life in the desktop workbench.** See your lifespan, important dates, mood and health records from your journal, writing rhythm, and yearly activity. You can also check off to-dos due today or open conversations waiting for your answer.
- **Less overhead in large vaults and long lists.** The workbench shows tasks and loaded to-dos first, then fills in Knowledge Base reminders. EchoInk does less repeated reading and rendering as you edit long notes, browse past conversations, or scroll through tasks.
- **Keep more of the useful work a task produces.** Journal and to-do organization keeps valid items in the output. Journal organization recognizes explicit dates written in Chinese. Reopen an interrupted conversation to see the reply text that already arrived.

#### How to use

Open the desktop Workbench and select Life under its title. To open in Life by default, go to Settings → General → Workbench Life mode → Startup. Mood and health records are created during journal organization, which you can enable under Settings → Modules → Journal.

#### Download and upgrade

Check for updates in Obsidian's Community plugins settings. For a manual update, download `main.js`, `manifest.json`, and `styles.css` from this release, replace the matching files in the plugin folder, and keep `data.json`. Requires Obsidian 1.11.4 or later.

## 2.9.8 - 2026-12-09
<!-- release-type: fix -->
### 2.9.8 · 改密码后可恢复云同步

### 中文

类型：修复

#### 更新内容

- 在「账号与会员」里点「设置密码」或「修改密码」，会打开官网会员中心的安全设置。
- 修改或重置密码后，云同步会暂停，本机文件会保留。请把使用云同步的设备都升级到 2.9.8。同步提示输入密码时，在「账号与会员 → 云同步」输入新密码，点「开启云同步」。如果提示重新登录，先用新密码登录。
- 修复知识库整理可能卡在检查重复资料的问题，改善中断后继续整理的稳定性。
- 修复 iPhone 和 iPad 上待办列表的长标题溢出，以及英文界面把连续签到礼物显示成中文的问题。

#### 下载与升级

在 Obsidian 的第三方插件页检查更新。手动升级时，从本页下载同一版本的 `main.js`、`manifest.json` 和 `styles.css`，替换插件目录里的同名文件，保留 `data.json`。需要 Obsidian 1.11.4 或更新版本。

### English

**2.9.8 · Resume cloud sync after changing your password**

Type: Fixes

#### What's new

- Select Set password or Change password in Account and membership to open the security settings on the EchoInk website.
- Changing or resetting your password pauses cloud sync and keeps your local files. Update every device that uses cloud sync to 2.9.8. When sync asks for your password, open Account and membership → Cloud sync, enter the new password, and select Turn on cloud sync. If prompted to sign in again, use your new password.
- Fixed a stall while Knowledge Base organization checks for duplicate sources and made it more reliable to resume interrupted work.
- Fixed long titles overflowing in the to-do list on iPhone and iPad, and fixed the check-in streak gift appearing in Chinese in the English interface.

#### Download and upgrade

Check for updates in Obsidian's Community plugins settings. For a manual update, download `main.js`, `manifest.json`, and `styles.css` from this release, replace the matching files in the plugin folder, and keep `data.json`. Requires Obsidian 1.11.4 or later.

## 2.9.7 - 2026-12-04
<!-- release-type: feat -->
### 2.9.7 · 手机小echo与资料整理

![EchoInk 2.9.7 手机小echo与资料整理](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.9.7/assets/releases/echoink-agent-2.9.7-release.png)

### 中文

类型：新功能

#### 更新内容

- **在 iPhone 和 iPad 上用小echo。** 登录 EchoInk 后，在对话的模型菜单选择小echo。无需另配 API Key，有 AI 点数就能用，回答会边生成边显示。点数不足时只弹一次通知，也可以从通知打开「账号与会员」。
- **在手机和平板上整理知识库资料。** 打开「工作台 → 知识库 → 整理资料」，每批最多选 3 篇 Markdown。用当前默认模型整理，完成后可从「最近整理」查看新建或更新的 Wiki。切到后台或中途退出后，可回原设备继续。
- 修复 Obsidian 1.16 移动界面相关的跨窗口显示与交互问题，包括侧栏里的问题上报弹窗。
- 电脑端重新打开对话时定位到最新消息。电脑、iPhone 和 iPad 编辑长待办标题时会自动换行。
- 修复部分 OpenAI 推理模型因请求参数被拒绝的问题，以及带 Windows 换行格式的资料回写属性后无法继续整理的问题。

#### 下载与升级

在 Obsidian 的第三方插件页检查更新。手动升级时，下载同一版本的 `main.js`、`manifest.json` 和 `styles.css`，替换插件目录里的同名文件，保留 `data.json`。需要 Obsidian 1.11.4 或更新版本。移动端仍为 Beta，Obsidian 1.16 的原生界面待真机验证。

### English

**2.9.7 · Xiaoecho and knowledge organization on mobile**

Type: New

#### What's new

- **Use Xiaoecho on iPhone and iPad.** Sign in to EchoInk and select Xiaoecho in the chat model picker. With available AI credits, you can use it without a separate API key and see replies as they are generated. When credits run out, one notification offers a shortcut to Account and membership.
- **Organize Knowledge Base sources on your phone or tablet.** Open Workbench → Knowledge → Organize sources and select up to three Markdown notes per batch. EchoInk uses your default model. See the new or updated Wiki pages in Recent organization. If you leave the app or stop partway through, resume on the same device.
- Fixed cross-window display and interaction issues related to the Obsidian 1.16 mobile interface, including the report dialog in the sidebar.
- Reopening a conversation on desktop jumps to its latest message. Long to-do titles wrap while you edit them on desktop, iPhone, and iPad.
- Fixed rejected requests for some OpenAI reasoning models and a problem resuming organization after saving properties to source notes with Windows line endings.

#### Download and upgrade

Check for updates in Obsidian's Community plugins settings. For a manual update, download `main.js`, `manifest.json`, and `styles.css` from the same release, replace the matching files in the plugin folder, and keep `data.json`. Requires Obsidian 1.11.4 or later. Mobile remains in beta. The native Obsidian 1.16 interface still needs testing on physical devices.


## 2.9.6 - 2026-11-28
<!-- release-type: fix -->
### 2.9.6 · 修复云同步与知识库问题

### 中文

类型：修复

#### 更新内容

- 云同步遇到写不进本机的文件时，会提示并重试该文件，其他文件继续同步。
- 旧知识升级停在「没做完」时，可以直接查看「未处理原因」。点「继续升级」会按当前内容重新检查，也可以点「结束升级」。插件自动生成的索引导航链接不会再被误报为「没有找到来源」。
- 知识库里的收件箱数量、知识地图的空状态，以及电脑、手机和平板工作台的待整理提醒，都只计算还没整理的资料。

#### 下载与升级

在 Obsidian 的第三方插件页检查更新。手动升级时，从本页下载同一版本的 `main.js`、`manifest.json` 和 `styles.css`，替换插件目录里的同名文件，保留 `data.json`。需要 Obsidian 1.11.4 或更新版本。

### English

**2.9.6 · Cloud sync and Knowledge Base fixes**

Type: Fixes

#### What's new

- If cloud sync can't save a file on your device, it shows a message and retries that file while the rest keep syncing.
- If a legacy knowledge upgrade stops before finishing, the reasons are visible by default. Select Continue upgrade to retry using your current content, or select End upgrade. Navigation links generated by EchoInk are now excluded from missing-source reports.
- The Knowledge Base inbox count, the Knowledge Map empty state, and workbench reminders on desktop, phone, and tablet now count only items that still need organizing.

#### Download and upgrade

Check for updates in Obsidian's Community plugins settings. For a manual update, download `main.js`, `manifest.json`, and `styles.css` from this release, replace the matching files in the plugin folder, and keep `data.json`. Requires Obsidian 1.11.4 or later.


## 2.9.5 - 2026-11-25
<!-- release-type: feat -->
### 2.9.5 · 工作台改版，更新有礼

![EchoInk 2.9.5 工作台改版，更新有礼](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.9.5/assets/releases/echoink-agent-2.9.5-release.png)

### 中文

类型：新功能

#### 更新内容

- **打开工作台领取更新礼物。** 登录 EchoInk 后，在电脑、iPhone 或 iPad 的工作台点「领取礼物」。符合条件的账号可领一次 100 AI 点数，从领取起 30 天内有效。如果有已经到账的签到补发，礼物入口也会显示到账记录。
- **在对话旁看点数余额。** 电脑端的对话输入区上方可以展开 AI 点数面板。领取礼物和使用小echo 后，可以就地看余额变化。模型菜单把消耗 EchoInk 点数的小echo 和其他模型分组。工作台也会向部分用户显示「支持作者」，点击会打开 GitHub。
- **从工作台看进度，把事情交给负责人。** 电脑端概览把提醒、待确认、今日待办、正在进行和未完成分开。各模块标题栏有交给负责人的操作，例如在日记页点「回顾今日」，或在知识库点「整理 Inbox」。
- **给不同 Agent 配不同模型。** 打开 Agent 编辑页，可以跟随当前对话的模型，也可以指定模型和该模型支持的思考强度。也可为它选择自建 Skill 和 MCP 工具。
- **模块分工用来决定优先交给谁。** 普通 Agent 可在当次权限允许的范围内读写仓库里的普通文件夹和模块目录。专家仍有专属权限范围，PRO、模块开关和审批继续生效。电脑端也可请总助查找 Obsidian 插件，安装前会请你确认。
- **从一个月的日记看看自己的写作倾向。** 电脑端某月有至少 8 篇正文满 100 字的日记时，可以点月份旁的人格入口。登录后主动生成，可把结果存成笔记或保存为分享卡。
- **修复两处卡住的问题。** 知识库整理可以验证文件名里含百分号的来源。多个 Obsidian CLI 调用并发时，读操作超时会结束等待，工具卡也能正确收尾。

#### 下载与升级

在 Obsidian 的第三方插件页检查更新。手动升级时，从本页下载同一版本的 `main.js`、`manifest.json` 和 `styles.css`，替换插件目录里的同名文件，保留 `data.json`。需要 Obsidian 1.11.4 或更新版本。

### English

**2.9.5 · A redesigned workbench and an update gift**

Type: New

#### What's new

- **Claim your update gift from the workbench.** Sign in to EchoInk and select Claim gift on desktop, iPhone, or iPad. Eligible accounts can claim 100 AI points once. They expire 30 days after claiming. If missed check-in points have already been credited to your account, the same entry shows the receipt.
- **See your AI points while you chat.** On desktop, expand the points panel above the message field to see your balance change after a gift or a Xiaoecho request. The model picker groups Xiaoecho models that use EchoInk points separately from other models. The desktop workbench may also show a Support the developer prompt that opens GitHub when selected.
- **See what's in progress and hand work to the right Agent.** The desktop workbench groups reminders, items awaiting confirmation, today's to-dos, work in progress, and unfinished tasks. Module headers offer shortcuts to their assigned Agents, such as Review today in Journal and Organize Inbox in Knowledge Base.
- **Choose a model for each Agent.** In the Agent editor, follow the current conversation or choose a specific model and a supported reasoning level. You can also choose custom Skills and MCP tools for each Agent.
- **Module assignments decide who gets the work first.** Regular Agents can read and write ordinary folders and module folders within the permissions of the current task. Experts keep their own limits. PRO access, module switches, and approvals still apply. On desktop, you can ask the Chief of Staff to find an Obsidian plugin and confirm before it installs it.
- **Explore your writing tendencies from a month of journal entries.** On desktop, the persona entry appears next to the month when at least eight entries have 100 characters of body text each. Sign in and choose to generate a result, then save it as a note or share card.
- **Two fixes for stalled work.** Knowledge organization now verifies sources whose file names contain a percent sign. When several Obsidian CLI calls run at once, a read that times out ends the wait and its tool card can finish cleanly.

#### Download and upgrade

Check for updates in Obsidian's Community plugins settings. For a manual update, download `main.js`, `manifest.json`, and `styles.css` from this release, replace the matching files in the plugin folder, and keep `data.json`. Requires Obsidian 1.11.4 or later.


## 2.9.4 - 2026-11-24
<!-- release-type: fix -->
### 2.9.4 · 修复财务总览金额显示

### 中文

类型：修复

#### 更新内容

- 财务总览里的金额保持在一行。打开总览时，页面也不会再反复跳动。
- 电脑上的财务总览调大了主要金额的字号，扫一眼就能找到关键数字。

#### 下载与升级

在 Obsidian 的第三方插件页检查更新。手动升级时，从本页下载同一版本的 `main.js`、`manifest.json` 和 `styles.css`，替换插件目录里的同名文件，保留 `data.json`。需要 Obsidian 1.11.4 或更新版本。

### English

**2.9.4 · Finance overview display fixes**

Type: Fixes

#### What's new

- Amounts in the Finance overview stay on one line, and the page no longer jumps repeatedly when you open it.
- On desktop, the main amounts in the Finance overview are larger and easier to spot.

#### Download and upgrade

Check for updates in Obsidian's Community plugins settings. For a manual update, download `main.js`, `manifest.json`, and `styles.css` from this release, replace the matching files in the plugin folder, and keep `data.json`. Requires Obsidian 1.11.4 or later.


## 2.9.3 - 2026-11-24
<!-- release-type: feat -->
### 2.9.3 · 新待办，财务改版

![EchoInk 2.9.3：新待办，财务改版](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.9.3/assets/releases/echoink-agent-2.9.3-release.png)

### 中文

类型：新功能

#### 更新内容

- **把待办按时间排好。** 在电脑、iPhone 和 iPad 上，新列表按逾期、今天、明天、7 天内、以后和没有日期分组。快速添加时，输入「明天 下午3点 写周报 #工作 /年度项目 @小林」，就能带上日期、时间、库里已有的分类和项目，以及相关人员。分类可以设颜色，任务里可以加子任务；电脑端点开任务会在右侧显示详情。日历支持月、周、日视图，电脑端可以拖动改期，iPad 日历请打开任务修改日期。
- **记一笔、看本月额度、做月度结账。** PRO 财务分为「总览、明细、计划、报告」。总览可切换月和年，月历上的圆环显示每天额度用了多少。点「记一笔」可以用一句话填入账目，核对后保存。「计划」里可以确认识别出的固定支出，原来的「账单计划」改叫「专项预算」。「AI 分析」改叫「AI 结账报告」，按七节的固定顺序展示，空章节会略过。开启财务 AI 后，导入上月账单可为还没有报告的月份自动生成结账报告。
- **在电脑工作台里直接切换模块。** 从工作台打开日记、待办等模块会留在当前页。在「设置 → 基础设置 → 工作台导航」可以调整顺序、隐藏不用的入口。
- **新增 OpenCode Go 套餐选项。** 在电脑和手机的模型设置里可以选择 OpenCode Go 并填写该服务的 API Key。服务商返回未订阅或额度用完时，插件会提示检查套餐或额度。
- **投稿后能看到审核进度和结果。** 在电脑、iPhone 和 iPad 上，登录投稿时使用的账号，从自建 Agent 的「投稿到专家团」入口查看投稿回执和审核原因。专家大厅和资讯会随插件语言显示英文内容。
- **手机上的任务更容易接着做。** 快速重开不会再误把同一份资料当成冲突。资料确实被改过时，会集中提示一次，可以点「重新加载任务」。
- **长任务碰到上下文上限时可以继续。** 整理资料等任务在开局或进行中接近上限时，会先压缩已有内容再接着做。服务端提示对话消息太多时，插件会压缩后重发。
- **保存个人记忆时会检查类型。** 类型不符合要求的记录会在写入前被拦下。

#### 下载与升级

在 Obsidian 的第三方插件页检查更新。手动升级时，从本页下载同一版本的 `main.js`、`manifest.json` 和 `styles.css`，替换插件目录里的同名文件，保留 `data.json`。需要 Obsidian 1.11.4 或更新版本。

### English

**2.9.3 · New to-dos and redesigned finance**

Type: New

#### What's new

- **See your to-dos grouped by date.** On desktop, iPhone, and iPad, the list groups tasks into Overdue, Today, Tomorrow, Next 7 Days, Later, and No Date. In Quick Add, include a date, time, an existing `#category` and `/project`, and an `@person` in one line. Set category colors and add subtasks. On desktop, selecting a task opens its details on the right. The calendar has month, week, and day views. Drag a task to reschedule it on desktop, or open the task and change its date on iPad.
- **Log expenses, see your daily allowance, and close out the month.** PRO Finance has four pages: Overview, Ledger, Plan, and Reports. Switch the overview between month and year, and read the rings on the monthly calendar to see how much of each day's allowance you've used. The quick entry field lets you describe a transaction in one line, check the details, and save it. Review suggested recurring expenses in Plan, where Bill Plans are now called Special Budgets. AI Analysis is now AI Closing Report, with seven sections in a fixed order. Empty sections are skipped. With finance AI enabled, importing last month's transactions can generate a closing report if that month doesn't have one yet.
- **Switch modules inside the desktop workbench.** Open Journal, To-dos, and other modules in the same workbench tab. Go to Settings → Basic settings → Workbench navigation to reorder or hide entries.
- **Choose OpenCode Go in model settings.** You can select OpenCode Go and enter its API key on desktop and phone. If the provider reports that there is no subscription or that the allowance has run out, EchoInk prompts you to check your plan or allowance.
- **See how your expert submission is doing.** On desktop, iPhone, and iPad, sign in with the account you used to submit and check the receipt and review reason from Submit to Expert Hall in your custom Agent. The Expert Hall and News show English content when the plugin language is set to English.
- **Pick up tasks on your phone after reopening the app.** A quick reopen no longer flags unchanged materials as a conflict. When materials really changed, you'll see one prompt with a Reload task option.
- **Keep long tasks going when context fills up.** Tasks such as organizing sources can compress earlier material at the start or partway through and keep going. If the server reports too many messages, EchoInk compresses the conversation and resends the request.
- **Personal memory entries are checked before saving.** Entries with an invalid type are rejected before they are written.

#### Download and upgrade

Check for updates in Obsidian's Community plugins settings. For a manual update, download `main.js`, `manifest.json`, and `styles.css` from this release, replace the matching files in the plugin folder, and keep `data.json`. Requires Obsidian 1.11.4 or later.


## 2.9.2 - 2026-11-21
<!-- release-type: feat -->
### 2.9.2 · 专家可定制，也能投稿

![EchoInk 2.9.2：专家可定制，也能投稿](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.9.2/assets/releases/echoink-agent-2.9.2-release.png)

### 中文

类型：新功能

#### 更新内容

- **把聘来的专家调成你顺手的样子。** 可以改名字、换头像，给专家选用自己的 Skill 和 MCP 工具。新建 Agent 时，也可以把已有的人设直接粘贴进「人格」。
- **把做好的 Agent 投稿到专家团。** PRO 用户可以从自建 Agent 的编辑页提交，先预览人设、随稿 Skill 和公开署名。审核收录后，其他用户可以聘请，目录会显示作者和聘请人数。
- **Agent 的基础能力默认可用。** 对话、记忆、库内笔记、日记、知识整理和联网搜索沿用全局配置与当前权限。你主动关过的选项会保留。
- **外部 Agent 一次拿到当前任务的背景。** 桌面 EchoInk MCP 服务新增 `get_context`，一次返回已授权的画像、相关记忆和笔记片段。相同请求可短时间复用已筛选的结果；智能判断关闭或次数用完时，会返回候选清单，由外部 Agent 自行挑选。刚启动时如果笔记搜索超时，下一次会重新找。
- **整理日记卡住后可以接着做。** 修复日记作为资料来源时可能被误拦的问题。失败后点「继续」会接回原批，点「归档任务」可以收起失败任务并保留记录。
- **清理了 Obsidian 社区检查标出的样式和代码问题。**

#### 下载与升级

在 Obsidian 的第三方插件页检查更新。手动升级时，从本页下载同一版本的 `main.js`、`manifest.json` 和 `styles.css`，替换插件目录里的同名文件，保留 `data.json`。需要 Obsidian 1.11.4 或更新版本。

### English

**2.9.2 · Customize experts and submit your own**

Type: New

#### What's new

- **Make hired experts work the way you want.** Rename them, change their avatars, and give them your own Skills and MCP tools. When creating an Agent, paste an existing persona straight into the persona field.
- **Submit an Agent to the Expert Hall.** PRO users can submit a custom Agent from its edit page and preview its persona, included Skills, and public byline before sending it. Once approved, other users can hire it. The catalog shows the author and hire count.
- **Core Agent capabilities are available by default.** Chat, memory, vault notes, journals, knowledge organization, and web search still follow your global settings and permissions. Options you turned off stay off.
- **Give an external agent the background it needs in one call.** The desktop EchoInk MCP server's new `get_context` tool returns the authorized profile, relevant memories, and note excerpts. Repeated requests can reuse selected results for a short time. If smart judgment is off or has reached its allowance, the external agent receives candidates to review. If note search times out on startup, the next request searches again.
- **Pick up interrupted journal organization.** Fixed an issue that could block a journal used as source material. Choose Continue to resume the same batch or Archive task to clear the card and keep the record.
- **Addressed style and code issues flagged by Obsidian's Community checks.**

#### Download and upgrade

Check for updates in Obsidian's Community plugins settings. For a manual update, download `main.js`, `manifest.json`, and `styles.css` from this release, replace the matching files in the plugin folder, and keep `data.json`. Requires Obsidian 1.11.4 or later.


## 2.9.1 - 2026-11-21
<!-- release-type: fix -->
### 2.9.1 · 小echo 寒暄更省点

### 中文

类型：修复

#### 更新内容

- **小echo 寒暄更省点。** 在 auto 档发一句「你好」，实测约扣 0.02 点。实际扣点按模型和用量计算。
- **在工作台看更新。** 有新版本发布时，点「去更新」可打开 Obsidian 社区插件页。升级后，点「查看」即可阅读本版说明。版本信息和说明来自 EchoInk 官网。
- **长笔记整理更完整。** 修复了知识库整理长笔记时可能遗漏后半段的问题。需要跳过的资料会显示原因。
- **多批整理任务分组更准确。** 批次交错进行时，工作台会按每一批的实际进度归类。

### English

**2.9.1 · Spend fewer credits on quick greetings**

Type: Fixes

#### What's new

- **Quick greetings cost fewer xiaoecho credits.** Sending “Hello” in auto mode used about 0.02 credits in a test. Actual charges depend on the model and usage.
- **See updates in the workbench.** When a new version is released, choose Update to open the Obsidian Community plugins page. After upgrading, choose View to read the release notes. Version information and notes come from the EchoInk website.
- **Knowledge review covers long notes more reliably.** Fixed an issue that could leave the latter part of a long note unread. When a source is skipped, the review shows why.
- **Batch tasks are grouped more accurately.** When several review batches overlap, the workbench groups each one by its actual progress.

## 2.9.0 - 2026-11-19
<!-- release-type: feat -->
### 2.9.0 · 整库云同步，跨设备接着聊

![EchoInk 2.9.0：整库云同步，跨设备接着聊](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.9.0/assets/releases/echoink-agent-2.9.0-release.png)

### 中文

类型：新功能

#### 更新内容

- **整库云同步保留原来的目录层级。** 开启后可同步笔记、附件和空文件夹，可按子目录排除，也可关闭附件同步。在线设备之间的日常小改动通常可在秒级到达，断线恢复后继续同步。大文件和首次同步耗时取决于网速与文件量。电脑端工作台显示同步状态和用量。点笔记标题旁的云图标，可看本机与云端时间；发生冲突并保留旧版本时，可从本机版本记录恢复。
- **在这台设备接着聊。** 工作台的「其他设备的对话」可以查看已同步的会话。电脑端用对话弹窗打开，工具步骤折叠，较长对话先显示最新 30 条消息。点「在这台设备接着聊」会在本机总助下新建同名对话，带入已收到的聊天记录。手机和平板可从「一人公司」查看和接续。各端也能查看已同步的其他设备项目，项目仍在原设备运行。
- **在笔记旁批注、解释和翻译。** 电脑端阅读笔记时选中文字即可写评论，也能请 AI 解释、翻译、找相关笔记或在评论中 @Agent 追问。笔记评论需要登录并启用 PRO 权益，AI 操作使用所选模型的额度。
- **看清对话用了哪些记忆。** 对话会从已命中的记忆继续找直接相关的线索，展开「用了 N 条」可看来源及使用原因。记忆整理可按原话修正或关闭过时条目，固定条目也会留下修改记录，支持时可撤销。手机和平板补齐了来源、关联和纠错记录。
- **总助派活时可以开放文件夹。** 电脑端可在总助编辑页关闭这项默认开启的能力；手机和平板采用相同的任务权限规则，暂没有单独开关。模块目录仍由负责人写入，既有删除确认和付费模块权益继续适用。工作台每条建议也可以单独忽略，随后从工作台恢复。
- **对话发送、滚动和恢复更顺畅。** 手机端减少了发送时的界面等待，并修正底栏遮挡输入区的问题。普通对话会带上设备当前日期。修复恢复任务后新的笔记写入被误拦的问题。更新了智谱 GLM-5.3 的输出上限；电脑端遇到纯思考耗尽额度时会停止自动重试并给出提示。常见报错会说明下一步，上报问题需登录，导出仍可在本机完成。

#### 如何使用

在「设置 → 账号与会员」登录并启用设备，在「云同步」用同一个账号的密码开启同步。云同步默认关闭，需有效云同步权益，PRO 订阅含 1 GB。开启前可以调整同步范围。只想跨设备接着聊，也可用自己配置的同步工具同步 Vault 中的 `EchoInk/同步数据` 文件夹。

电脑端登录后，模型列表会提供小echo。小echo 无需单独填写模型 API Key，按线路和用量扣除账号内的 AI 点数。在工作台手动签到，按北京时间每连续 7 天可得 100 点，每自然月最多 400 点，获赠点数 30 天有效。使用自备模型时仍按对应服务商规则计费。

#### 下载与升级

需要 **Obsidian 1.11.4 及以上**。升级前完整备份 Vault、插件设置和数据。使用 EchoInk 云同步的设备请统一升级到 2.9.0 后再继续同步，旧版可能把空文件夹识别成同名空文件。通过 Obsidian 社区插件检查更新，或从[本次 Release](https://github.com/AKin-lvyifang/codex-echoink/releases/tag/2.9.0) 下载 **main.js、manifest.json、styles.css**，只替换 `.obsidian/plugins/codex-echoink/` 中这三个文件，保留原有设置和数据，再重新启用插件。**移动端仍为 Beta，本版新增与修复未经 iPhone/iPad 真机验证**。支持范围见 [README](https://github.com/AKin-lvyifang/codex-echoink/blob/2.9.0/README_CN.md)。自选模型与搜索服务由相应服务商另行计费。

### English

**2.9.0 · Sync your vault and pick up chats across devices**

Type: New

#### What's new

- **Cloud sync keeps your vault's folder structure.** Once enabled, it syncs notes, attachments, and empty folders. You can exclude subfolders or turn off attachment sync. Small edits typically reach other online devices within seconds. Sync resumes after a disconnect. Initial sync and large transfers depend on your connection and file volume. The desktop workbench shows sync status and storage used. Click the cloud icon in a note header to see local and cloud timestamps and restore a locally kept version if a conflict left one.
- **Pick up a chat on this device.** Conversations on other devices appears on the workbench after records sync. The new desktop dialog presents messages in chat order, folds tool steps, and shows the latest 30 messages first for longer conversations. Choose Continue on this device to open a new chat with the same title under your assistant and bring in the received history. On phones and tablets, open One-person company to view and resume chats. Each platform can also show synced projects from other devices, while the projects continue running on the original device.
- **Comment, explain, and translate in a note.** Select text in desktop reading view to add a comment, ask AI for an explanation or translation, find related notes, or @mention an agent in the thread. Note comments require sign-in and active PRO access on the device. AI actions use the selected model's allowance.
- **See which memories your chat used.** A chat can follow a relevant memory to directly related ones. Expand Memories used to see sources and why they were used. Memory review can update or close outdated entries based on the original conversation, with a change record for pinned entries too and undo when available. Phones and tablets now show sources, links, and correction history.
- **Your assistant can share folders when dispatching work.** On desktop you can turn off this default-on option in the assistant editor. Phones and tablets use the same task permissions and currently have no switch. Module owners still control writes to their folders, with existing delete confirmations and paid-module requirements. You can also dismiss individual workbench suggestions and restore them later.
- **Sending, scrolling, and resuming feel smoother.** On mobile, input responds sooner after you tap Send, and a layout fix keeps the floating bar clear of the input area. Chats include the device's current date. Resuming a task no longer incorrectly blocks new note writes. GLM-5.3 uses its updated output limit. On desktop, retries stop with a notice if reasoning uses all available output. Common errors show what to do next. Sending a report requires sign-in, while local export remains available.

#### How to use

Sign in and activate the device under Settings → Account & membership. Then enable Cloud Sync on each device with the password for the same account. Sync is off by default and requires an active sync entitlement. PRO subscriptions include 1 GB. Review the sync scope before enabling it. To continue chats with a sync service you already use, include the vault's `EchoInk/同步数据` folder.

On desktop, xiaoecho appears in the model list after sign-in. It needs no separate model API key and uses your account's AI credits based on the model tier and usage. Check in manually on the workbench to earn 100 credits for each seven-day streak, up to 400 per calendar month, based on Beijing time. Reward credits expire after 30 days. Your own model service still bills according to its terms.

#### Download and upgrade

Requires **Obsidian 1.11.4 or later**. Back up your complete vault, plugin settings, and data before upgrading. Update all devices using EchoInk Cloud Sync to 2.9.0 before resuming sync. An older version may interpret an empty folder as an empty file with the same name. Check for updates in Obsidian's community plugins, or download **main.js, manifest.json, and styles.css** from [this release](https://github.com/AKin-lvyifang/codex-echoink/releases/tag/2.9.0). Replace only those three files in `.obsidian/plugins/codex-echoink/`, keep existing settings and data, and re-enable the plugin. **Mobile remains in Beta. This version's additions and fixes have not been verified on physical iPhone or iPad devices.** See the [README](https://github.com/AKin-lvyifang/codex-echoink/blob/2.9.0/README.md) for supported features. Your selected model and search service providers bill separately.

## 2.8.10 - 2026-11-06
<!-- release-type: feat -->
### 2.8.10 · 一人公司开工

![EchoInk 2.8.10：一人公司开工](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.8.10/assets/releases/echoink-agent-2.8.10-release.png)

### 中文

类型：新功能

#### 更新内容

- **总助可以带着角色 Agent 一起做项目。** 小事直接派给员工，多人配合的事先给你开工卡，列出分工、里程碑和验收标准，点「开工」后再执行。需要回答的问题与写入审批集中在「等你定」，项目页可以查看进度、员工记录与产出。一人公司在电脑、iPhone 和 iPad 提供入口；移动端仍为 Beta，项目和员工会话暂不跨设备查看、接续，手机只在 App 前台推进项目。
- **每个模块有明确的负责人。** 在 Agent 设置中给日记、待办、财务等模块指定角色 Agent；无人负责时先选人，再启动任务。总助负责读取资料、派活和收汇报，内容交给员工执行。总助编辑页可选「我来审批」或「总助审批」，默认由你审批，删除始终需要你确认。负责人和一人公司本身不要求 PRO，财务、专家聘请等原有 PRO 限制仍然适用。
- **电脑端可以梳理知识体系、给知识库做体检。** 按领域查看地图、选择知识树方案，确认后写入；新增知识可归入已有树，保留手写内容。体检分快查与深查，可检查链接、分类、重复或过时内容，再预览、确认适用的修复。深查和体系梳理需要调用你配置的模型，模型判断可能遗漏或误判，修改前请核对。
- **电脑端新增记忆星图，记忆也有了活跃与淡出。** 从「设置 → 记忆」打开记忆页，查看画像、记忆及来源，修正内容或固定重要记忆。固定的记忆保留在核心，其他记忆按类型、时间和使用情况调整活跃度；淡出只退出自动召回，不会删除，仍可搜索、恢复。桌面与移动共用相关性和生命周期规则，桌面自动召回增加按当前问题挑选相关记忆；星图暂只在电脑端提供。
- **手机和平板可以边收边显示回答与思考。** 在模型服务参数中设置「流式输出」；有思考内容时，先展开显示，正文开始后自动收起，也可手动开合。流式是否可用取决于服务商，连接被拦时可关闭流式，改为整段接收。本版修复 iOS 上 HTML 扩展名冲突可能导致插件加载失败的问题，并调整输入框对悬浮底栏和键盘的避让；这些改动未经 iPhone/iPad 真机验证。
- **长时间循环调用工具会自动停止。** 到达上限时保留中断提示，可发送「继续」接着做。命令行未启用时会正确提示不可用，不再误报连错笔记库。记忆设置集中到独立分组，导航图标在点击时播放动效。

#### 如何使用

打开 EchoInk 设置中的 Agent，为需要使用的模块指定负责人，再回到总助交代任务。复杂任务先核对开工卡，确认后点「开工」；到工作台的「等你定」处理问题与审批。想调整员工审批方式，进入总助编辑页；选择总助审批后，拿不准的事项仍会交给你。

电脑端从知识库页进入体系梳理或体检，先看建议与修复预览，再确认写入。从「设置 → 记忆」打开记忆页查看星图。记忆星图、知识库体检和体系梳理不要求 PRO；调用模型使用你自己的额度。手机流式输出在对应模型服务的参数中设置，不支持的服务可保留整段回答。

#### 下载与升级

需要 **Obsidian 1.11.4 及以上**。升级前完整备份 Vault、插件设置和数据，多设备请统一升级到 2.8.10。通过 Obsidian 社区插件检查更新，或从[本次 Release](https://github.com/AKin-lvyifang/codex-echoink/releases/tag/2.8.10) 下载 **main.js、manifest.json、styles.css**，只替换 `.obsidian/plugins/codex-echoink/` 中这三个文件，保留原有设置和数据，再重新启用插件。**移动端仍为 Beta，本版新增与修复未经 iPhone/iPad 真机验证**；支持范围见 [README](https://github.com/AKin-lvyifang/codex-echoink/blob/2.8.10/README_CN.md)。模型与搜索服务的费用由相应服务商另行收取。

### English

**2.8.10 · Start your one-person company**

Type: New

#### What's new

- **Your assistant can coordinate role agents on projects.** Small jobs go directly to an employee; work involving several roles starts with a proposal showing assignments, milestones, and acceptance criteria. Execution begins only after you click Start. Questions and write approvals appear together under Pending decisions, while the project page shows progress, employee records, and outputs. The workflow is available on desktop, iPhone, and iPad. Mobile remains in Beta: projects and employee conversations cannot yet be viewed or resumed across devices, and mobile projects advance only while the app is in the foreground.
- **Assign an owner to each module.** Choose role agents for Journal, To-dos, Finance, and other modules in Agent settings. If a module has no owner, choose one before starting its agent task. The assistant reads, delegates, and receives reports; employees carry out content work. In the assistant editor, choose manual approval or assistant approval. Manual is the default, and deletions always require your confirmation. Module ownership and the company workflow do not require PRO; existing PRO requirements for Finance, expert hiring, and other paid features still apply.
- **Organize knowledge systems and run checkups on desktop.** View domain maps, choose a knowledge-tree proposal, and confirm before writing it. New knowledge can join existing trees while handwritten content stays intact. Quick and deep checkups inspect issues such as links, classification, duplicate content, or outdated material, with previews and confirmation for supported repairs. Deep checkups and system organization use your configured model. Model judgments can miss issues or be wrong; review proposed changes.
- **A desktop memory constellation shows what is remembered.** Open the memory page from Settings → Memory to inspect your profile, memories, and sources, correct content, or pin important memories. Pinned memories stay at the core; others change activity according to type, time, and use. Faded memories leave automatic recall without being deleted and remain searchable and restorable. Desktop and mobile share relevance and lifecycle rules, and desktop automatic recall now selects memories for the current question. The constellation is desktop-only for now.
- **Stream answers and reasoning on phones and tablets.** Set Streaming output in the model service parameters. Reasoning opens while it arrives and collapses when the answer begins; you can also toggle it yourself. Streaming depends on provider support. If the connection is blocked, turn streaming off to receive complete answers instead. This release also fixes an iOS HTML-extension conflict that could prevent plugin loading and adjusts the input area around floating navigation and the keyboard. These changes have not been verified on physical iPhone or iPad devices.
- **Repeated tool calls now stop at a limit.** An interruption message remains, and you can send Continue to resume. A disabled command-line interface is correctly reported as unavailable instead of being mistaken for the wrong vault. Memory settings have their own group, and navigation icons animate when clicked.

#### How to use

Open Agent in EchoInk settings, assign owners to the modules you use, and give the assistant a task. For a complex task, review the proposal and click Start. Handle questions and approvals under Pending decisions on the workbench. Change employee approval mode in the assistant editor; uncertain decisions still return to you when assistant approval is enabled.

On desktop, open system organization or checkups from Knowledge, review the suggestions and repair preview, and confirm changes. Open Settings → Memory for the constellation. Memory constellation, knowledge checkups, and system organization do not require PRO; model calls use your own credits. Configure mobile streaming in each model service's parameters, or keep complete answers for unsupported services.

#### Download and upgrade

Requires **Obsidian 1.11.4 or later**. Back up your complete vault, plugin settings, and data before upgrading, and upgrade every device to 2.8.10. Check for updates in Obsidian's community plugins, or download **main.js, manifest.json, and styles.css** from [this release](https://github.com/AKin-lvyifang/codex-echoink/releases/tag/2.8.10). Replace only those three files in `.obsidian/plugins/codex-echoink/`, keep existing settings and data, and re-enable the plugin. **Mobile remains in Beta; this version's additions and fixes have not been verified on physical iPhone or iPad devices.** See the [README](https://github.com/AKin-lvyifang/codex-echoink/blob/2.8.10/README.md) for supported features. Model and search providers bill their services separately.

## 2.8.9 - 2026-11-01
<!-- release-type: feat -->
### 2.8.9 · 开局一键设置

![EchoInk 2.8.9：开局一键设置](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.8.9/assets/releases/echoink-agent-2.8.9-release.png)

### 中文

类型：新功能

#### 更新内容

- **开局可以一键设置。** 电脑端新增全自动、半自动和手动三条路线。全自动先列出目录、资料来源与保存位置，确认后再设置；半自动让你先调整选择。已有笔记留在原位，完成后会生成一份说明本次设置的新手指南。模型 API Key 仍需自己准备，也可以留空跳过，稍后再连接。
- **对话里可以生成 Excalidraw 手绘图。** 在电脑端「+」菜单选择 Excalidraw，或直接在对话中说明要画图；也可从笔记生成入口选择手绘图。支持白底和黑板，确认后保存为可继续编辑的图。需要安装并启用 Excalidraw 2.29 或更新版本，以及支持工具调用的模型；此功能不要求 PRO，调用模型仍使用你自己的额度。
- **日记可以沿用自己的命名格式。** 选择预设或自定义年月日与目录格式，先看预计路径。旧日记可以预览整理计划，确认后移动，保留整理记录并支持撤销；同日多篇、位置冲突或文件已变动时会跳过并说明。需要 AI 辨认日期的内容由你主动选择发送，才会消耗模型额度。
- **电脑端可以聘请专家 Agent（PRO）。** 浏览专家介绍，聘请后从头像继续对话，解聘后也能保留原对话。专家可在自己的工作区创建文件并预览 HTML；聘请和使用需要有效 PRO 及本机授权，模型费用另计。
- **工作台可以显示所选城市的天气。** 在设置中自行搜索并选择城市，展示近期天气估计，不读取设备定位。天气来自 MET Norway，经 echoink.cn 提供；天气与城市来源说明可在设置中查看。
- **收藏与 AI 产出的位置分开设置。** 链接收藏、图片、保存的回答和生成内容各用对应位置。收藏结果只提示，不再往对话里加一条消息，也不会打断正在运行的会话。
- **工作台派发与提醒恢复正常。** 从工作台交给 Agent 的任务能正确开始，失败时有可操作的入口；派发后提醒收起，任务归属在重启后保留。知识关联的后台进度集中在工作台。
- **普通笔记读取和模型输出限制更顺手。** 没有设置知识库目录时，对话仍可按权限搜索、读取普通笔记；知识库问答继续按其设置范围工作。部分未识别模型的输出上限报错会自动适配后重试，Canvas 遇到截断也会尝试精简重试，仍可能受模型和服务商限制。
- **会员页写清早鸟买断信息。** 价格与活动截止时间跟随服务端商品信息显示；PRO 不包含模型额度，实际活动以官网为准。

#### 如何使用

在电脑端工作台的入门卡片或设置提醒中打开开局引导，选择「全自动」或「半自动」，核对清单后再确认。填写 Key 时会调用一次模型测试连接；留空不会连接模型。目录设置和生成新手指南本身不调用模型。半自动里的资料提炼默认关闭，主动开启后会将所选资料发送给模型并消耗额度。完成后先看自动打开的指南；需要恢复目录设置时，进入「设置 → 知识库 → 目录管理 → 恢复」。资料提炼产生的内容不随目录恢复撤销。

旧日记整理先查看移动计划，再确认执行。AI 辨认日期是可选步骤；整理与撤销均保留发生冲突或后来改动的文件，不强行覆盖。手绘图仅支持电脑端，手机和平板不提供该入口。

#### 下载与升级

需要 **Obsidian 1.11.4 及以上**。升级前完整备份 Vault、插件设置和数据，多设备请统一升级到 2.8.9。通过 Obsidian 社区插件检查更新，或从[本次 Release](https://github.com/AKin-lvyifang/codex-echoink/releases/tag/2.8.9) 下载 **main.js、manifest.json、styles.css**，只替换 `.obsidian/plugins/codex-echoink/` 中这三个文件，保留原有设置和数据，再重新启用插件。**移动端仍为 Beta，本版未完成手机真机验收**；支持范围见 [README](https://github.com/AKin-lvyifang/codex-echoink/blob/2.8.9/README_CN.md)。模型与搜索服务的费用由相应服务商另行收取。

### English

**2.8.9 · One-click setup to get started**

Type: New

#### What's new

- **Set up your vault with a guided start.** Desktop now offers automatic, guided, and manual routes. Automatic setup shows directories, source folders, and save locations before you confirm; guided setup lets you adjust the choices first. Existing notes stay where they are, and a starter guide explains the completed setup. You still supply your own model API key, or leave it blank and connect later.
- **Create editable Excalidraw drawings in conversations.** Choose Excalidraw from the desktop **+** menu, ask for a drawing in conversation, or select the drawing format when generating from notes. Choose a white or blackboard style and confirm before saving. Requires Excalidraw 2.29 or later, enabled, and a model supporting tool calls. PRO is not required; model calls use your own provider credits.
- **Keep your preferred journal naming format.** Choose a preset or customize date and folder patterns, with a path preview. Preview and confirm moves for older journals, with saved move records and undo. Multiple journals for the same date, path conflicts, and changed files are skipped with an explanation. Optional AI date identification sends only the content you choose and consumes model credits.
- **Hire expert agents on desktop (PRO).** Browse introductions, hire an expert, and continue from its avatar. Conversations remain after dismissal. Experts can create files in their workspace and preview HTML. Hiring and use require active PRO and device authorization; model usage is billed separately.
- **Show weather for your chosen city.** Search for and select a city in settings to display a near-term weather estimate without reading device location. Weather comes from MET Norway through echoink.cn, with weather and city-source information available in settings.
- **Set separate locations for captures and AI outputs.** Link captures, images, saved answers, and generated content use their respective destinations. Capture feedback no longer adds a conversation message or interrupts a running session.
- **Restored workbench dispatch and reminders.** Tasks handed to an agent start correctly and provide an action when they fail. Reminders hide after dispatch, and task ownership survives a restart. Background knowledge-linking progress appears on the workbench.
- **Easier ordinary-note access and model output handling.** Conversations can search and read ordinary notes within their permissions before Knowledge folders are configured; Knowledge Q&A retains its configured scope. Some output-limit errors from unrecognized models adapt and retry automatically. Truncated Canvas generation can retry with a smaller result; model and provider limits still apply.
- **Clearer early-bird lifetime information.** Membership screens display prices and offer end dates from the server's product information. PRO does not include model credits; see the website for the current offer.

#### How to use

On desktop, open setup from the workbench starter card or setup reminder, choose the automatic or guided route, and review the plan before confirming. Entering a key makes one model call to test the connection; leaving it blank skips the connection. Directory setup and starter-guide generation do not call a model. Source extraction in guided setup is off by default; enabling it sends the selected sources to your model and consumes credits. Read the guide that opens when setup finishes. To restore directory settings, open **Settings → Knowledge → Directory management → Restore**. Restoring directories does not undo content produced by extraction.

For older journals, review the move plan before confirming. AI date identification is optional. Both organization and undo preserve conflicting or subsequently changed files rather than overwriting them. Excalidraw drawing is desktop-only; the entry is unavailable on phones and tablets.

#### Download and upgrade

Requires **Obsidian 1.11.4 or later**. Back up your complete vault, plugin settings, and data before upgrading, and upgrade every device to 2.8.9. Check for updates in Obsidian's community plugins, or download **main.js, manifest.json, and styles.css** from [this release](https://github.com/AKin-lvyifang/codex-echoink/releases/tag/2.8.9). Replace only those three files in `.obsidian/plugins/codex-echoink/`, keep existing settings and data, and re-enable the plugin. **Mobile remains in Beta; this version has not completed phone hardware acceptance.** See the [README](https://github.com/AKin-lvyifang/codex-echoink/blob/2.8.9/README.md) for supported features. Model and search providers bill their services separately.

## 2.8.8 - 2026-10-29
<!-- release-type: feat -->
### 2.8.8 · 日记自动变待办和账单

![EchoInk 2.8.8：日记自动变待办和账单](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.8.8/assets/releases/echoink-agent-2.8.8-release.png)

### 中文

类型：新功能

#### 更新内容

- **日记里的事情和花销，可以自动整理了。** 在电脑端开启后，日记停笔满一小时，EchoInk 会提取待办和已发生的本人收支，保留原文来源。不确定的条目留在工作台等你核对，可修改、确认或忽略；已写入的条目可以撤销。待办整理免费，账单整理需要有效 PRO；手机和平板可查看整理结果，不运行后台整理。
- **本机的外部 Agent 可以读取你授权的知识和记忆。** 新增 EchoInk MCP 服务（PRO），默认关闭。开启后分别授权知识库、个人记忆与画像，复制接入文字交给同一台电脑上的支持客户端。可以随时关闭或更换令牌；已经交给外部 Agent 的内容无法收回。
- **官方 PRO Skill 可以联网获取新版。** 无 PRO 也能查看名称和简介；有有效权益和设备授权时按需下载。知识复盘保留完整本地基础版，用户自己修改过的 Skill 保留。模型调用额度仍由所选服务商另行收取。
- **日记入口和任务进度恢复正常。** 日记角色关闭时仍能浏览日记；目录未设置时显示空状态，新建时再引导设置。后台任务停止后不再留下常驻进度卡，归档和删除按任务处理。
- **设置里可以修正个人记忆，外观更贴合当前主题。** 没有安装配套主题时，插件外观跟随 Obsidian；保留已选的 PRO 外观偏好。
- **修复部分 Ollama 模型连接正常、聊天却报 HTTP 400 的问题。** 未声明支持思考的模型不再默认发送思考参数；服务端返回的错误原因也会显示在提示中。

#### 如何使用

在电脑端 EchoInk 的「模块 → 日记」设置中开启「从日记自动整理待办和账单」，先阅读发送范围与额度说明。功能默认关闭，开启后会将待整理的日记发送给你配置的模型；首次从最近七天开始。回到工作台查看整理结果，展开待确认事项后核对再确认。

需要外部 Agent 接入时，在电脑端「能力 → MCP」中打开 EchoInk MCP 服务，选择允许读取的资料，再复制个人接入文字。请只交给你信任的本机客户端；外部 Agent 及其模型服务可能保存读取的资料。

#### 下载与升级

**使用多台设备的用户，请把所有设备都升级到 2.8.8。** 日记整理新增了账目来源格式，旧版本无法识别，不能混用旧版处理这些数据。

需要 **Obsidian 1.11.4 及以上**。升级前完整备份 Vault、插件设置和数据。在 Obsidian 社区插件中检查更新，或从[本次 Release](https://github.com/AKin-lvyifang/codex-echoink/releases/tag/2.8.8) 下载 **main.js、manifest.json、styles.css**，只替换 `.obsidian/plugins/codex-echoink/` 中这三个文件，保留原有数据，再重新启用插件。移动端仍为 Beta，支持范围见 [README](https://github.com/AKin-lvyifang/codex-echoink/blob/2.8.8/README_CN.md)。

### English

**2.8.8 · Turn journals into tasks and bills automatically**

Type: New

#### What's new

- **Organize tasks and spending from your journal.** Once enabled on desktop, EchoInk extracts tasks and your completed income and expenses after a journal has remained unchanged for an hour, keeping links to the source. Uncertain items wait on the workbench for you to edit, confirm, or ignore; written items can be undone. Task extraction is free; bill extraction requires active PRO. Phones and tablets can display results but do not run background extraction.
- **Local external agents can read the knowledge and memory you authorize.** The new EchoInk MCP server (PRO) is off by default. Enable it, authorize knowledge and personal memory/profile separately, then copy the setup instructions to a compatible client on the same computer. You can stop the server or rotate its token. Content already sent to an external agent cannot be recalled.
- **Official PRO Skills can download updated versions.** Names and summaries are public; content downloads require active entitlement and device authorization. Knowledge review retains its complete local basic version, and your edited Skills are preserved. Your chosen model service still bills model usage separately.
- **Restored journal access and task-progress behavior.** Journals remain browsable with the journal agent disabled. Unconfigured folders show an empty state and guide you to settings when creating a journal. Stopped background tasks leave the persistent progress area; archive and delete actions apply to the selected task.
- **Correct personal memory in settings, with appearance that fits your theme.** Without the companion theme installed, EchoInk follows Obsidian's appearance while retaining your preferred PRO appearance.
- **Fixed HTTP 400 errors in conversations with some Ollama models whose connection test succeeded.** Thinking parameters are no longer enabled by default for models that have not declared support. Error messages also show the reason returned by the server.

#### How to use

On desktop, enable automatic task and bill organization under EchoInk's **Modules → Journal** settings after reviewing what is sent and how usage is billed. It is off by default. Enabling it sends journals to your configured model for extraction, starting with the last seven days. Review results on the workbench and expand uncertain items before confirming them.

For external-agent access, open **Capabilities → MCP** on desktop, enable the EchoInk MCP server, choose the data it may read, and copy the personal setup instructions. Share them only with trusted local clients. External agents and their model services may retain the data they read.

#### Download and upgrade

**If you use multiple devices, upgrade every device to 2.8.8.** Journal extraction adds a bill-source format that older versions cannot recognize. Do not use older versions to process that data.

Requires **Obsidian 1.11.4 or later**. Back up your complete vault, plugin settings, and data before upgrading. Check for updates in Obsidian's community plugins, or download **main.js, manifest.json, and styles.css** from [this release](https://github.com/AKin-lvyifang/codex-echoink/releases/tag/2.8.8). Replace only those three files in `.obsidian/plugins/codex-echoink/`, preserve existing data, and re-enable the plugin. Mobile remains in Beta; see the [README](https://github.com/AKin-lvyifang/codex-echoink/blob/2.8.8/README.md) for its supported scope.

## 2.8.7 - 2026-10-28
<!-- release-type: feat -->
### 2.8.7 · 工作台直接开工

![EchoInk 2.8.7：工作台直接开工](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.8.7/assets/releases/echoink-agent-2.8.7-release.png)

### 中文

类型：新功能

#### 更新内容

- **电脑端工作台重新整理。** 日记、待办、财务、知识库、英文日记和 PDF 精读入口集中在页头，入门卡片带你找到第一件可做的事。会话卡片支持右键操作，常用按钮补上图标；新会话的短标题也能正常生成。
- **签到记录跟随账号保存。** 登录后主动点击签到，记录由服务端保存；打开工作台或收到 AI 回答不会替你签到。
- **联网搜索新增 DeepSeek。** 可以在 Tavily 与 DeepSeek 之间选择，两家的 Key 分别保存，聊天仍由当前模型回答。切换搜索服务不会自动改用另一家。
- **会话运行记录可以导出，也可以主动上报问题。** 从会话的「…」菜单打开，先查看内容，再决定是否上传到 echoink.cn。报告包含对话、读到的笔记片段和运行日志；已识别的密钥会隐藏，仍请检查预览。只导出会在笔记库内保存文件，不上传。
- **回答中断后更容易接着做。** 回答被截断时会尝试续写；工具调用失败或任务中断时显示原因和恢复入口。知识库能力未开启时，提示你先去开启；修正部分自定义模型默认未启用工具调用的问题。
- **减少保存失败和任务误中断。** 改进设置保存失败后的处理，修复任务仍在推进却被当作空闲而打断的问题。遇到保存失败或任务异常时，可以从提示直接上报。
- **设置更容易找到和修改。** 电脑端精简设置布局，手机和平板可在当前设置行选择部分选项；按钮与帮助提示统一使用 Obsidian 原生悬停提示，页面文案和返回入口也更清楚。
- **修正部分云盘环境的会话文件读取判断。** Windows + Google Drive DriveFS 的实机兼容仍待确认；移动端继续按 README 所列的 Beta 范围提供能力。

#### 如何使用

打开工作台，从常用模块或入门卡片进入；检查输入内容后再发送。需要 DeepSeek 搜索时，在 EchoInk 设置的「联网搜索」中选择 DeepSeek、填写对应 API Key 后开启。连接测试会执行一次真实搜索，费用由所选搜索服务收取。

遇到会话问题时，打开会话的「…」菜单，选择「导出运行记录」或「上报问题」。上传前展开预览，确认其中的对话和笔记内容可以提供给作者排查。报告保存与删除说明见 [README 隐私说明](https://github.com/AKin-lvyifang/codex-echoink/blob/2.8.7/README_CN.md#隐私与数据)。

#### 下载与升级

需要 **Obsidian 1.11.4 及以上**。升级前请备份 Vault 与插件数据。可以在 Obsidian 社区插件中检查更新，或从[本次 Release](https://github.com/AKin-lvyifang/codex-echoink/releases/tag/2.8.7) 下载 **main.js、manifest.json、styles.css**，放入 `.obsidian/plugins/codex-echoink/` 后重新启用插件。模型与搜索服务的费用由对应服务商另行收取。

### English

**2.8.7 · Start work from the workbench**

Type: New

#### What's new

- **A reorganized desktop workbench.** Journal, tasks, finance, knowledge, English diary, and PDF reading are grouped in the header, with starter cards to help you find a first task. Session cards support context-menu actions, common buttons have icons, and short titles for new conversations generate correctly.
- **Check-ins are saved with your account.** Sign in and explicitly check in to save the record on the server. Opening the workbench or receiving an AI answer does not check you in.
- **DeepSeek is now an option for web search.** Choose Tavily or DeepSeek, with a separate saved key for each. Your selected chat model still writes the answer. Switching search services does not silently fall back to the other service.
- **Export session run records or voluntarily report a problem.** Open the session's **…** menu, review the contents, then decide whether to upload to echoink.cn. Reports include conversations, note excerpts read by the agent, and run logs. Recognized secrets are hidden, but please review the preview. Exporting alone saves a file in your vault without uploading it.
- **Continue more easily after an interruption.** Truncated answers can be continued. Failed tool calls and interrupted tasks show a reason and recovery actions. If knowledge access is disabled, the message directs you to enable it. Fixed tool calling being disabled by default for some custom models.
- **Fewer save failures and false idle interruptions.** Improved handling of failed settings saves and fixed active tasks being interrupted as idle. Save-failure and task-error prompts also provide a problem-reporting action.
- **Clearer settings and navigation.** Desktop settings have a simpler layout. Some phone and tablet options can be selected within the current settings row. Buttons and help controls use native Obsidian hover tooltips, with clearer page wording and return actions.
- **Corrected a session-file read check that affected some cloud drives.** Compatibility with Windows and Google Drive DriveFS still needs device verification. Mobile features remain within the Beta scope described in the README.

#### How to use

Open the workbench and choose a module or starter card. Review the input before sending. To use DeepSeek search, select it under **Web search** in EchoInk settings, enter its API key, and enable search. Connection tests perform a real search and are billed by the selected search service.

For a session problem, open its **…** menu and choose **Export run records** or **Report a problem**. Expand the preview before uploading and confirm that the conversations and notes can be shared with the author for troubleshooting. See the [README privacy information](https://github.com/AKin-lvyifang/codex-echoink/blob/2.8.7/README.md#privacy-and-data) for report retention and deletion.

#### Download and upgrade

Requires **Obsidian 1.11.4 or later**. Back up your vault and plugin data before upgrading. Check for updates in Obsidian's community plugins, or download **main.js, manifest.json, and styles.css** from [this release](https://github.com/AKin-lvyifang/codex-echoink/releases/tag/2.8.7) into `.obsidian/plugins/codex-echoink/`, then re-enable the plugin. Model and search services bill usage separately.

## 2.8.6 - 2026-10-27
<!-- release-type: feat -->
### 2.8.6 · 笔记哪里都能 @ 管家

![EchoInk 2.8.6：笔记哪里都能 @ 管家](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.8.6/assets/releases/echoink-agent-2.8.6-release.png)

### 中文

类型：新功能

#### 更新内容

- **@Agent（PRO 功能）：在笔记哪里都能 @ 管家，让 AI 直接帮你改这一段。** 输入 `@` 选一个管家，写下要求，修改提议就会出现在笔记原处。看过后点确认才写回，也可以撤销。一次可以修改连续多段；多个提议可以分别处理，重启后仍能找回。
- **计划模式按当前任务生效。** 切换模式不会影响其他任务；没有生成计划时会提示你接着做。
- **修复 iPad 等移动设备初始化文件夹时卡住的问题。**

#### 如何使用

在电脑端打开笔记的**实时预览**，在需要帮忙的位置输入 `@`，选一个管家，再写一句具体要求，例如“把上面这一段写得简洁一点”。发送后，在原处查看修改提议，确认后写回笔记。

#### 下载与升级

需要 **Obsidian 1.11.4 及以上**。升级前请备份 Vault 与插件数据。从[本次 Release](https://github.com/AKin-lvyifang/codex-echoink/releases/tag/2.8.6) 下载 **main.js、manifest.json、styles.css**，放入 `.obsidian/plugins/codex-echoink/` 后重新启用插件。使用 AI 需要配置模型服务，费用由所选服务商另行收取。

### English

**2.8.6 · Mention an agent anywhere in your note**

Type: New

#### What's new

- **@Agent (PRO): mention an agent anywhere in your note and ask AI to edit that passage.** Type `@`, choose an agent, and describe what you want. A proposed edit appears right there in the note. Review and confirm it before it is written back, with an option to undo. A proposal can cover several consecutive paragraphs, and multiple proposals can be handled separately. Proposals remain available after a restart.
- **Plan mode applies to the current task.** Switching modes no longer affects other tasks. If no plan was generated, a prompt helps you continue.
- **Fixed folder initialization getting stuck on iPad and other mobile devices.**

#### How to use

On desktop, open a note in **Live Preview**, type `@` where you need help, choose an agent, and write a specific request, such as “Make the paragraph above more concise.” Send it, review the proposed edit in place, then confirm to write it back.

#### Download and upgrade

Requires **Obsidian 1.11.4 or later**. Back up your vault and plugin data before upgrading. Download **main.js, manifest.json, and styles.css** from [this release](https://github.com/AKin-lvyifang/codex-echoink/releases/tag/2.8.6) into `.obsidian/plugins/codex-echoink/`, then re-enable the plugin. AI features require a configured model provider, which bills usage separately.

## 2.8.5 - 2026-10-26
<!-- release-type: feat -->
### 2.8.5 · 三套外观与图片组

![EchoInk 2.8.5：三套外观与图片组](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.8.5/assets/releases/echoink-agent-2.8.5-release.png)

### 中文

类型：新功能

#### 更新内容

- **三套外观，随 Obsidian 切换明暗。** 新增极简黑白、荧光笔记和黄白宣言。极简黑白免费，荧光笔记和黄白宣言需要有效 PRO；旧的绿、紫外观会自动换成极简黑白。未安装配套主题时，也能使用插件界面的三套配色。
- **图片可以排成一组。** 配套主题生效后，桌面实时预览里可用圆圈选择连续的 2–3 张图片，再从右键菜单排成两张并排、一大两小或三张一排。也可以手写 `> [!gallery]`，一行放一张图片；用 `> [!gallery|row]` 排成一行，用 `> [!gallery|300]` 设置高度。手机和 iPad 通过命令操作，不显示圆圈控件。
- **会员页直接打开官网套餐。** 可前往所选套餐页面，包括早鸟终身版；新增订单入口，并标明订阅类型。
- **修复电脑端自定义服务商连接失败。** 使用原生网络通道，避免浏览器跨域限制导致请求被拦截；连接、鉴权等错误提示更清楚。手机端的网络方式不变。
- **修复“记忆属于另一个库”的误报。** 笔记库身份保存在库内，同一个笔记库在电脑和手机上共用一份个人记忆。
- **设置与常用按钮保持黑白。** 设置页、工作台主按钮和 Agent 侧栏实心按钮只随明暗切换，不随笔记外观变黄或变红。关于页的图标提示改到按钮上方，减少遮挡。

#### 如何使用

到 **设置 → EchoInk → 通用 → 外观** 选择配色。配套主题需从[官网配套主题页](https://echoink.cn/theme)另行下载和安装，插件包不包含主题文件。启用后即可体验笔记样式和图片组。

图片组需启用配套主题 echoink-theme。在命令面板中选择 **EchoInk：插入图片组**，或用 **把选中的图片排成图片组**、**拆开图片组** 操作。组内只放图片，最多 3 张；光标移出后查看排版。单张图片原有的尺寸写法会保留，拆组后恢复。

#### 下载与升级

需要 **Obsidian 1.11.4 及以上**。升级前请备份 Vault 与插件数据。从[本次 Release](https://github.com/AKin-lvyifang/codex-echoink/releases/tag/2.8.5) 下载 **main.js、manifest.json、styles.css**，放入 `.obsidian/plugins/codex-echoink/` 后重新启用插件。PRO 不包含模型调用额度，模型服务费用由所选服务商另行收取。

### English

**2.8.5 · Three appearances and image galleries**

Type: New

#### What's new

- **Three appearances that follow Obsidian's light and dark modes.** Choose Minimal, Highlighter, or Manifesto. Minimal is free; Highlighter and Manifesto require active PRO. The previous green and violet appearances migrate to Minimal. All three plugin palettes work without the companion theme.
- **Arrange images in galleries.** With the companion theme active, use circles in desktop Live Preview to select 2–3 consecutive images, then choose a layout from the context menu: two side by side, one large with two smaller images, or three in a row. You can also write `> [!gallery]` with one image per line, use `> [!gallery|row]` for a row, or `> [!gallery|300]` to set the height. Phones and iPads use commands and do not show selection circles.
- **Membership settings open the selected website plan.** This includes the early-bird lifetime plan. There is also an order entry and clearer subscription labels.
- **Fixed custom-provider connection failures on desktop.** Requests use the native network path to avoid browser CORS restrictions, with clearer connection and authentication errors. Mobile networking is unchanged.
- **Fixed false “memory belongs to another vault” warnings.** Vault identity stays inside the vault, and desktop and mobile share the same personal memory for that vault.
- **Settings and primary controls stay neutral.** Settings, workbench primary buttons, and solid buttons in the Agent sidebar follow light or dark mode without turning yellow or red with the note appearance. About-page icon tooltips now appear above the buttons to reduce overlap.

#### How to use

Choose a palette in **Settings → EchoInk → General → Appearance**. Download and install the companion theme separately from the [official theme page](https://echoink.cn/theme); it is not included in the plugin package. Enable it to use the note styles and galleries.

Image galleries require the active echoink-theme companion. Use **EchoInk: Insert image gallery**, **Group selected images**, or **Ungroup image gallery** from the command palette. A group can contain up to 3 images and no other content. Move the cursor outside the group to see its layout. Existing per-image size syntax stays in the source and applies again after ungrouping.

#### Download and upgrade

Requires **Obsidian 1.11.4 or later**. Back up your vault and plugin data before upgrading. Download **main.js, manifest.json, and styles.css** from [this release](https://github.com/AKin-lvyifang/codex-echoink/releases/tag/2.8.5) into `.obsidian/plugins/codex-echoink/`, then re-enable the plugin. PRO does not include model credits; your chosen provider bills model usage separately.

## 2.8.4 - 2026-10-23
<!-- release-type: fix -->
### 2.8.4 · 知识整理、对话排版与工作台修复

### 中文

类型：修复

#### 桌面端更新内容

- **整理知识库（/maintain）更可靠。** 相关资料会按知识类型整理成一页中文 Wiki，页面之间自动互相链接；更新已有页面时，你手写的内容原样保留。中途停下后点“继续”，会从停下的地方接着做，已经写好的页面不会重写。侧栏、状态栏和工作台会同步显示进度；整理完成后告诉你“整理完多少篇资料，生成多少页 Wiki”。
- **老知识库可以一键补齐属性。** 知识库页会提示有多少篇资料和 Wiki 需要补属性。点“查看并升级”会先给你看预览，确认后才动手；只补属性和链接，正文不改。
- **对话回答排版更完整。** 回答正文和思考过程改用 Obsidian 自带的排版，公式、斜体、删除线、链接、多层列表和脚注都能正常显示，字体和颜色跟随当前主题。
- **工作台不再看起来是空的。** 各分组始终显示，没有内容时会写明“暂无……”，读取失败时会单独提示。
- **发送消息不再像卡住。** 按下发送后输入框立刻清空，你的消息马上出现；运行中再输入的消息会先排在输入框上方，本轮结束后自动发出。
- **接着上一句继续整理。** 在整理知识的过程中回复“都按你推荐的去做”，会接着处理原来那批资料，不会找错范围。

#### 下载与升级

需要 **Obsidian 1.11.4 及以上**。升级前请备份 Vault 与插件数据。前往[官网下载安装](https://echoink.cn/install)，或从[本次 Release](https://github.com/AKin-lvyifang/codex-echoink/releases/tag/2.8.4) 下载 **main.js、manifest.json、styles.css**，放入 `.obsidian/plugins/codex-echoink/` 后重新启用插件。

### English

**2.8.4 · Knowledge maintenance, chat formatting, and workbench fixes**

Type: Fixes

#### What's new on desktop

- **Knowledge maintenance (/maintain) is more reliable.** Related notes are organized into one Wiki page per topic, grouped by knowledge type, and pages link to each other automatically. When an existing page is updated, your handwritten content stays as it is. If you stop midway, Continue picks up where it left off without rewriting finished pages. Progress shows in the sidebar, status bar, and workbench, and the final summary tells you how many notes were processed and how many Wiki pages were created.
- **Older knowledge bases can be upgraded in one step.** The knowledge page shows how many notes and Wiki pages are missing properties. Review & upgrade shows a preview first and changes nothing until you confirm; it only adds properties and links and never edits the body text.
- **Better formatting in chat answers.** Answers and reasoning now use Obsidian's own rendering, so math, italics, strikethrough, links, nested lists, and footnotes display correctly and follow your theme.
- **The workbench no longer looks empty.** Every section stays visible, shows a clear empty message when there is nothing in it, and reports load failures separately.
- **Sending no longer looks stuck.** The input clears and your message appears right away. Messages typed while a reply is running wait above the input and are sent when the current turn finishes.
- **Follow-up replies keep the same scope.** Replying "go with your recommendation" during knowledge maintenance continues with the same set of notes.

#### Download and upgrade

Requires **Obsidian 1.11.4 or later**. Back up your vault and plugin data before upgrading. Install from the [website](https://echoink.cn/install), or download **main.js, manifest.json, and styles.css** from [this release](https://github.com/AKin-lvyifang/codex-echoink/releases/tag/2.8.4) into `.obsidian/plugins/codex-echoink/`, then re-enable the plugin.

## 2.8.3 - 2026-10-21
<!-- release-type: fix -->
### 2.8.3 · 模型设置页滚动修复

### 中文

类型：修复

#### 桌面端更新内容

- **模型较多时页面不再跳回顶部。** 在设置中添加或编辑提供商（包括“自定义”）时，获取到大量模型后，勾选模型、设为默认或重新获取，页面都会停在原来的位置，可以正常滚动到底部保存。感谢 [@Junwu-Git](https://github.com/Junwu-Git) 在 [#7](https://github.com/AKin-lvyifang/codex-echoink/issues/7) 中反馈。

#### 下载与升级

需要 **Obsidian 1.11.4 及以上**。升级前请备份 Vault 与插件数据。前往[官网下载安装](https://echoink.cn/install)，或从[本次 Release](https://github.com/AKin-lvyifang/codex-echoink/releases/tag/2.8.3) 下载 **main.js、manifest.json、styles.css**，放入 `.obsidian/plugins/codex-echoink/` 后重新启用插件。

### English

**2.8.3 · Model settings scroll fix**

Type: Fixes

#### What's new on desktop

- **The page no longer jumps back to the top with long model lists.** When adding or editing a provider (including Custom), selecting a model, setting the default, or refreshing the list keeps your scroll position, so you can scroll down and save. Thanks to [@Junwu-Git](https://github.com/Junwu-Git) for reporting it in [#7](https://github.com/AKin-lvyifang/codex-echoink/issues/7).

#### Download and upgrade

Requires **Obsidian 1.11.4 or later**. Back up your vault and plugin data before upgrading. Install from the [website](https://echoink.cn/install), or download **main.js, manifest.json, and styles.css** from [this release](https://github.com/AKin-lvyifang/codex-echoink/releases/tag/2.8.3) into `.obsidian/plugins/codex-echoink/`, then re-enable the plugin.

## 2.8.2 - 2026-10-20
<!-- release-type: improve -->
### 2.8.2 · Canvas 按内容自由排版

![EchoInk 2.8.2：Canvas 按内容自由排版](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.8.2/assets/releases/echoink-agent-2.8.2-release.png)

### 中文

类型：体验改进

#### 桌面端更新内容

- **Canvas 按资料关系排版。** 不再固定为三列，可按内容组织为流程、时间线、对比等布局。
- **文字较多时自动留出空间。** 卡片会随文字增高，后续内容相应下移，减少内容被裁切的情况。
- **内置思维导图模板自动更新。** 未修改过的内置模板会自动更新；你修改过的模板会保留原样。

#### 如何使用

仍从原有的资料生成入口选择“思维导图”模板来创建 Canvas；无需新增设置。生成结果会按资料关系组织，请按原始资料核对重要内容。

#### 下载与升级

需要 **Obsidian 1.11.4 及以上**。升级前请备份 Vault 与插件数据。前往[官网下载安装](https://echoink.cn/install)，或从[本次 Release](https://github.com/AKin-lvyifang/codex-echoink/releases/tag/2.8.2) 下载 **main.js、manifest.json、styles.css**，放入 `.obsidian/plugins/codex-echoink/` 后重新启用插件。

### English

**2.8.2 · Canvas layouts that follow the content**

Type: Improved

#### What's new on desktop

- **Canvas layouts follow source relationships.** Layouts are no longer fixed to three columns; content can be arranged as flows, timelines, comparisons, and more.
- **More room for longer text.** Cards grow with their text and later content shifts down, reducing clipping.
- **The built-in Mind Map template updates automatically.** The built-in template updates if it has not been edited; your edited template stays as it is.

#### How to use

Choose the existing **Mind Map** template from the note-generation flow to create a Canvas. No new settings are needed. Check important content against the source notes.

#### Download and upgrade

Requires **Obsidian 1.11.4 or later**. Back up your vault and plugin data before upgrading. Install from the [website](https://echoink.cn/install), or download **main.js, manifest.json, and styles.css** from [this release](https://github.com/AKin-lvyifang/codex-echoink/releases/tag/2.8.2) into `.obsidian/plugins/codex-echoink/`, then re-enable the plugin.

## 2.8.1 - 2026-10-20
<!-- release-type: improve -->
### 2.8.1 · 从资料生成与手机平板新工作台

![EchoInk 2.8.1：从资料生成与手机平板新工作台](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.8.1/assets/releases/echoink-agent-2.8.1-release.png)

### 中文

类型：体验改进

#### 桌面端更新内容

- **从资料生成报告与思维导图。** 选好笔记和模板，就能生成简报、学习指南、博文，或一张 Canvas 思维导图，存进输出目录。报告里的每条观点都带来源双链，导图要点也能点回原笔记。入口在对话框的“+”菜单、输入 `/` 选模板，或在文件树里右键笔记或文件夹。
- **模板可自己改。** 在 **设置 → 模块 → 知识库 → 生成模板** 里修改内置模板、恢复默认，或新建自己的模板；也可以点“让 AI 推荐模板”，按当前资料临时推荐几种写法。
- **存为笔记更可靠。** 回答下方的“存为笔记”原样保存回答、提问和来源双链，时间按本地时区记录；重新打开对话后仍显示已保存，再点直接打开那篇笔记，不会重复保存。
- **对话工作记录更好读。** 检索、读取、记忆、工具失败等步骤改用直白的说法和图标，失败时写明原因；来源移到回答下方，只显示笔记名和行号，点行号可跳到原文位置；本轮用到的个人记忆也会列出。

#### 手机与平板更新

- **iPhone、iPad 分开设计工作台。** iPhone 用两层页面查看工作台和任务；iPad 在中央看工作台，右栏查看 Agent 与任务。日常模块、任务状态和最近结果都有自己的位置。
- **多个 Agent，各自处理任务。** 可以创建和编辑 Agent，设置名字、头像、职位、负责的模块、可用能力和风格；所有 Agent 共用你的画像和记忆。不同任务可以分别推进，等你回应的问题直接显示在任务里；“交给”只准备内容，由你决定何时发送。
- **中断后接着做。** 切到后台、锁屏或关闭应用后，任务会标出中断，不会自己继续。重新打开后，可核对已经完成的操作，再从当前状态继续，避免重复写入。
- **设置分成六组。** 通用、模型、Agent、能力、模块、账号与会员分别管理；登录、添加模型服务、Skill 详情和编辑 Agent 都进入下一层，再点返回。
- **从工作台进入日常页面。** 日记、待办、财务、知识库和英文日记有各自的页面。日记可看照片日历，待办集中处理事项，知识库可浏览目录和待整理内容；财务保留完整图表、金额动画、预算和账单计划，详细设置从财务页进入。

#### 如何使用

生成会写入文件，需要在对话底部选择可写的工作区权限，并在 **设置 → 模块** 里绑定“输出”目录。生成只读取你选中的笔记，不会自动检索其他资料或使用个人记忆。生成结果是 AI 整理的内容，请按来源核对重要信息。

移动端本次仍为 **Mobile Beta**，已包含上述新工作台和日常页面。资料生成、生成模板设置和桌面对话工作记录改进仅在桌面端提供。任务不会跨设备同步，PDF 精读只在电脑上使用。

#### 下载与升级

需要 **Obsidian 1.11.4 及以上**。升级前请备份 Vault 与插件数据。前往[官网下载安装](https://echoink.cn/install)，或从[本次 Release](https://github.com/AKin-lvyifang/codex-echoink/releases/tag/2.8.1) 下载 **main.js、manifest.json、styles.css**，放入 `.obsidian/plugins/codex-echoink/` 后重新启用插件。

### English

**2.8.1 · Generate from notes and new workbenches for phones and tablets**

Type: Improved

#### What's new on desktop

- **Generate reports and mind maps from notes.** Choose notes and a template to create a brief, study guide, or blog post, or a Canvas mind map, saved to your output folder. Each point in a report links back to its source note, and mind map items open the original note. Start from the **+** menu in the composer, type `/` to pick a template, or right-click a note or folder in the file explorer.
- **Editable templates.** In **Settings → Modules → Knowledge → Generation templates**, edit built-in templates, restore defaults, or create your own. Select **Suggest templates** to get a few temporary formats based on the selected notes.
- **More reliable Save as note.** Save as note keeps the answer, your question, and source links as they are, with times in your local time zone. After reopening a conversation, the answer still shows as saved, and selecting it opens the same note instead of saving again.
- **Clearer work records.** Search, reading, memory, and failed tool steps use plain wording and icons, and failures explain why. Sources now appear below the answer with note names and line ranges; select a line range to jump to that place. Personal memories used in the turn are listed too.

#### What's new on iPhone and iPad

- **A workbench designed separately for iPhone and iPad.** iPhone uses separate workbench and task pages. On iPad, the workbench stays in the center while Agents and tasks live in the right pane, with clear places for everyday modules, task status, and recent results.
- **Multiple Agents with separate tasks.** Create or edit Agents and set their names, avatars, roles, assigned modules, available capabilities, and styles. All Agents share your profile and personal memory. Tasks can progress independently, and questions appear inside the task. Handing something to an Agent only prepares the text; you decide when to send it.
- **Continue after an interruption.** Backgrounding, locking, or closing the app marks a task as interrupted; it will not restart on its own. Review completed actions before continuing from the current state, helping avoid repeated writes.
- **Six settings groups.** General, Models, Agents, Capabilities, Modules, and Account & Membership have separate sections. Sign-in, adding a model service, Skill details, and Agent editing open as child pages with a Back action.
- **Everyday pages from the workbench.** Journals, to-dos, finance, knowledge, and English diaries have their own pages. Browse a photo calendar, manage tasks and knowledge folders, or use finance charts, animated amounts, budgets, and bill plans. Detailed finance settings open from the finance page.

#### How to use

Generation writes files, so choose a writable workspace permission at the bottom of the conversation and bind an Output folder in **Settings → Modules**. Generation reads only the notes you select and does not run extra retrieval or use personal memory. Generated content is AI-organized; check sources for important decisions.

Mobile remains in **Mobile Beta**, now with the workbench and everyday pages described above. Note generation, generation-template settings, and desktop conversation-record improvements are desktop-only. Tasks do not sync across devices, and PDF close reading is desktop-only.

#### Download and upgrade

Requires **Obsidian 1.11.4 or later**. Back up your vault and plugin data before upgrading. Install from the [website](https://echoink.cn/install), or download **main.js, manifest.json, and styles.css** from [this release](https://github.com/AKin-lvyifang/codex-echoink/releases/tag/2.8.1) into `.obsidian/plugins/codex-echoink/`, then re-enable the plugin.

## 2.8.0 - 2026-10-19
<!-- release-type: feat -->
### 2.8.0 · 全新工作台与多 Agent 任务

![EchoInk 2.8.0：全新工作台与多 Agent 任务](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.8.0/assets/releases/echoink-agent-2.8.0-release.png)

### 中文

类型：新功能

#### 更新内容

这次更新重做了桌面工作台、Agent 任务和设置。打开首页就能看到哪些事等你回应、哪些正在进行，再从日常提醒或模块页把事情交给 Agent。

- **全新工作台与日常提醒。** 首页集中呈现任务状态、已完成事项和当天记录，按实际内容提示到期待办、待整理资料、未完成的 PDF 等事项。点击提醒可带着对应内容发起任务。
- **多 Agent 与独立任务。** 可以创建不同的 Agent，分别配置身份、模型和可用能力。每个 Agent 有自己的任务列表和详情，多项任务可以分别推进；切换页面后仍可回到原任务查看进度、审批和结果。
- **中断后手动续做。** 任务保留中断原因与最后阶段，可点击“从这里继续”。继续前会核对已完成的操作和文件变化；操作结果不确定时会提示先核对。关闭 Obsidian 后不会继续执行，也不会自动重跑中断的任务。
- **日常模块有了独立页面。** 日记支持按日期浏览和原生编辑，待办可关联项目，财务可从工作台进入；知识库可浏览目录和查看链接状况。英文日记可从记录进入生成任务、回看英文稿与表达，PDF 页面汇集原件、处理历史和已生成的成果。
- **桌面设置全面改版。** 设置分为“通用、模型、Agent、能力、模块、账号与会员”六个标签，集中管理 Agent、个人画像、记忆、Skills、MCP 和模块目录。新手引导同步调整，配置后可从工作台开始使用。
- **知识召回与记忆增强。** 知识搜索可读取匹配正文、章节和文内引用，回答中的来源更便于查看与定位；明确指向某篇笔记的问题会按该来源处理。记忆召回更贴近当前问题和明确提及的项目，减少无关内容混入。检索与回答仍可能遗漏或出错，请按来源核对重要信息。
- **整理知识与阅读笔记。** 支持自定义知识目录、查看目录图谱和整理知识链接；桌面选中文字可提问或添加标注，回答可保存为笔记。英文日记改善原生日记编辑、表达复习和首页每日表达展示。
- **私有笔记来源排除。** 知识检索排除“私有记忆”和插件内部数据目录，避免将这些内容作为普通笔记搜索结果。该范围不等于对所有文件工具或第三方服务的全局访问限制。

#### 如何使用

在桌面打开 EchoInk 工作台，从模块入口或提醒卡片开始；也可以选择 Agent 新建任务。任务详情用于继续对话、处理审批与查看成果。遇到中断，先查看中断说明，再点击“从这里继续”。

打开 **设置 → EchoInk Agent**，在“模型”配置自己的模型服务，在“Agent”管理角色、个人画像和记忆，在“能力”配置 Skills、MCP 与工具，在“模块”启用功能并选择目录。选文提问与标注也在“模块”中开启。

财务、英文日记和 PDF 精读需要有效 **PRO**；**PRO 不包含模型调用额度**。PDF 可选择本地文字提取，或使用需要单独账号凭据和额度的 MinerU 增强解析；增强解析会将 PDF 发送给 MinerU。详情与订阅以[官网](https://echoink.cn/plans)为准。

本次新工作台与多 Agent 任务面向桌面端。移动端仍为 **Mobile Beta**，不包含这套桌面任务体验。iOS、iPadOS、Android 真机及 Windows、Linux 原生环境尚未完成验证。

#### 下载与升级

需要 **Obsidian 1.11.4 及以上**。**升级前请完整备份 Vault、插件设置和数据。** 前往[官网下载安装](https://echoink.cn/install)，或从[本次 Release](https://github.com/AKin-lvyifang/codex-echoink/releases/tag/2.8.0) 下载官方 **main.js、manifest.json、styles.css**，放入 Vault 的 `.obsidian/plugins/codex-echoink/`，保留已有设置和数据文件，再重新启用插件。

如需回退，请将升级前的完整备份与匹配的旧版插件一起恢复；**不能只替换旧插件文件降级**。社区目录同步后可在 Obsidian 社区插件页面检查更新。插件文件超过 Obsidian Sync Standard 的单文件 5 MB 限制，请在各设备分别安装或更新。

### English

**2.8.0 · A new workbench and multi-agent tasks**

Type: New

#### What's new

This release redesigns the desktop workbench, Agent tasks, and settings. Home shows what needs your response and what is running, with reminders and module pages that help you start the next task.

- **A new workbench with everyday reminders.** Home brings together task status, completed work, and today's records. Reminders reflect your actual content, including due to-dos, sources to organize, and unfinished PDFs. Start a task with the relevant content from a reminder.
- **Multiple Agents with separate tasks.** Create Agents with their own identity, model, and available capabilities. Each Agent has a task list and detail view, and multiple tasks can progress separately. Return to an existing task after navigating away to check progress, approvals, and results.
- **Manually continue interrupted work.** Tasks keep the interruption reason and last stage. Select **Continue from here** to proceed after completed operations and file changes are checked. Uncertain operation results prompt you to check them first. Tasks do not run while Obsidian is closed, and interrupted tasks do not restart automatically.
- **Dedicated pages for everyday modules.** Browse and edit journals by date, link to-dos to projects, and open Finance from the workbench. Browse Knowledge folders and inspect link status. Start English Diary generation from an entry and revisit drafts and expressions. The PDF page gathers originals, processing history, and saved results.
- **Redesigned desktop settings.** Six tabs—General, Models, Agent, Capabilities, Modules, and Account and membership—bring together Agent configuration, your profile, memory, Skills, MCP, and module folders. Updated onboarding leads into the workbench after setup.
- **Better knowledge and memory recall.** Knowledge search can read matching text, sections, and in-note references, with sources that are easier to inspect and locate. Questions explicitly naming a note follow that source. Memory recall stays closer to the current question and explicitly named projects, reducing unrelated material. Retrieval and answers can still miss information or make mistakes; check sources for important decisions.
- **Knowledge organization and note reading.** Choose custom Knowledge folders, view folder graphs, and organize knowledge links. Ask about selected text or add annotations on desktop, and save answers as notes. English Diary improves native journal editing, expression review, and cached daily expressions on Home.
- **Exclude private note sources.** Knowledge retrieval excludes the private-memory and internal plugin data folders, so they are not returned as ordinary notes. This is not a global access restriction for every file tool or third-party service.

#### How to use

Open the EchoInk desktop workbench and start from a module or reminder, or select an Agent and create a task. Use task details to continue the conversation, handle approvals, and view results. For interrupted work, read the interruption details before selecting **Continue from here**.

Open **Settings → EchoInk Agent**. Configure your model service under **Models**, manage Agents, your profile, and memory under **Agent**, configure Skills, MCP, and tools under **Capabilities**, and enable features and choose folders under **Modules**. Selection questions and annotations are also enabled under **Modules**.

Finance, English Diary, and PDF reading require active **PRO**. **PRO does not include model credits.** PDF processing offers local text extraction or MinerU enhanced parsing, which requires separate credentials and credits. Enhanced parsing sends the PDF to MinerU. See the [website](https://echoink.cn/plans) for subscription details.

The new workbench and multi-agent tasks are desktop features. Mobile remains **Mobile Beta** and does not include this desktop task experience. Validation on physical iOS, iPadOS, and Android devices and native Windows and Linux environments is still incomplete.

#### Download and upgrade

Requires **Obsidian 1.11.4 or later**. **Make a complete backup of your vault, plugin settings, and data before upgrading.** Visit the [official installation page](https://echoink.cn/install), or download the official **main.js, manifest.json, and styles.css** from [this release](https://github.com/AKin-lvyifang/codex-echoink/releases/tag/2.8.0) and place them in the vault's `.obsidian/plugins/codex-echoink/` folder. Keep existing settings and data files, then re-enable the plugin.

To roll back, restore the complete pre-upgrade backup together with the matching older plugin. **Replacing only the plugin files with an older version is not a supported downgrade.** Check for updates in Obsidian Community plugins once its directory picks up this version. The plugin file exceeds Obsidian Sync Standard's 5 MB per-file limit; install or update it independently on each device.

## 2.7.0 - 2026-10-13

**EchoInk：平板与手机，随时可用。**

![EchoInk 2.7.0：平板与手机，随时可用](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.7.0/assets/releases/echoink-agent-2.7.0-release.png)

### 中文

- **手机和平板接入账号与财务。** 可登录账号、激活 PRO，使用账目、预算、账单计划和财务分析。首页、设置、人格编辑与财务控件按手机单列、iPad 宽屏分别调整，对话输入区适配 Obsidian 移动工具栏。
- **在桌面对话里处理财务。** 用自然语言查询、记账、修改或删除指定记录、调整预算、创建账单并关联记录。明确的操作可以直接执行；对象或范围不清时先确认，保存结果会回读核对。
- **财务分析留下历史，账单预算分到分类。** 报告按月份与版本保存为 Markdown，并保留当时的数据；保存失败可重试，无需重新生成。分析会参考已有历史记录和可比同期，缺失记录不会算作零。账单计划可分配分类额度，查看各类进度与未分配金额。
- **桌面待办到期提醒。** 开启后在 Obsidian 运行期间提醒未完成的到期事项；只填日期默认按本地 09:00 提醒，重新启动或恢复运行时合并漏报，完全退出后不提醒。
- **知识整理与上手引导。** 修复知识库初始化批次冲突、恢复后的错误警告和目录调整后的链接同步。新增纸页式功能引导，每轮回答后可继续选择功能。
- **桌面记忆与用量。** 开启长期记忆和做梦后，可点击“立即做梦”手动整理已有记忆。本地 Token 用量采用统一估算口径并累计工具往返；统计不等同于模型服务商的计费账单。
- **阅读和界面细节。** 减少首页与表达库重复刷新，回答完成后收起工作记录并保留阅读位置，改善不同主题下的字体、图片、输入提示与控件显示。

#### 开始使用

在手机或平板的 EchoInk 设置中登录账号，启用财务后即可从首页进入。财务需要有效 PRO，AI 分析仍使用自己的模型服务；PRO 不包含模型额度。移动端按笔记库的客户端实例激活，同一设备的不同库可能占用不同名额。

桌面端启用财务后，可以在对话中说“记一下，我今天早餐吃了 12 块钱”。待办通知在设置中的“桌面提醒”开启，允许 Obsidian 发送系统通知后可先发送一条测试通知。

移动端继续为 **Beta**。英文日记生成、附件、CLI、对话内财务操作和桌面后台知识／记忆任务尚未接通；Skills 只使用移动端已有工具，MCP 暂只保存配置。iOS、iPadOS 与 Android 的完整实机验收尚未完成。

#### 下载与升级

需要 **Obsidian 1.11.4 及以上**。前往[官网下载安装](https://echoink.cn/install)，或下载本页的 **main.js、manifest.json、styles.css**，放入 Vault 的 `.obsidian/plugins/codex-echoink/`，保留已有设置和数据文件，再重新启用插件。无需手动迁移数据。

社区目录同步后可在 Obsidian 社区插件页面检查更新。插件文件超过 Obsidian Sync Standard 的单文件 5 MB 限制，请在各设备分别安装或更新。

### English

**EchoInk is ready on your tablet and phone.**

- **Accounts and Finance on phones and tablets.** Sign in, activate PRO, and work with transactions, budgets, bill plans, and financial analysis. Home, settings, persona editing, and Finance controls adapt to phone and wide iPad layouts, with the chat input accommodating Obsidian's mobile toolbar.
- **Handle finances in desktop chat.** Use natural language to query, add, edit, or delete specific records, adjust budgets, create bill plans, and link records. Clear instructions can run directly; unclear targets or scope are confirmed first, and saved results are read back for verification.
- **Keep analysis history and allocate bill budgets by category.** Reports are saved as Markdown by month and version, alongside the data used at the time. Failed saves can be retried without generating the report again. Analysis uses available history and comparable periods without treating missing records as zero. Bill plans show category allocations, progress, and unallocated amounts.
- **Desktop to-do reminders.** Enable alerts for unfinished due items while Obsidian is running. A date without a time uses 09:00 locally; missed reminders are combined on restart or resume. Reminders stop when the app is closed.
- **Knowledge setup and onboarding.** Fixed initialization batch conflicts, stale warnings after recovery, and link updates after folder changes. A new paper-style guide lets you choose another feature after each answer.
- **Desktop memory and usage.** With long-term memory and Dream enabled, select **Dream now** to consolidate existing memories manually. Local token usage follows a consistent estimation method and includes tool exchanges; these estimates are not a model provider's billing statement.
- **Reading and interface refinements.** Reduced repeated Home and expression-library refreshes, collapsed work logs after replies while preserving reading position, and improved fonts, images, input hints, and controls across themes.

#### Get started

Sign in through EchoInk settings on your phone or tablet, enable Finance, and open it from Home. Finance requires active PRO. AI analysis uses your own model service; PRO does not include model credits. Mobile activation applies to each vault's client instance, so different vaults on the same device may occupy separate slots.

With Finance enabled on desktop, try “Log 12 yuan for breakfast today” in chat. Enable to-do notifications under **Desktop reminders** in settings, allow system notifications for Obsidian, and send a test notification first.

Mobile remains **Beta**. English Diary generation, attachments, CLI, financial operations in chat, and desktop background knowledge/memory tasks are not yet available. Skills use only the available mobile tools, and MCP currently saves configuration only. Full device validation across iOS, iPadOS, and Android is still incomplete.

#### Download and upgrade

Requires **Obsidian 1.11.4 or later**. Visit the [official installation page](https://echoink.cn/install), or download **main.js, manifest.json, and styles.css** from this release and place them in the vault's `.obsidian/plugins/codex-echoink/` folder. Keep your settings and data files, then re-enable the plugin. No manual data migration is required.

You can check for updates in Obsidian Community plugins once its directory picks up this version. The plugin file exceeds Obsidian Sync Standard's 5 MB per-file limit; install or update it independently on each device.

## 2.6.2 - 2026-10-10

![EchoInk 2.6.2](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.6.2/assets/releases/echoink-agent-2.6.2-release.png)

### 中文

- 修复桌面端同设备跨仓库启用报错，登录后自动恢复已有设备授权；优化首页加载与工作区恢复。
- 明确 MIT 基础代码与商业许可 PRO 的范围，保留既有许可和第三方权利，详见 [LICENSE](https://github.com/AKin-lvyifang/codex-echoink/blob/2.6.2/LICENSE)。

升级后先打开此前成功启用的仓库一次，完成旧设备凭据迁移。手动升级只替换下方三个插件文件，保留设置与数据。

### English

- Fixed activation errors across vaults on the same desktop device and restored existing device authorization after sign-in. Improved Home loading and workspace restoration.
- Clarified the scope of the MIT-licensed base and commercially licensed PRO components, preserving existing grants and third-party rights. See [LICENSE](https://github.com/AKin-lvyifang/codex-echoink/blob/2.6.2/LICENSE).

After upgrading, open the vault where you previously activated this device once to migrate its existing credentials. For manual upgrades, replace only the three plugin files below and keep your settings and data.

## 2.6.1 - 2026-10-09

![EchoInk 2.6.1](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.6.1/assets/releases/echoink-agent-2.6.1-release.png)

### 中文

- 接入 Obsidian 官方 CLI：可在对话中打开笔记与新标签页、操作 Bases、追加日记、读取或恢复本地历史，以及查询和管理插件。
- 修复默认日记路径识别，以及 `/` 菜单连续输入、关闭重开后 Skill 候选丢失的问题；中英文名称均可搜索。

CLI 功能需要桌面端已安装并启用官方 Obsidian CLI。写入和插件管理沿用确认流程；插件搜索从 GitHub 下载官方公开目录，在本地筛选，不向目录服务上传笔记或搜索词。升级时替换下方三个插件文件，保留设置与数据。

### English

- Added official Obsidian CLI support for opening notes and tabs, working with Bases, appending daily notes, reading or restoring local history, and finding and managing plugins through chat.
- Fixed default daily-note paths and Skills disappearing from the `/` menu after typing or reopening it. Chinese and English names remain searchable.

CLI features require the official Obsidian CLI to be installed and enabled on desktop. Writes and plugin management follow the confirmation flow. Plugin search downloads the official public directory from GitHub and filters it locally; notes and search terms are not uploaded to the directory service. To upgrade, replace the three plugin files below and keep your settings and data.

## 2.6.0 - 2026-10-09

![EchoInk 2.6.0：官网正式上线](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.6.0/assets/releases/echoink-agent-2.6.0-release.png)

### 中文

**EchoInk 官网正式上线：[echoink.cn](https://echoink.cn)。**

这次更新把账号、PRO 插件和日常记录带到一起。官网集中提供产品介绍、下载、使用说明与账号管理。

- **注册登录与免费内测激活。** 支持邮箱验证码和密码登录。目前活动为“注册送激活码”：注册并验证邮箱后领取，数量与有效期以官网为准。在桌面插件中登录、使用兑换码，即可自动完成本机授权；联网与成功状态清楚可见。
- **财务插件。** 导入微信、支付宝账单，管理商户、账户与分类，设置默认月预算或单月预算、持续目标，创建账单计划并关联记录。连接自己的模型后，可以辅助整理账单、生成财务分析。
- **英文日记插件。** 在 Markdown 原稿旁生成自然英文，回看原文对照与表达收获，并在跨日表达库中检索。可选择允许发送给模型的段落，首页快捷入口与插件设置联动。
- **工作区与平板布局。** 新增可选主题颜色、首页分区导航、活动热力图按年／月筛选，以及 iPad 宽屏分栏与窄窗回落布局。
- **模型兼容。** 更新动态模型发现、模型能力与 DeepSeek 请求处理，减少模型配置和请求参数不匹配。
- **Skill 双语名称。** 内置 Skill 与插件名称随界面语言切换，支持中英文搜索；对话栏输入 `/` 时也能用中文找到并选择 Skill，原英文名称继续可用。
- **到期保留阅读。** 财务、英文日记按 PRO 插件控制。到期后，已启用插件保留原有入口和资料，开关及新增、导入、修改、生成操作禁用；普通对话、知识库与原始 Markdown 仍可使用。移除多余活动框和历史兑换码明文，仅在异常或离线时提供直接刷新验证。
- **仓库说明与许可。** README 固定链接官网，使用说明统一前往官网。新增内容采用源码可见参考许可，保留旧版 MIT 和第三方许可已经授予的权利；详见 [LICENSE](https://github.com/AKin-lvyifang/codex-echoink/blob/2.6.0/LICENSE)。

#### 下载与升级

前往 **[官网下载安装](https://echoink.cn/install)**。需要 Obsidian 1.11.4 及以上；手动升级时只替换官方的 `main.js`、`manifest.json`、`styles.css`，保留原有设置和数据文件。

账号、会员、财务与英文日记本次用于桌面端；移动端继续为 Beta，iOS／Android 真机验证尚未完成。财务与英文日记需要有效 PRO；PRO 不含模型额度，AI 仍使用自己的模型服务。目前未开放付费购买，内测活动以官网为准。插件文件超过 Obsidian Sync Standard 的单文件 5 MB 限制，请在各设备独立安装或更新。

### English

**The official EchoInk website is live: [echoink.cn](https://echoink.cn).**

This release brings accounts, PRO plugins, and everyday records together. The website is the permanent home for product tours, downloads, documentation, and account management.

- **Sign in and activate the free beta.** Sign in with an email verification code or password. The current campaign offers an activation code after registration and email verification, subject to availability and the terms on the website. Redeem it in the desktop plugin to authorize this device automatically, with visible progress and success feedback.
- **Finance.** Import WeChat Pay and Alipay statements, manage merchants, accounts, and categories, set default or per-month budgets and ongoing goals, and link records to bill plans. Connect your own model for assisted organization and financial summaries.
- **English Diary.** Generate a natural English version beside your Markdown original, review aligned text and useful expressions, and search your expression library across days. Select the passages the model may receive, and connect the home shortcut to your plugin settings.
- **Workspace and tablet layouts.** Choose a color theme, navigate home sections, filter activity heatmaps by year or month, and use iPad split layouts that return to a single column in narrow windows.
- **Model compatibility.** Updated model discovery, capability handling, and DeepSeek requests to reduce mismatches between model settings and request parameters.
- **Bilingual Skill names.** Built-in Skill and plugin names follow your interface language and support searches in either language. Type `/` in chat to find and select Skills by their Chinese names; original English names remain available.
- **Keep reading after expiry.** Finance and English Diary are PRO plugins. Previously enabled plugins keep their existing content and entry points after expiry; toggles and new, import, edit, and generation actions are disabled. Ordinary chat, Knowledge, and original Markdown remain available. Redundant campaign panels and plaintext past codes have been removed; direct verification refresh appears only for abnormal or offline states.
- **Repository and licensing.** The README permanently links to the website for documentation. Newly licensed material uses a source-available reference license, preserving earlier MIT grants and third-party licenses. See [LICENSE](https://github.com/AKin-lvyifang/codex-echoink/blob/2.6.0/LICENSE).

#### Download and upgrade

Visit **[the official download and installation page](https://echoink.cn/install)**. Requires Obsidian 1.11.4 or later. For manual upgrades, replace only the official `main.js`, `manifest.json`, and `styles.css`; preserve your settings and data files.

Accounts, membership, Finance, and English Diary are desktop features in this release. Mobile remains Beta, with real iOS and Android device validation pending. Finance and English Diary require active PRO; model credits are not included, and AI uses your own model service. Paid purchasing is not open during the current beta; campaign details are on the website. The plugin file exceeds Obsidian Sync Standard's 5 MB per-file limit; install or update it independently on each device.

## 2.5.2 - 2026-09-27

![EchoInk Agent 2.5.0：桌面端联网搜索与自动归档](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.5.0/assets/releases/echoink-agent-2.5.0-release.png)

### 中文

**修复 Codex 授权与对话兼容。** 修复部分 Codex 请求参数、登录令牌和流式回答格式的兼容问题；连接测试改用较低推理强度，等待上限延长至 60 秒。参数被拒绝、模型不可用、额度受限、网络故障与授权失效会分别提示，减少误报“返回格式不符合协议”或要求重新登录的情况。

**修复 Codex 对话连接。** 修复桌面端 OpenAI Codex Beta 已授权并保存模型后，发送消息仍提示“网络连接中断”的问题。其余功能沿用 2.5.0。

**需要资料时向外搜索，暂时不用的对话交给归档。**

2.5.0 为桌面端加入 Tavily 联网搜索与会话自动归档。两项功能默认关闭，由你决定何时开启。

- **联网搜索，回答附带来源。** 配置 Tavily 后，当前模型可以按问题需要搜索网页，阅读摘要并引用返回的链接。你可以继续使用已有的对话模型。
- **模型和工具分开配置。** API Provider 顶部新增“大模型 API / tool 工具”切换；Tavily 支持 Key 显隐、连接测试和独立开关。测试成功不会自动开启搜索。
- **按时间整理旧对话。** 在复盘管理中选择 7、14、30 或 90 天，超过期限未更新的对话会自动归档。正在查看、运行、排队或保留待发送草稿的对话会被跳过；已归档对话可以恢复，不会删除内容，也不需要模型服务。
- **小窗口设置更整齐。** 修复 Tavily 说明与开关在窄窗口下错位的问题。

#### 开始使用

联网搜索：打开 **设置 → EchoInk Agent → API Provider → tool 工具**，填入自己的 [Tavily API Key](https://www.tavily.com/)，测试连接后自主开启“联网搜索”。连接测试会执行一次 basic 搜索并消耗 **1 credit**；正常搜索也使用 basic，最多返回 5 条结果。Tavily 需要单独的账号与 Key，额度和价格以 [官方政策](https://docs.tavily.com/documentation/api-credits) 为准。开关调整会在已有对话的下一轮生效。

自动归档：打开 **复盘 → 管理 → 自动归档** 选择期限。检查只在插件运行时进行；可在“已归档会话”中恢复对话。当前不包含会话置顶功能。部分搜索过程摘要仍可能显示通用工具标题，实际网页结果和来源链接可正常返回。

本次新增搜索与自动归档仅用于桌面端。移动端继续保留现有 Beta 功能，iOS 与 Android 真机验证仍未完成。搜索词会发送给 Tavily，返回的摘要和链接交给当前模型用于回答；请按你的信息分享范围使用。

#### 下载与升级

需要 **Obsidian 1.11.4 及以上**。下载本页的 **main.js、manifest.json、styles.css**，放入 Vault 的 `.obsidian/plugins/codex-echoink/`，保留已有 `data.json` 和其他数据文件，重新启用插件。社区目录同步后，也可在 Obsidian 社区插件页面检查更新。

### English

**Fixed Codex authorization and chat compatibility.** Fixed compatibility issues with certain Codex request parameters, authorization tokens, and streamed responses. Connection tests now use lower reasoning effort and wait up to 60 seconds. Request rejection, unavailable models, usage limits, network failures, and expired authorization now produce distinct messages, reducing misleading response-format errors and requests to sign in again.

**Fixed Codex chat connectivity.** Fixed an issue where desktop OpenAI Codex Beta could report a network interruption when sending messages after authorization and model setup. All other features remain as in 2.5.0.

**Search outside your vault when you need sources, and archive conversations when you are done with them.**

2.5.0 brings Tavily web search and automatic conversation archiving to desktop. Both are off by default, so you choose when to enable them.

- **Search the web and follow sources.** Once Tavily is configured, your current model can search when a question calls for it, read snippets, and cite the returned links. You can keep your existing chat model.
- **Configure models and tools separately.** The API Provider page now has model API and tool API tabs. Tavily includes key visibility controls, a connection test, and its own switch. A successful test does not enable search automatically.
- **Organize older conversations by age.** Choose 7, 14, 30, or 90 days in Review settings. Conversations with no updates beyond that period are archived automatically. Conversations being viewed, running, queued, or holding an unsent draft are skipped. Archived conversations can be restored; nothing is deleted, and no model service is required.
- **Keep settings usable in narrow windows.** Tavily descriptions and the search switch now stay aligned in smaller settings windows.

#### Get started

Web search: open **Settings → EchoInk Agent → API Provider → tool 工具** (Tools), enter your own [Tavily API key](https://www.tavily.com/), test the connection, and enable web search. Each connection test makes one basic search and consumes **1 credit**. Normal searches also use basic and return up to 5 results. A separate Tavily account and key are required; quotas and pricing follow its [current policy](https://docs.tavily.com/documentation/api-credits). Switch changes apply to the next turn of an existing conversation.

Automatic archiving: choose a period under **Review → Management → Automatic archiving**. Checks run only while the plugin is active. Restore conversations from Archived conversations. Conversation pinning is not included. Some search activity summaries may still use a generic tool title; web results and source links remain available.

The new search and archiving features are desktop-only. Mobile retains its existing Beta features, and real iOS and Android device validation remains incomplete. Search queries are sent to Tavily; returned snippets and links are passed to your current model for its answer. Use search according to what you are comfortable sharing.

#### Download and upgrade

Requires **Obsidian 1.11.4 or later**. Download **main.js, manifest.json, and styles.css** from this release and place them in the vault's `.obsidian/plugins/codex-echoink/` folder. Keep existing `data.json` and other data files, then re-enable the plugin. You can also check for updates in Obsidian Community plugins once its directory picks up this version.

## 2.5.1 - 2026-09-26

![EchoInk Agent 2.5.0：桌面端联网搜索与自动归档](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.5.0/assets/releases/echoink-agent-2.5.0-release.png)

### 中文

**修复 Codex 对话连接。** 修复桌面端 OpenAI Codex Beta 已授权并保存模型后，发送消息仍提示“网络连接中断”的问题。其余功能沿用 2.5.0。

**需要资料时向外搜索，暂时不用的对话交给归档。**

2.5.0 为桌面端加入 Tavily 联网搜索与会话自动归档。两项功能默认关闭，由你决定何时开启。

- **联网搜索，回答附带来源。** 配置 Tavily 后，当前模型可以按问题需要搜索网页，阅读摘要并引用返回的链接。你可以继续使用已有的对话模型。
- **模型和工具分开配置。** API Provider 顶部新增“大模型 API / tool 工具”切换；Tavily 支持 Key 显隐、连接测试和独立开关。测试成功不会自动开启搜索。
- **按时间整理旧对话。** 在复盘管理中选择 7、14、30 或 90 天，超过期限未更新的对话会自动归档。正在查看、运行、排队或保留待发送草稿的对话会被跳过；已归档对话可以恢复，不会删除内容，也不需要模型服务。
- **小窗口设置更整齐。** 修复 Tavily 说明与开关在窄窗口下错位的问题。

#### 开始使用

联网搜索：打开 **设置 → EchoInk Agent → API Provider → tool 工具**，填入自己的 [Tavily API Key](https://www.tavily.com/)，测试连接后自主开启“联网搜索”。连接测试会执行一次 basic 搜索并消耗 **1 credit**；正常搜索也使用 basic，最多返回 5 条结果。Tavily 需要单独的账号与 Key，额度和价格以 [官方政策](https://docs.tavily.com/documentation/api-credits) 为准。开关调整会在已有对话的下一轮生效。

自动归档：打开 **复盘 → 管理 → 自动归档** 选择期限。检查只在插件运行时进行；可在“已归档会话”中恢复对话。当前不包含会话置顶功能。部分搜索过程摘要仍可能显示通用工具标题，实际网页结果和来源链接可正常返回。

本次新增搜索与自动归档仅用于桌面端。移动端继续保留现有 Beta 功能，iOS 与 Android 真机验证仍未完成。搜索词会发送给 Tavily，返回的摘要和链接交给当前模型用于回答；请按你的信息分享范围使用。

#### 下载与升级

需要 **Obsidian 1.11.4 及以上**。下载本页的 **main.js、manifest.json、styles.css**，放入 Vault 的 `.obsidian/plugins/codex-echoink/`，保留已有 `data.json` 和其他数据文件，重新启用插件。社区目录同步后，也可在 Obsidian 社区插件页面检查更新。

### English

**Fixed Codex chat connectivity.** Fixed an issue where desktop OpenAI Codex Beta could report a network interruption when sending messages after authorization and model setup. All other features remain as in 2.5.0.

**Search outside your vault when you need sources, and archive conversations when you are done with them.**

2.5.0 brings Tavily web search and automatic conversation archiving to desktop. Both are off by default, so you choose when to enable them.

- **Search the web and follow sources.** Once Tavily is configured, your current model can search when a question calls for it, read snippets, and cite the returned links. You can keep your existing chat model.
- **Configure models and tools separately.** The API Provider page now has model API and tool API tabs. Tavily includes key visibility controls, a connection test, and its own switch. A successful test does not enable search automatically.
- **Organize older conversations by age.** Choose 7, 14, 30, or 90 days in Review settings. Conversations with no updates beyond that period are archived automatically. Conversations being viewed, running, queued, or holding an unsent draft are skipped. Archived conversations can be restored; nothing is deleted, and no model service is required.
- **Keep settings usable in narrow windows.** Tavily descriptions and the search switch now stay aligned in smaller settings windows.

#### Get started

Web search: open **Settings → EchoInk Agent → API Provider → tool 工具** (Tools), enter your own [Tavily API key](https://www.tavily.com/), test the connection, and enable web search. Each connection test makes one basic search and consumes **1 credit**. Normal searches also use basic and return up to 5 results. A separate Tavily account and key are required; quotas and pricing follow its [current policy](https://docs.tavily.com/documentation/api-credits). Switch changes apply to the next turn of an existing conversation.

Automatic archiving: choose a period under **Review → Management → Automatic archiving**. Checks run only while the plugin is active. Restore conversations from Archived conversations. Conversation pinning is not included. Some search activity summaries may still use a generic tool title; web results and source links remain available.

The new search and archiving features are desktop-only. Mobile retains its existing Beta features, and real iOS and Android device validation remains incomplete. Search queries are sent to Tavily; returned snippets and links are passed to your current model for its answer. Use search according to what you are comfortable sharing.

#### Download and upgrade

Requires **Obsidian 1.11.4 or later**. Download **main.js, manifest.json, and styles.css** from this release and place them in the vault's `.obsidian/plugins/codex-echoink/` folder. Keep existing `data.json` and other data files, then re-enable the plugin. You can also check for updates in Obsidian Community plugins once its directory picks up this version.

## 2.5.0 - 2026-09-22

![EchoInk Agent 2.5.0：桌面端联网搜索与自动归档](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.5.0/assets/releases/echoink-agent-2.5.0-release.png)

### 中文

**需要资料时向外搜索，暂时不用的对话交给归档。**

2.5.0 为桌面端加入 Tavily 联网搜索与会话自动归档。两项功能默认关闭，由你决定何时开启。

- **联网搜索，回答附带来源。** 配置 Tavily 后，当前模型可以按问题需要搜索网页，阅读摘要并引用返回的链接。你可以继续使用已有的对话模型。
- **模型和工具分开配置。** API Provider 顶部新增“大模型 API / tool 工具”切换；Tavily 支持 Key 显隐、连接测试和独立开关。测试成功不会自动开启搜索。
- **按时间整理旧对话。** 在复盘管理中选择 7、14、30 或 90 天，超过期限未更新的对话会自动归档。正在查看、运行、排队或保留待发送草稿的对话会被跳过；已归档对话可以恢复，不会删除内容，也不需要模型服务。
- **小窗口设置更整齐。** 修复 Tavily 说明与开关在窄窗口下错位的问题。

#### 开始使用

联网搜索：打开 **设置 → EchoInk Agent → API Provider → tool 工具**，填入自己的 [Tavily API Key](https://www.tavily.com/)，测试连接后自主开启“联网搜索”。连接测试会执行一次 basic 搜索并消耗 **1 credit**；正常搜索也使用 basic，最多返回 5 条结果。Tavily 需要单独的账号与 Key，额度和价格以 [官方政策](https://docs.tavily.com/documentation/api-credits) 为准。开关调整会在已有对话的下一轮生效。

自动归档：打开 **复盘 → 管理 → 自动归档** 选择期限。检查只在插件运行时进行；可在“已归档会话”中恢复对话。当前不包含会话置顶功能。部分搜索过程摘要仍可能显示通用工具标题，实际网页结果和来源链接可正常返回。

本次新增搜索与自动归档仅用于桌面端。移动端继续保留现有 Beta 功能，iOS 与 Android 真机验证仍未完成。搜索词会发送给 Tavily，返回的摘要和链接交给当前模型用于回答；请按你的信息分享范围使用。

#### 下载与升级

需要 **Obsidian 1.11.4 及以上**。下载本页的 **main.js、manifest.json、styles.css**，放入 Vault 的 `.obsidian/plugins/codex-echoink/`，保留已有 `data.json` 和其他数据文件，重新启用插件。社区目录同步后，也可在 Obsidian 社区插件页面检查更新。

### English

**Search outside your vault when you need sources, and archive conversations when you are done with them.**

2.5.0 brings Tavily web search and automatic conversation archiving to desktop. Both are off by default, so you choose when to enable them.

- **Search the web and follow sources.** Once Tavily is configured, your current model can search when a question calls for it, read snippets, and cite the returned links. You can keep your existing chat model.
- **Configure models and tools separately.** The API Provider page now has model API and tool API tabs. Tavily includes key visibility controls, a connection test, and its own switch. A successful test does not enable search automatically.
- **Organize older conversations by age.** Choose 7, 14, 30, or 90 days in Review settings. Conversations with no updates beyond that period are archived automatically. Conversations being viewed, running, queued, or holding an unsent draft are skipped. Archived conversations can be restored; nothing is deleted, and no model service is required.
- **Keep settings usable in narrow windows.** Tavily descriptions and the search switch now stay aligned in smaller settings windows.

#### Get started

Web search: open **Settings → EchoInk Agent → API Provider → tool 工具** (Tools), enter your own [Tavily API key](https://www.tavily.com/), test the connection, and enable web search. Each connection test makes one basic search and consumes **1 credit**. Normal searches also use basic and return up to 5 results. A separate Tavily account and key are required; quotas and pricing follow its [current policy](https://docs.tavily.com/documentation/api-credits). Switch changes apply to the next turn of an existing conversation.

Automatic archiving: choose a period under **Review → Management → Automatic archiving**. Checks run only while the plugin is active. Restore conversations from Archived conversations. Conversation pinning is not included. Some search activity summaries may still use a generic tool title; web results and source links remain available.

The new search and archiving features are desktop-only. Mobile retains its existing Beta features, and real iOS and Android device validation remains incomplete. Search queries are sent to Tavily; returned snippets and links are passed to your current model for its answer. Use search according to what you are comfortable sharing.

#### Download and upgrade

Requires **Obsidian 1.11.4 or later**. Download **main.js, manifest.json, and styles.css** from this release and place them in the vault's `.obsidian/plugins/codex-echoink/` folder. Keep existing `data.json` and other data files, then re-enable the plugin. You can also check for updates in Obsidian Community plugins once its directory picks up this version.

## 2.4.1 - 2026-09-21

![EchoInk Agent 2.4.1 移动端 Beta，Demo 界面示意](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.4.1/assets/releases/echoink-agent-2.4.1-release.png)

### 中文

**把思考，带在身边。**

2.4.1 加入移动端 Beta。同一个插件包在手机上打开移动界面，在电脑上继续使用原有桌面形态和功能。

- **在手机上对话。** 配置 API Key、接口和模型后即可提问，支持 OpenAI Chat Completions 和 Responses。当前回答会在完整返回后显示。
- **读取笔记，写成 Markdown。** 查找并读取当前仓库的笔记，再让 EchoInk 整理为新的 Markdown 文件。已有同名文件不会被覆盖；只读权限下不会创建笔记。
- **记住有用的背景。** 在移动会话中保存和召回本地记忆，也可以查看、编辑或忘记某一条。关闭长期记忆会停止召回与写入；未配置模型时仍能管理已有本地历史和记忆。
- **自定义欢迎语。** 在基础设置中修改空会话的欢迎标题和问候语，输入后自动保存。关闭自定义或留空时使用默认文案，关闭开关会保留已填内容。

#### 使用与升级

下载本页的 **main.js、manifest.json、styles.css**，放入 Vault 的 `.obsidian/plugins/codex-echoink/`，保留已有 `data.json` 和 `mobile/`，重新启用插件。社区目录同步版本后，也可在 Obsidian 社区插件页面检查更新。

手机启用后运行 **“打开移动对话”**，进入 **设置 → API Provider → 模型与提供商** 配置模型；在 **复盘 → 记忆** 管理本地记忆，在 **基础设置** 修改欢迎语。电脑用户按原有方式使用，无需切换为手机界面。

需要 **Obsidian 1.11.4 及以上**。移动 Beta 以 iOS 为优先方向，Android 共用移动入口，可参与实验性测试；**真实 iOS、Android 设备验收尚未完成**。桌面保留既有能力。

移动端当前不包含跨设备记忆同步、后台任务、CLI、附件或完整桌面 Skills/MCP 能力，移动与桌面的会话和记忆分别保存。头图中的手机界面来自 Demo，仅为功能示意，不代表其中所有模块已接通。

### English

**Take your thoughts with you.**

2.4.1 introduces Mobile Beta. The same plugin package opens the mobile interface on a phone and keeps the existing desktop interface and features on a computer.

- **Chat on your phone.** Configure an API key, endpoint, and model to start asking questions. OpenAI Chat Completions and Responses are supported. Replies currently appear after the complete response arrives.
- **Read notes and create Markdown.** Find and read notes in the current vault, then ask EchoInk to turn them into a new Markdown file. Existing files with the same name are not overwritten, and read-only access prevents note creation.
- **Keep useful context.** Save and recall local memory in mobile conversations, or view, edit, and forget individual entries. Turning long-term memory off stops recall and writes. Existing local history and memory can still be managed without a configured model.
- **Customize the welcome.** Change the empty conversation's title and greeting in General settings; edits save automatically. Disabling customization or leaving a field blank restores the default wording. Turning it off keeps your saved text.

#### Use and upgrade

Download **main.js, manifest.json, and styles.css** from this release and place them in the vault's `.obsidian/plugins/codex-echoink/` folder. Keep existing `data.json` and `mobile/`, then re-enable the plugin. You can also check for updates in Obsidian Community plugins once its directory has picked up this version.

On mobile, run **打开移动对话** (Open mobile chat), then configure a model under **Settings → API Provider → 模型与提供商** (Models and providers). Manage local memory under **复盘 → 记忆** (Review → Memory) and customize the welcome under **基础设置** (General). The mobile interface is currently in Chinese. Desktop users can continue with their existing workflow.

Requires **Obsidian 1.11.4 or later**. Mobile Beta prioritizes iOS. Android uses the same mobile entry and is available for experimental testing; **real iOS and Android device validation is not complete**. Desktop retains its existing capabilities.

Mobile does not yet include cross-device memory sync, background tasks, CLI, attachments, or the complete desktop Skills/MCP features. Mobile and desktop conversations and memory are stored separately. The phone screen in the cover comes from a Demo and is illustrative; not every module shown is connected.

## 2.4.0 - 2026-09-20

![EchoInk Agent 2.4.0](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.4.0/assets/releases/echoink-agent-2.4.0-release.png)

### 中文

**顺着联系，读懂笔记。**

2.4.0 让 Ask 可以顺着笔记之间的联系继续阅读，也让整理后的知识保留更多适用背景。

- **按问题续读相关资料。** 找到一篇笔记后，模型可以查看它链接到的文章，以及引用它的其他笔记，再选择需要的内容继续读。是否补找资料、是否已经足够回答，由模型结合问题判断，无需读完全部链接。
- **整理时间与适用条件。** `/maintain` 可按需补充主题、时间、资料性质、适用条件和关系描述，帮助后续阅读区分不同项目、版本，以及预算与实际数据。原有笔记仍可直接使用，不要求补齐固定字段。
- **分清读过什么。** 已交付的正文片段与尚待查看的线索分开记录；未读完的长文、读取失败或未完整返回的结果，不再被当作完整阅读。单份资料缺失时，模型仍可使用其他可用材料继续处理。
- **失败提示与显示修复。** 文件尚未创建或路径变化时，显示可确定的具体原因；失败的操作不再显示“读取完成”。旧记录没有具体原因时如实说明。失败卡片的字号、行高和间距与外层过程节点统一。

#### 使用与升级

在对话中输入 `/ask`，例如“这个项目最后实际花了多少，与预算差多少？”，让模型按需要查阅相关笔记。用 `/maintain` 整理新资料时，可要求保留时间和适用条件。升级无需重新初始化仓库或重设模型。

关联阅读提供更多判断依据；金额、比例等结论仍应核对原文和计算，模型可能误解条件或作出不准确的推断。

在 Obsidian 社区插件页面检查更新，或下载本页的 **main.js、manifest.json、styles.css**，放入 Vault 的 `.obsidian/plugins/codex-echoink/` 后重新启用插件；保留自己的 `data.json`。

需要 **Obsidian Desktop 1.11.4 及以上**，暂不支持移动端。本轮关联阅读与失败提示已在 macOS 实机验证，Windows/Linux 的对应实机操作尚未验证。头图为功能示意。

### English

**Follow the connections between your notes.**

2.4.0 lets Ask continue reading through related notes and gives maintained knowledge more context about when it applies.

- **Read related material as needed.** After finding a note, the model can inspect its outgoing links and backlinks, then choose what to read next. It decides whether to find more material or answer based on the question; it does not need to open every link.
- **Keep time periods and conditions.** `/maintain` can add subjects, time periods, source types, applicability conditions, and relationship descriptions to help distinguish projects, versions, and budgeted versus actual figures. Existing notes remain usable without a fixed set of required fields.
- **Distinguish what has been read.** Delivered passages are tracked separately from leads still to explore. Partially read notes, failed reads, and incomplete results are no longer treated as fully read. A missing source does not prevent the model from continuing with other available material.
- **Clearer failures and consistent presentation.** Missing files or changed paths now show the specific cause when known, and failed operations are no longer labeled as complete. Older records without a detailed cause say so. Failure cards use font sizes, line heights, and spacing consistent with surrounding process entries.

#### Use and upgrade

Enter `/ask` in a conversation and ask, for example, “How much did this project actually cost, and how did that compare with the budget?” The model can consult related notes as needed. When organizing new material with `/maintain`, you can ask it to preserve time periods and applicability conditions. Upgrading does not require vault reinitialization or model reconfiguration.

Related reading provides more evidence for a judgment. Check source passages and calculations for conclusions involving amounts or ratios; the model can still misunderstand conditions or make inaccurate inferences.

Check for updates in Obsidian's Community plugins page, or download **main.js, manifest.json, and styles.css** from this release, place them in the vault's `.obsidian/plugins/codex-echoink/` folder, and re-enable the plugin. Keep your own `data.json`.

Requires **Obsidian Desktop 1.11.4 or later**. Mobile is not supported. Related reading and failure feedback have been validated in the macOS app; corresponding Windows/Linux interactions have not received real-app validation. The cover is illustrative.

## 2.3.2 - 2026-09-19

![EchoInk Agent 2.3.2](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.3.2/assets/releases/echoink-agent-2.3.2-release.png)

### 中文

**更轻，更顺手。**

2.3.2 重点缩小插件包体，并改善设置页和聊天区的下拉交互。

- **主文件减少约 46.4%。** `main.js` 从 2.3.1 的约 9.27 MB 降至约 4.97 MB（4.74 MiB），已低于 Obsidian Sync Standard 的 5 MiB 单文件上限。PDF 阅读、图片处理、完整中文拼音搜索及已有模型能力继续保留。
- **点击外部即可取消下拉。** 在设置页下拉框以及聊天模型、参数菜单中，点空白或其他位置就会收起列表，保留原选择；鼠标悬停只高亮，点击选项才确认。修复也覆盖独立窗口中的菜单打开和取消。
- **当前模型显示品牌图标。** “EchoInk 当前模型”的已选项和列表选项现在使用与 Provider 页一致的图标，深度求索等服务商更容易辨认。

#### 使用与升级

升级后直接使用原有设置和模型，无需重新初始化仓库。在 **设置 → EchoInk Agent → 知识库** 中查看当前模型图标；设置下拉和聊天参数菜单均可点击外部取消。

在 Obsidian 社区插件页面检查更新，或下载本页的 **main.js、manifest.json、styles.css**，放入 Vault 的 `.obsidian/plugins/codex-echoink/` 后重新启用插件；保留自己的 `data.json`。是否同步插件仍取决于你的同步设置。

需要 **Obsidian Desktop 1.11.4 及以上**，暂不支持移动端。Windows/Linux 的窗口交互尚未进行本轮实机验证。头图为功能示意。

### English

**Lighter to download. Smoother to use.**

2.3.2 focuses on a smaller plugin bundle and better dropdown interactions in settings and chat.

- **Main file reduced by about 46.4%.** `main.js` shrinks from about 9.27 MB in 2.3.1 to about 4.97 MB (4.74 MiB), below the 5 MiB per-file limit of Obsidian Sync Standard. PDF reading, image processing, full Chinese pinyin search, and existing model capabilities are preserved.
- **Click outside to cancel.** Settings dropdowns and chat model/parameter menus close when you click a blank area or elsewhere, keeping the previous selection. Hover highlights an option; clicking confirms it. This also fixes menu opening and dismissal in separate windows.
- **Brand icons for the current model.** The selected value and options under **EchoInk current model** now use the same icons as the Provider page, making services such as DeepSeek easier to recognize.

#### Use and upgrade

Keep using your existing settings and models after upgrading; vault reinitialization is not required. Open **Settings → EchoInk Agent → Knowledge** to see the current model's brand icon. Click outside settings dropdowns and chat parameter menus to cancel.

Check for updates in Obsidian's Community plugins page, or download **main.js, manifest.json, and styles.css** from this release, place them in the vault's `.obsidian/plugins/codex-echoink/` folder, and re-enable the plugin. Keep your own `data.json`. Whether plugins are synced still depends on your sync settings.

Requires **Obsidian Desktop 1.11.4 or later**. Mobile is not supported. Window interactions have not received real-app validation on Windows/Linux for this release. The cover is illustrative.

## 2.3.1 - 2026-09-19

![EchoInk Agent 2.3.1](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.3.1/assets/releases/echoink-agent-2.3.1-release.png)

### 中文

**目录看得懂，整理有交代。**

2.3.1 是一次日常体验优化，重点改进知识库整理、待办统计和操作反馈。

- **目录中英双语：** 初始化和维护使用中英文分类与文件夹名称。已有仓库可点击“优化名称”，将英文一级目录和 Wiki 分类目录实际改名，例如 `raw` 变为 `原始资料（raw）`；已有双语目录继续复用。
- **复原仓库：** 初始化前保存原始目录记录，之后可把记录中的文件移回原位置。保留最新文件内容和新增文件，同名冲突会保留并说明；这是目录位置恢复，不是内容版本回滚。
- **初始化更顺畅：** 已有目录直接复用，只补缺失项；单个文件的问题单独说明。Raw 属性或标签更新不再阻断分析，正文变化会重新读取。模型读完资料后认为无需新增知识，也属于正常结果；尚未读取的资料继续列为待处理。
- **进度和原因说清楚：** 分项显示“准备目录”“归档文件”“分析笔记”的动作、数量和单位。暂停、运行中断和具体错误分别说明，下一步对应实际按钮；初始化需要回答模型问题时，可在当前页面处理。
- **待办年度热力图：** 在待办设置中查看累计、今日和全年完成数，切换年份，指向格子查看当天数量。旧记录没有完成日期时只计入累计，不会被随意补到某一天。
- **细节修复：** 改善小窗口下的设置布局，统一新增目录操作卡片；修复 Windows 上部分头像与身份保存报错，以及自定义配置目录、弹出窗口消息测量和收藏失败后的提示与状态恢复。

#### 使用与升级

在 **设置 → EchoInk Agent → 知识库 → 目录管理** 中使用“优化名称”和“复原”；没有原始目录记录时，“复原”不可用。年度完成记录位于 **待办** 设置页。升级本身不要求重新初始化仓库。

在 Obsidian 社区插件页面检查更新，或下载本页的 **main.js、manifest.json、styles.css**，放入 Vault 的 `.obsidian/plugins/codex-echoink/` 后重新启用插件；保留自己的 `data.json`。

需要 **Obsidian Desktop 1.11.4 及以上**，暂不支持移动端。本轮新增目录改名与初始化反馈的完整实机复验尚未完成，Windows/Linux 的对应实机操作也尚未验证。主文件仍超过 Obsidian Sync Standard 的 5 MiB 单文件限制，使用该方案时请在各设备分别更新。头图为功能示意。

### English

**Readable folders. Clearer organization progress.**

2.3.1 focuses on everyday improvements to knowledge organization, to-do statistics, and action feedback.

- **Bilingual folder names:** Initialization and maintenance use Chinese and English category and folder names. In existing vaults, select **Optimize names** to rename English root folders and Wiki category folders on disk—for example, `raw` becomes `原始资料（raw）`. Existing bilingual folders are reused.
- **Restore vault:** Initialization saves a record of the original folder layout. Restore moves recorded files back to their original locations while keeping their latest content and new files. Conflicts are preserved and explained. This restores locations, not earlier versions of file content.
- **Smoother initialization:** Existing folders are reused and missing ones are added; individual file issues are reported separately. Raw property or tag updates no longer interrupt analysis, and changed note bodies are read again. A model review that reads the sources and finds no new knowledge to add is also a valid result; unread sources remain pending.
- **Clear progress and reasons:** Folder preparation, file organization, and note analysis are listed with explicit actions, counts, and units. Pauses, interruptions, and specific errors are distinguished, with next steps matching the available buttons. Questions from the model can be answered on the initialization page.
- **Yearly to-do heatmap:** View total, today, and annual completion counts in To-dos settings. Switch years and hover over a day for its count. Older completions without a known date count toward the total only; no date is invented.
- **Detail fixes:** Improved settings layouts in smaller windows and consistent cards for folder actions. Fixed some avatar and identity save errors on Windows, custom configuration-folder paths, message measurement in pop-out windows, and feedback and state recovery after a failed favorite save.

#### Use and upgrade

Open **Settings → EchoInk Agent → Knowledge → Folder management** for **Optimize names** and **Restore**. Restore is unavailable without an original layout record. Annual completion history is in **To-dos** settings. Upgrading does not require vault reinitialization.

Check for updates in Obsidian's Community plugins page, or download **main.js, manifest.json, and styles.css** from this release, place them in the vault's `.obsidian/plugins/codex-echoink/` folder, and re-enable the plugin. Keep your own `data.json`.

Requires **Obsidian Desktop 1.11.4 or later**. Mobile is not supported. Full real-app revalidation of the new folder-renaming and initialization-feedback flow remains pending, including corresponding Windows/Linux interaction. The main file still exceeds Obsidian Sync Standard's 5 MiB per-file limit; update each device separately if you use that plan. The cover is illustrative.

## 2.3.0 - 2026-09-13

![EchoInk Agent 2.3.0](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.3.0/assets/releases/echoink-agent-2.3.0-release.png)

### 中文

**随时提问，接着完成。**

EchoInk Agent 2.3.0 新增快捷 AI 小窗与 Markdown 待办，并让设置和长对话更容易浏览。

#### 在当前工作旁边，打开一段对话

Obsidian 保持运行时，可以在其他应用中用全局快捷键唤起 AI 小窗，直接输入和提问。小窗可以拖动；关闭后，对话回到 Obsidian 右侧栏顶部，继续使用同一段会话。草稿、附件和已选择的笔记引用一起保留，正在生成的回答也能继续。

在 **设置 → EchoInk Agent → 基础设置 → 快捷 AI 小窗** 中开启并设置快捷键，默认是 macOS 的 **⌘⇧E**、Windows/Linux 的 **Ctrl+Shift+E**。再次按快捷键或按 Esc 可收起小窗；若组合已被占用，请换一个快捷键。

#### 待办留在你能直接编辑的笔记里

首页新增待办表格，支持事项、相关人员、截止日期、分类与完成状态。可以按分类和完成状态组合筛选，标题旁的进度条显示当前分类的完成情况。

点击首页的 **新增待办** 开始记录；在独立的 **待办** 设置页管理分类或打开源文件。内容保存在当前 Vault 的 **EchoInk/待办.md**，也可以直接用 Obsidian 编辑。保存失败时保留表单输入；在表格操作期间发生的源文件编辑会被保留。删除分类会把相关事项转为未分类，不会删除待办。

#### 小窗口里也能看清入口

一级设置导航改为书签式：未选中时只显示图标，选中后升起并展开名称，再衔接图标原有动画；悬停可以查看完整名称。**布局与外观** 独立成页，集中控制首页入口显示。长对话右侧新增轮次导航，可以预览并跳到需要回看的位置。

#### 下载与升级

- 已安装用户可在 Obsidian 社区插件页面检查更新。手动安装请下载本页的 **main.js、manifest.json、styles.css**，放入 Vault 的 `.obsidian/plugins/codex-echoink/` 后重新启用；保留自己的 `data.json`。
- 从 2.2.2 升级无需重新初始化知识库。已有会话、Provider 配置和长期记忆继续保留；若存在旧版待办配置，将迁入 Markdown 源文件并保留迁移备份。
- 支持 **Obsidian Desktop 1.11.4 及以上**，暂不支持移动端。快捷 AI 小窗已在 macOS 实机验证；Windows/Linux 的小窗交互尚未完成实机验证。
- 主文件仍超过 Obsidian Sync Standard 的 5 MiB 单文件限制，使用该方案时请在各设备分别更新。头图为功能示意，实际界面与数据以插件为准。

### English

**Ask when you need to. Pick up where you left off.**

EchoInk Agent 2.3.0 adds a quick AI window and Markdown to-dos, with easier navigation for settings and long conversations.

#### Open a conversation beside your work

While Obsidian is running, use a global shortcut from another application to open the AI window and start typing. Move it wherever you need it. Closing the window returns the same conversation to the top tab group in Obsidian's right sidebar, keeping drafts, attachments, selected note references, and any response still being generated.

Enable it under **Settings → EchoInk Agent → General → Quick AI window** and choose a shortcut. The default is **⌘⇧E** on macOS or **Ctrl+Shift+E** on Windows/Linux. Press the shortcut again or Esc to hide the window. Choose another combination if the shortcut is already occupied.

#### Keep to-dos in a note you can edit

The homepage now includes a to-do table with people, due dates, categories, and completion states. Combine category and completion filters; the compact progress bar shows completion for the current category.

Select **Add to-do** on the homepage. Manage categories or open the source file from the separate **To-dos** settings tab. Tasks live in **EchoInk/待办.md** in the current vault and can also be edited directly in Obsidian. Failed saves keep form input, and source-file edits made during table operations are preserved. Deleting a category moves its tasks to Uncategorized without deleting them.

#### Clearer navigation in a small window

Settings now use bookmark-style tabs: inactive tabs show an icon, while the selected tab rises and reveals its name before playing its existing icon animation. Hover for the full label. **Layout & appearance** has its own tab for homepage visibility controls. A new turn navigator along the right edge of long conversations lets you preview and jump to earlier turns.

#### Download and upgrade

- Check for updates in Obsidian's Community plugins page. For manual installation, download **main.js, manifest.json, and styles.css** from this release, place them in the vault's `.obsidian/plugins/codex-echoink/` folder, and re-enable the plugin. Keep your own `data.json`.
- Upgrading from 2.2.2 does not require vault reinitialization. Conversations, Provider settings, and long-term memory are retained. Existing legacy to-dos are migrated to the Markdown source with a migration backup.
- Requires **Obsidian Desktop 1.11.4 or later**. Mobile is not supported. The quick window has been verified on macOS; real-device quick-window interaction on Windows/Linux remains unverified.
- The main file still exceeds Obsidian Sync Standard's 5 MiB per-file limit; update each device separately if you use that plan. The cover is an illustration; the plugin is the source of truth for UI and data.

## 2.2.2 - 2026-09-09

![EchoInk Agent 2.2.0](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.2.0/assets/releases/echoink-agent-2.2.0-release.png)

### 中文

修复了 Windows 上无法启用插件的问题。

**每次回来，都有一个继续的地方。**

昨天写到一半的想法，这周反复翻过的笔记，还有那条来不及整理的灵感，现在可以在同一个首页里接起来。EchoInk Agent 2.2.2 带来重新设计的个人知识工作台，以及从基础设置到知识库管理的完整界面更新。熟悉的 Obsidian 文件夹、笔记标签和右侧 Agent 依然各在其位，你与知识之间的路径变得更清楚了。

#### 打开首页，就能接上思路

“最近笔记”把新建和修改过的内容带回眼前；想找更早的内容，搜索就在页面内展开，结果随输入出现在下方。临时冒出的念头也有了顺手的入口：点击 **快速记录**，直接在 Inbox 新建一篇空白笔记，打开就能写。

点击最近笔记或搜索结果，会在 Obsidian 笔记标签中打开。首页本身也是工作区里的一个标签，需要时随时切回来，关闭后也能从左侧 EchoInk 入口重新打开。

#### 积累不只是一串数字，也是可以重返的日子

本周足迹把写下、修改和重读放在一起，让你看见知识是怎样一点点长出来的。日历把日记和活动串回具体日期，方便从“那天做了什么”找回一段思考。

点击某一天查看当天记录，或用 **回看这一周** 打开足迹列表，再从列表进入笔记。足迹从启用记录后开始积累，同一天对同一篇笔记的同类操作会合并，不会凭空补出旧历史。

#### 给知识一个去处，也给下一步一个入口

Wiki、Outputs、Projects、Inbox、Journal、Review 六张卡片，分别承接知识、成果、项目、灵感、日记与回顾。柔和的色彩和轻盈的悬停动作，让入口容易辨认；鼠标移上去，下一步的动作自然浮现。

- **Wiki / Outputs / Projects / Inbox：** 打开对应目录入口笔记的 Obsidian 原生局部图谱，沿着与它相连的笔记继续探索。
- **Journal：** 选择模板开始日记；想先聊聊今天，可以用首页上方的 **对话写日记**，和 Agent 一起梳理。
- **Review：** 在右侧开启一段新的知识复盘对话，沿着已有笔记逐步回看、连接和追问。是否写入笔记，仍由你确认。

#### 设置终于有了同一种节奏

五个设置页及其详情页统一了卡片、行距、按钮、开关、输入框和下拉选择。模型连接、资源管理、知识库状态与复盘各有清楚的位置；窗口缩小、放大或切换中英文时，内容会随可用空间调整。

在 **API Provider** 中按分组选择服务、启用模型并调整默认模型与参数；在 **Skills & MCP** 中搜索资源、查看详情或编辑配置。需要解释时，把鼠标放到标题旁的问号上即可，日常操作不必被长段说明打断。

知识库状态也更容易读懂：在 **知识库管理** 中查看本地结构评分、体检记录与维护进度。评分来自实际目录、索引文件和来源状态；它反映结构准备情况，不代表笔记内容质量，也不等于一次完整的全库诊断。

#### 整理已有笔记，先看清它们将去哪里

自定义初始化按目录展示，每个文件夹占一行。即使笔记很多，也不用在一张不断变长的分配表里来回寻找。

进入 **知识库管理 → 自定义方案**，点击目录右侧的添加入口，搜索标题或路径，批量选中笔记。你可以查看已分配内容、撤回选择，再检查整理预览。只有点击 **开始初始化** 后才真正执行整理，决定之前可以从容调整。

#### 第一次见面，有人带你走到入口

五步引导换上了与新首页一致的聚光提示和进度卡片，从左侧入口、设置、模型连接，一直带到知识库方案和 Agent 画像。每一步都对准实际界面，不需要对照说明猜按钮在哪。

用“下一步”继续，也可以返回、跳步或随时退出；完成页支持再看一遍。引导负责介绍位置，连接模型和整理笔记仍由你操作。

#### 让等待少打断一点工作

在 EchoInk 对话栏保持打开时，可以切到另一段会话继续工作，原会话仍会运行，完成后显示未读提示；需要时也能分别停止。首页、设置和对话栏补齐了英文界面，用户自己的笔记与聊天内容保留原语言。插件主文件从 2.1.0 的约 12.64 MiB 减至约 8.71 MiB，下载体积减少约 31%。

#### 下载与升级

- 从 **2.1.0** 可以直接升级，无需重新初始化知识库或重建会话、长期记忆；已有 Provider 与模型配置继续使用。
- 已安装用户可在 Obsidian 社区插件页面检查更新。手动安装请下载本页的 **main.js、manifest.json、styles.css**，放入 Vault 的 `.obsidian/plugins/codex-echoink/`，然后重新启用插件。不要覆盖自己的 `data.json`。
- 仍支持 **Obsidian Desktop 1.11.4 及以上**，暂不支持移动端。主文件仍超过 Obsidian Sync Standard 的 5 MiB 单文件上限，使用该方案时请在各设备分别更新。
- 头图展示的是首页示意内容；实际笔记、数量、足迹与状态来自你的知识库。

### English

Fixed an issue that prevented the plugin from being enabled on Windows.

**A place to pick up where you left off.**

An unfinished thought, a note you kept returning to this week, an idea you haven't sorted yet: EchoInk Agent 2.2.2 brings them together in a redesigned personal knowledge workspace. A complete settings refresh makes the rest of the plugin easier to navigate, while your familiar Obsidian folders, note tabs, and Agent sidebar stay in place.

#### Open your workspace and find your thread

Recent notes bring newly created and edited pages back into view. Search expands within the page, with suggestions appearing below as you type. For a passing idea, select **Quick note** to create and open a blank note in Inbox, ready to write.

Select a recent note or search result to open it in an Obsidian note tab. The workspace is a tab too: return whenever you need it, or reopen it from the left EchoInk entry if you close it.

#### See your progress as days you can return to

Weekly activity brings writing, editing, and rereading together. The calendar connects journals and activity to a date, giving you another way to recover a line of thought.

Select a day to see its records, or open **View this week** and follow an entry back to its note. Activity starts accumulating when tracking is enabled; matching actions on the same note and day are combined. Earlier activity is not invented or backfilled.

#### A home for your knowledge, a clear next step

Six cards—Wiki, Outputs, Projects, Inbox, Journal, and Review—connect knowledge, finished work, projects, ideas, daily writing, and reflection. Gentle colors distinguish the destinations, and a light hover animation reveals each action.

- **Wiki / Outputs / Projects / Inbox:** Open the native Obsidian local graph for that folder's index note and explore the notes connected to it.
- **Journal:** Choose a template to start writing. Prefer talking first? Use **Journal with your Agent** at the top of the workspace to reflect on your day with the Agent.
- **Review:** Start a fresh knowledge-review conversation in the right sidebar, revisiting notes and exploring connections one step at a time. Writing changes back to notes still requires your confirmation.

#### Settings with a consistent rhythm

All five settings tabs and their detail pages now share cards, spacing, buttons, switches, inputs, and selectors. Model connections, resources, knowledge status, and review tools each have a clear place. Layouts adapt to the available space as windows resize or the interface switches between Chinese and English.

Under **API Provider**, choose a service by group, enable models, and adjust defaults and parameters. Under **Skills & MCP**, search resources, open details, and edit configuration. Hover over a question mark beside a heading for an explanation when you need it.

Under **Knowledge**, inspect the local structure score, check history, and maintenance progress. The score uses actual directory, index-file, and source status. It describes structural readiness, not the quality of your writing or a comprehensive vault diagnosis.

#### Organize existing notes after seeing where they will go

Custom initialization gives each destination folder one row, so a large collection of notes no longer turns into a sprawling assignment table.

Open **Knowledge → Custom plan**, select the add action beside a folder, search by title or path, and choose multiple notes. Review assigned items, undo selections, and check the plan. Organization runs only after you select **Start initialization**, leaving room to adjust your choices first.

#### A clearer first meeting

The redesigned five-step guide uses focused highlights and progress cards that match the new workspace. It points to the actual left-side entry, settings, model connection, knowledge plan, and Agent profile.

Continue with Next, go back, jump between steps, or leave at any time. The completion screen lets you replay the guide. It shows you around; connecting a model and organizing notes remain your actions.

#### Keep working while another conversation finishes

While the EchoInk chat view remains open, switch to another conversation and continue working. The earlier conversation can keep running and shows an unread indicator when it finishes; runs can also be stopped individually. English now covers the workspace, settings, and chat sidebar, while your own notes and conversations keep their original language. The main plugin file has dropped from about 12.64 MiB in 2.1.0 to 8.71 MiB, a download-size reduction of roughly 31%.

#### Download and upgrade

- Upgrade directly from **2.1.0** without reinitializing Knowledge or rebuilding conversations and long-term memory. Existing Provider and model settings remain available.
- Check for updates in Obsidian's Community plugins page. For manual installation, download **main.js, manifest.json, and styles.css** from this release, place them in your vault's `.obsidian/plugins/codex-echoink/` folder, and re-enable the plugin. Keep your existing `data.json`.
- Requires **Obsidian Desktop 1.11.4 or later**; mobile is not supported. The main file still exceeds Obsidian Sync Standard's 5 MiB per-file limit, so update each device separately when using that plan.
- The cover uses illustrative homepage content. Your actual notes, counts, activity, and status come from your own vault.

[Full changes / 完整变更](https://github.com/AKin-lvyifang/codex-echoink/compare/2.1.0...2.2.2)

## 2.2.1 - 2026-09-08

![EchoInk Agent 2.2.1](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.2.1/assets/releases/echoink-agent-2.2.1-release.png)

### 中文

**每次回来，都有一个继续的地方。**

昨天写到一半的想法，这周反复翻过的笔记，还有那条来不及整理的灵感，现在可以在同一个首页里接起来。EchoInk Agent 2.2.1 带来重新设计的个人知识工作台，以及从基础设置到知识库管理的完整界面更新。熟悉的 Obsidian 文件夹、笔记标签和右侧 Agent 依然各在其位，你与知识之间的路径变得更清楚了。

#### 打开首页，就能接上思路

“最近笔记”把新建和修改过的内容带回眼前；想找更早的内容，搜索就在页面内展开，结果随输入出现在下方。临时冒出的念头也有了顺手的入口：点击 **快速记录**，直接在 Inbox 新建一篇空白笔记，打开就能写。

点击最近笔记或搜索结果，会在 Obsidian 笔记标签中打开。首页本身也是工作区里的一个标签，需要时随时切回来，关闭后也能从左侧 EchoInk 入口重新打开。

#### 积累不只是一串数字，也是可以重返的日子

本周足迹把写下、修改和重读放在一起，让你看见知识是怎样一点点长出来的。日历把日记和活动串回具体日期，方便从“那天做了什么”找回一段思考。

点击某一天查看当天记录，或用 **回看这一周** 打开足迹列表，再从列表进入笔记。足迹从启用记录后开始积累，同一天对同一篇笔记的同类操作会合并，不会凭空补出旧历史。

#### 给知识一个去处，也给下一步一个入口

Wiki、Outputs、Projects、Inbox、Journal、Review 六张卡片，分别承接知识、成果、项目、灵感、日记与回顾。柔和的色彩和轻盈的悬停动作，让入口容易辨认；鼠标移上去，下一步的动作自然浮现。

- **Wiki / Outputs / Projects / Inbox：** 打开对应目录入口笔记的 Obsidian 原生局部图谱，沿着与它相连的笔记继续探索。
- **Journal：** 选择模板开始日记；想先聊聊今天，可以用首页上方的 **对话写日记**，和 Agent 一起梳理。
- **Review：** 在右侧开启一段新的知识复盘对话，沿着已有笔记逐步回看、连接和追问。是否写入笔记，仍由你确认。

#### 设置终于有了同一种节奏

五个设置页及其详情页统一了卡片、行距、按钮、开关、输入框和下拉选择。模型连接、资源管理、知识库状态与复盘各有清楚的位置；窗口缩小、放大或切换中英文时，内容会随可用空间调整。

在 **API Provider** 中按分组选择服务、启用模型并调整默认模型与参数；在 **Skills & MCP** 中搜索资源、查看详情或编辑配置。需要解释时，把鼠标放到标题旁的问号上即可，日常操作不必被长段说明打断。

知识库状态也更容易读懂：在 **知识库管理** 中查看本地结构评分、体检记录与维护进度。评分来自实际目录、索引文件和来源状态；它反映结构准备情况，不代表笔记内容质量，也不等于一次完整的全库诊断。

#### 整理已有笔记，先看清它们将去哪里

自定义初始化按目录展示，每个文件夹占一行。即使笔记很多，也不用在一张不断变长的分配表里来回寻找。

进入 **知识库管理 → 自定义方案**，点击目录右侧的添加入口，搜索标题或路径，批量选中笔记。你可以查看已分配内容、撤回选择，再检查整理预览。只有点击 **开始初始化** 后才真正执行整理，决定之前可以从容调整。

#### 第一次见面，有人带你走到入口

五步引导换上了与新首页一致的聚光提示和进度卡片，从左侧入口、设置、模型连接，一直带到知识库方案和 Agent 画像。每一步都对准实际界面，不需要对照说明猜按钮在哪。

用“下一步”继续，也可以返回、跳步或随时退出；完成页支持再看一遍。引导负责介绍位置，连接模型和整理笔记仍由你操作。

#### 让等待少打断一点工作

在 EchoInk 对话栏保持打开时，可以切到另一段会话继续工作，原会话仍会运行，完成后显示未读提示；需要时也能分别停止。首页、设置和对话栏补齐了英文界面，用户自己的笔记与聊天内容保留原语言。插件主文件从 2.1.0 的约 12.64 MiB 减至约 8.71 MiB，下载体积减少约 31%。

#### 下载与升级

- 从 **2.1.0** 可以直接升级，无需重新初始化知识库或重建会话、长期记忆；已有 Provider 与模型配置继续使用。
- 已安装用户可在 Obsidian 社区插件页面检查更新。手动安装请下载本页的 **main.js、manifest.json、styles.css**，放入 Vault 的 `.obsidian/plugins/codex-echoink/`，然后重新启用插件。不要覆盖自己的 `data.json`。
- 仍支持 **Obsidian Desktop 1.11.4 及以上**，暂不支持移动端。主文件仍超过 Obsidian Sync Standard 的 5 MiB 单文件上限，使用该方案时请在各设备分别更新。
- 头图展示的是首页示意内容；实际笔记、数量、足迹与状态来自你的知识库。

### English

**A place to pick up where you left off.**

An unfinished thought, a note you kept returning to this week, an idea you haven't sorted yet: EchoInk Agent 2.2.1 brings them together in a redesigned personal knowledge workspace. A complete settings refresh makes the rest of the plugin easier to navigate, while your familiar Obsidian folders, note tabs, and Agent sidebar stay in place.

#### Open your workspace and find your thread

Recent notes bring newly created and edited pages back into view. Search expands within the page, with suggestions appearing below as you type. For a passing idea, select **Quick note** to create and open a blank note in Inbox, ready to write.

Select a recent note or search result to open it in an Obsidian note tab. The workspace is a tab too: return whenever you need it, or reopen it from the left EchoInk entry if you close it.

#### See your progress as days you can return to

Weekly activity brings writing, editing, and rereading together. The calendar connects journals and activity to a date, giving you another way to recover a line of thought.

Select a day to see its records, or open **View this week** and follow an entry back to its note. Activity starts accumulating when tracking is enabled; matching actions on the same note and day are combined. Earlier activity is not invented or backfilled.

#### A home for your knowledge, a clear next step

Six cards—Wiki, Outputs, Projects, Inbox, Journal, and Review—connect knowledge, finished work, projects, ideas, daily writing, and reflection. Gentle colors distinguish the destinations, and a light hover animation reveals each action.

- **Wiki / Outputs / Projects / Inbox:** Open the native Obsidian local graph for that folder's index note and explore the notes connected to it.
- **Journal:** Choose a template to start writing. Prefer talking first? Use **Journal with your Agent** at the top of the workspace to reflect on your day with the Agent.
- **Review:** Start a fresh knowledge-review conversation in the right sidebar, revisiting notes and exploring connections one step at a time. Writing changes back to notes still requires your confirmation.

#### Settings with a consistent rhythm

All five settings tabs and their detail pages now share cards, spacing, buttons, switches, inputs, and selectors. Model connections, resources, knowledge status, and review tools each have a clear place. Layouts adapt to the available space as windows resize or the interface switches between Chinese and English.

Under **API Provider**, choose a service by group, enable models, and adjust defaults and parameters. Under **Skills & MCP**, search resources, open details, and edit configuration. Hover over a question mark beside a heading for an explanation when you need it.

Under **Knowledge**, inspect the local structure score, check history, and maintenance progress. The score uses actual directory, index-file, and source status. It describes structural readiness, not the quality of your writing or a comprehensive vault diagnosis.

#### Organize existing notes after seeing where they will go

Custom initialization gives each destination folder one row, so a large collection of notes no longer turns into a sprawling assignment table.

Open **Knowledge → Custom plan**, select the add action beside a folder, search by title or path, and choose multiple notes. Review assigned items, undo selections, and check the plan. Organization runs only after you select **Start initialization**, leaving room to adjust your choices first.

#### A clearer first meeting

The redesigned five-step guide uses focused highlights and progress cards that match the new workspace. It points to the actual left-side entry, settings, model connection, knowledge plan, and Agent profile.

Continue with Next, go back, jump between steps, or leave at any time. The completion screen lets you replay the guide. It shows you around; connecting a model and organizing notes remain your actions.

#### Keep working while another conversation finishes

While the EchoInk chat view remains open, switch to another conversation and continue working. The earlier conversation can keep running and shows an unread indicator when it finishes; runs can also be stopped individually. English now covers the workspace, settings, and chat sidebar, while your own notes and conversations keep their original language. The main plugin file has dropped from about 12.64 MiB in 2.1.0 to 8.71 MiB, a download-size reduction of roughly 31%.

#### Download and upgrade

- Upgrade directly from **2.1.0** without reinitializing Knowledge or rebuilding conversations and long-term memory. Existing Provider and model settings remain available.
- Check for updates in Obsidian's Community plugins page. For manual installation, download **main.js, manifest.json, and styles.css** from this release, place them in your vault's `.obsidian/plugins/codex-echoink/` folder, and re-enable the plugin. Keep your existing `data.json`.
- Requires **Obsidian Desktop 1.11.4 or later**; mobile is not supported. The main file still exceeds Obsidian Sync Standard's 5 MiB per-file limit, so update each device separately when using that plan.
- The cover uses illustrative homepage content. Your actual notes, counts, activity, and status come from your own vault.

[Full changes / 完整变更](https://github.com/AKin-lvyifang/codex-echoink/compare/2.1.0...2.2.1)

## 2.2.0 - 2026-09-08

![EchoInk Agent 2.2.0](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.2.0/assets/releases/echoink-agent-2.2.0-release.png)

### 中文

**每次回来，都有一个继续的地方。**

昨天写到一半的想法，这周反复翻过的笔记，还有那条来不及整理的灵感，现在可以在同一个首页里接起来。EchoInk Agent 2.2.0 带来重新设计的个人知识工作台，以及从基础设置到知识库管理的完整界面更新。熟悉的 Obsidian 文件夹、笔记标签和右侧 Agent 依然各在其位，你与知识之间的路径变得更清楚了。

#### 打开首页，就能接上思路

“最近笔记”把新建和修改过的内容带回眼前；想找更早的内容，搜索就在页面内展开，结果随输入出现在下方。临时冒出的念头也有了顺手的入口：点击 **快速记录**，直接在 Inbox 新建一篇空白笔记，打开就能写。

点击最近笔记或搜索结果，会在 Obsidian 笔记标签中打开。首页本身也是工作区里的一个标签，需要时随时切回来，关闭后也能从左侧 EchoInk 入口重新打开。

#### 积累不只是一串数字，也是可以重返的日子

本周足迹把写下、修改和重读放在一起，让你看见知识是怎样一点点长出来的。日历把日记和活动串回具体日期，方便从“那天做了什么”找回一段思考。

点击某一天查看当天记录，或用 **回看这一周** 打开足迹列表，再从列表进入笔记。足迹从启用记录后开始积累，同一天对同一篇笔记的同类操作会合并，不会凭空补出旧历史。

#### 给知识一个去处，也给下一步一个入口

Wiki、Outputs、Projects、Inbox、Journal、Review 六张卡片，分别承接知识、成果、项目、灵感、日记与回顾。柔和的色彩和轻盈的悬停动作，让入口容易辨认；鼠标移上去，下一步的动作自然浮现。

- **Wiki / Outputs / Projects / Inbox：** 打开对应目录入口笔记的 Obsidian 原生局部图谱，沿着与它相连的笔记继续探索。
- **Journal：** 选择模板开始日记；想先聊聊今天，可以用首页上方的 **对话写日记**，和 Agent 一起梳理。
- **Review：** 在右侧开启一段新的知识复盘对话，沿着已有笔记逐步回看、连接和追问。是否写入笔记，仍由你确认。

#### 设置终于有了同一种节奏

五个设置页及其详情页统一了卡片、行距、按钮、开关、输入框和下拉选择。模型连接、资源管理、知识库状态与复盘各有清楚的位置；窗口缩小、放大或切换中英文时，内容会随可用空间调整。

在 **API Provider** 中按分组选择服务、启用模型并调整默认模型与参数；在 **Skills & MCP** 中搜索资源、查看详情或编辑配置。需要解释时，把鼠标放到标题旁的问号上即可，日常操作不必被长段说明打断。

知识库状态也更容易读懂：在 **知识库管理** 中查看本地结构评分、体检记录与维护进度。评分来自实际目录、索引文件和来源状态；它反映结构准备情况，不代表笔记内容质量，也不等于一次完整的全库诊断。

#### 整理已有笔记，先看清它们将去哪里

自定义初始化按目录展示，每个文件夹占一行。即使笔记很多，也不用在一张不断变长的分配表里来回寻找。

进入 **知识库管理 → 自定义方案**，点击目录右侧的添加入口，搜索标题或路径，批量选中笔记。你可以查看已分配内容、撤回选择，再检查整理预览。只有点击 **开始初始化** 后才真正执行整理，决定之前可以从容调整。

#### 第一次见面，有人带你走到入口

五步引导换上了与新首页一致的聚光提示和进度卡片，从左侧入口、设置、模型连接，一直带到知识库方案和 Agent 画像。每一步都对准实际界面，不需要对照说明猜按钮在哪。

用“下一步”继续，也可以返回、跳步或随时退出；完成页支持再看一遍。引导负责介绍位置，连接模型和整理笔记仍由你操作。

#### 让等待少打断一点工作

在 EchoInk 对话栏保持打开时，可以切到另一段会话继续工作，原会话仍会运行，完成后显示未读提示；需要时也能分别停止。首页、设置和对话栏补齐了英文界面，用户自己的笔记与聊天内容保留原语言。插件主文件从 2.1.0 的约 12.64 MiB 减至约 8.71 MiB，下载体积减少约 31%。

#### 下载与升级

- 从 **2.1.0** 可以直接升级，无需重新初始化知识库或重建会话、长期记忆；已有 Provider 与模型配置继续使用。
- 已安装用户可在 Obsidian 社区插件页面检查更新。手动安装请下载本页的 **main.js、manifest.json、styles.css**，放入 Vault 的 `.obsidian/plugins/codex-echoink/`，然后重新启用插件。不要覆盖自己的 `data.json`。
- 仍支持 **Obsidian Desktop 1.11.4 及以上**，暂不支持移动端。主文件仍超过 Obsidian Sync Standard 的 5 MiB 单文件上限，使用该方案时请在各设备分别更新。
- 头图展示的是首页示意内容；实际笔记、数量、足迹与状态来自你的知识库。

### English

**A place to pick up where you left off.**

An unfinished thought, a note you kept returning to this week, an idea you haven't sorted yet: EchoInk Agent 2.2.0 brings them together in a redesigned personal knowledge workspace. A complete settings refresh makes the rest of the plugin easier to navigate, while your familiar Obsidian folders, note tabs, and Agent sidebar stay in place.

#### Open your workspace and find your thread

Recent notes bring newly created and edited pages back into view. Search expands within the page, with suggestions appearing below as you type. For a passing idea, select **Quick note** to create and open a blank note in Inbox, ready to write.

Select a recent note or search result to open it in an Obsidian note tab. The workspace is a tab too: return whenever you need it, or reopen it from the left EchoInk entry if you close it.

#### See your progress as days you can return to

Weekly activity brings writing, editing, and rereading together. The calendar connects journals and activity to a date, giving you another way to recover a line of thought.

Select a day to see its records, or open **View this week** and follow an entry back to its note. Activity starts accumulating when tracking is enabled; matching actions on the same note and day are combined. Earlier activity is not invented or backfilled.

#### A home for your knowledge, a clear next step

Six cards—Wiki, Outputs, Projects, Inbox, Journal, and Review—connect knowledge, finished work, projects, ideas, daily writing, and reflection. Gentle colors distinguish the destinations, and a light hover animation reveals each action.

- **Wiki / Outputs / Projects / Inbox:** Open the native Obsidian local graph for that folder's index note and explore the notes connected to it.
- **Journal:** Choose a template to start writing. Prefer talking first? Use **Journal with your Agent** at the top of the workspace to reflect on your day with the Agent.
- **Review:** Start a fresh knowledge-review conversation in the right sidebar, revisiting notes and exploring connections one step at a time. Writing changes back to notes still requires your confirmation.

#### Settings with a consistent rhythm

All five settings tabs and their detail pages now share cards, spacing, buttons, switches, inputs, and selectors. Model connections, resources, knowledge status, and review tools each have a clear place. Layouts adapt to the available space as windows resize or the interface switches between Chinese and English.

Under **API Provider**, choose a service by group, enable models, and adjust defaults and parameters. Under **Skills & MCP**, search resources, open details, and edit configuration. Hover over a question mark beside a heading for an explanation when you need it.

Under **Knowledge**, inspect the local structure score, check history, and maintenance progress. The score uses actual directory, index-file, and source status. It describes structural readiness, not the quality of your writing or a comprehensive vault diagnosis.

#### Organize existing notes after seeing where they will go

Custom initialization gives each destination folder one row, so a large collection of notes no longer turns into a sprawling assignment table.

Open **Knowledge → Custom plan**, select the add action beside a folder, search by title or path, and choose multiple notes. Review assigned items, undo selections, and check the plan. Organization runs only after you select **Start initialization**, leaving room to adjust your choices first.

#### A clearer first meeting

The redesigned five-step guide uses focused highlights and progress cards that match the new workspace. It points to the actual left-side entry, settings, model connection, knowledge plan, and Agent profile.

Continue with Next, go back, jump between steps, or leave at any time. The completion screen lets you replay the guide. It shows you around; connecting a model and organizing notes remain your actions.

#### Keep working while another conversation finishes

While the EchoInk chat view remains open, switch to another conversation and continue working. The earlier conversation can keep running and shows an unread indicator when it finishes; runs can also be stopped individually. English now covers the workspace, settings, and chat sidebar, while your own notes and conversations keep their original language. The main plugin file has dropped from about 12.64 MiB in 2.1.0 to 8.71 MiB, a download-size reduction of roughly 31%.

#### Download and upgrade

- Upgrade directly from **2.1.0** without reinitializing Knowledge or rebuilding conversations and long-term memory. Existing Provider and model settings remain available.
- Check for updates in Obsidian's Community plugins page. For manual installation, download **main.js, manifest.json, and styles.css** from this release, place them in your vault's `.obsidian/plugins/codex-echoink/` folder, and re-enable the plugin. Keep your existing `data.json`.
- Requires **Obsidian Desktop 1.11.4 or later**; mobile is not supported. The main file still exceeds Obsidian Sync Standard's 5 MiB per-file limit, so update each device separately when using that plan.
- The cover uses illustrative homepage content. Your actual notes, counts, activity, and status come from your own vault.

[Full changes / 完整变更](https://github.com/AKin-lvyifang/codex-echoink/compare/2.1.0...2.2.0)

## 2.1.0 - 2026-08-30

![EchoInk Agent 2.1.0](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.1.0/assets/releases/echoink-agent-2.1.0-release.png)

### 中文

#### 一个有名字、会成长的个人 Agent

1. 新增 8 种起始风格、15 个内置头像和自定义 SVG 头像。完成新版引导后，可以为 Agent 设置名称和头像；以后修改身份不会清空它的长期记忆或相处习惯。
2. 长期记忆现在会在对话中自主新增和更新，不必每次手动要求“记住”。Agent 也会定时做离线记忆整理，把分散的经历连起来，逐步更新它对你的理解和长期相处方式。
3. 在 **设置 → EchoInk Agent → 基础设置 → 长期记忆 / 身份与用户画像** 中，可以查看 Agent 画像和用户画像，选择新的起始风格，并调整离线整理开关与每天 1–6 次的频率。关闭离线整理不会关闭普通的记忆写入和召回；关闭长期记忆后，名称、头像和基础风格仍会保留。

#### 图片、文档和 Vault 笔记可以直接进入对话

1. 输入区现在支持粘贴或拖入图片，也可以通过 `+` 添加图片和文件。图片会根据当前模型能力发送；BMP、HEIC、HEIF 和 SVG 会在可转换时转为 PNG。
2. 支持 PDF、Word、Markdown 和 HTML 文档。每轮最多 8 个文件，单文件不超过 20 MiB，合计不超过 50 MiB；加密、损坏或超出模型上下文的文档会在发送前明确提示。扫描版 PDF 暂不支持 OCR。
3. 输入 `@` 可以按文件名、路径、别名、拼音或首字母搜索当前 Vault 的 Markdown 笔记，并把选中的笔记作为本轮背景。发送后的图片和文件会保留为可打开的缩略图或文件卡片。

#### 对话过程更清楚

1. 模型思考可以实时展开，工具进度、授权请求、任务计划、文件变化和最终回答会在同一条时间线中显示。手动上滚思考区时，界面不会强行拉回底部。
2. 需要分步骤处理复杂任务时，可从输入区 `+` 打开 **计划模式**。工具需要权限时，可以直接在对话中批准或拒绝。
3. Knowledge、Memory、笔记和文档来源会随本轮结果显示，便于分辨回答用了哪些背景。

#### Provider 与模型设置

1. 新增 **OpenAI Codex Beta** 浏览器登录。进入 **设置 → EchoInk Agent → API Provider → 新增 API Provider → 登录账户**，选择 OpenAI Codex Beta 后点击 **使用 OpenAI 登录**；浏览器没有自动返回时，也可以粘贴回调地址或授权码完成登录。
2. 通义千问 API 与通义千问 Token Plan 现在使用各自清楚的入口，并修复 Token Plan 传输和断流问题。
3. 同一种 Provider 可以保存多个实例；每个实例可启用多个模型、选择默认模型、获取模型列表或手动添加 Model ID。深度思考选项会按当前模型实际能力显示。

#### 首次使用与知识库初始化

1. 新增一次性的五步引导：打开 Agent 侧栏、进入设置、连接模型、建立知识库、选择 Agent 风格。引导可以随时关闭，也可以从设置重新开始。
2. 知识库初始化会先显示将要进行的整理预览，再由你确认执行。缺少固定目录时，可以只补齐目录，不会移动、删除或重写已有笔记；设置页也加入了图解指南。

#### 可靠性修复

1. 修复部分 Provider 在短句追问，或请求带有 Memory、Knowledge、笔记、文档背景时反复思考、重复回答，以及回答已经完成却仍显示失败的问题。新请求现在会按稳定顺序组织当前问题和相关背景，并能在没有知识引用时正常结束。
2. 失败或中断的模型输出不再写入后续对话历史；工具完成状态、正常流结束、长会话恢复、连续记忆写入和思考区滚动也更稳定。

#### 升级说明

- 可以从 2.0.3 直接升级到 2.1.0，无需重建会话、知识库或长期记忆；已保存的 Provider 和模型配置会自动升级。
- 2.1.0 不会改写已经保存的旧会话内容。如果某个旧会话已经留下重复回答或失败记录，升级后建议新建会话继续。
- 2.1.0 的 `main.js` 约为 12.64 MiB，超过 Obsidian Sync Standard 的 5 MiB 单文件上限。本地安装和社区下载不受影响，但需要在每台设备上分别更新，或使用支持更大文件的同步方式。
- 仍需 Obsidian Desktop 1.11.4 或更高版本，暂不支持移动端。

### English

#### A personal Agent with an identity that grows over time

1. Choose from eight starting styles, 15 built-in avatars, or a custom SVG avatar. The updated guide lets you name the Agent and choose its avatar; changing either later does not clear long-term memory or learned habits.
2. Long-term memory can now add and update useful records during ordinary conversations without requiring a repeated “remember this” instruction. Scheduled offline memory organization connects related experiences and gradually updates how the Agent understands and works with you.
3. Open **Settings → EchoInk Agent → General → Long-term memory / Identity and user profile** to view Agent and user profiles, choose another starting style, and set offline organization from one to six times per day. Turning off offline organization leaves normal memory writes and recall available. Turning off long-term memory keeps the Agent's name, avatar, and base style.

#### Images, documents, and vault notes in conversation

1. Paste or drag images into the composer, or use `+` to add images and files. Images are sent only when the current model supports them; BMP, HEIC, HEIF, and SVG are converted to PNG when possible.
2. Attach PDF, Word, Markdown, and HTML documents. A turn accepts up to eight files, 20 MiB per file and 50 MiB in total. Encrypted, damaged, or over-context documents are rejected with a clear message before sending. OCR for scanned PDFs is not included yet.
3. Type `@` to find Markdown notes in the current vault by file name, path, alias, Pinyin, or initials and add a selected note to the current turn. Sent images and documents remain available as openable thumbnails or file cards.

#### A clearer conversation process

1. Expand live reasoning while the model works. Tool progress, approval requests, task plans, file changes, and the final answer share one timeline. Manually scrolling up no longer forces the reasoning view back to the bottom.
2. For complex work, open **Plan mode** from the composer's `+` menu. Approve or reject requested tool access directly inside the conversation.
3. Knowledge, Memory, note, and document sources are shown with the turn so you can see which background informed the answer.

#### Providers and models

1. Added **OpenAI Codex Beta** browser sign-in. Open **Settings → EchoInk Agent → API Provider → Add API Provider → Sign in**, choose OpenAI Codex Beta, and select **Sign in with OpenAI**. If the browser cannot return automatically, paste the callback URL or authorization code to finish.
2. Qwen API and Qwen Token Plan now have separate, clearly named entries, with fixes for Token Plan transport and stream completion.
3. Save multiple instances of the same Provider, enable several models per instance, choose a default, discover available models, or add a Model ID manually. Deep-reasoning controls appear only when the selected model supports them.

#### Setup and Knowledge initialization

1. A one-time five-step guide now covers opening the Agent sidebar, entering settings, connecting a model, setting up Knowledge, and choosing an Agent style. Dismiss it at any time or restart it from settings.
2. Knowledge setup shows a preview before organizing anything. Missing standard folders can be restored without moving, deleting, or rewriting existing notes, and a visual guide is available in settings.

#### Reliability fixes

1. Fixed cases where some Providers could keep reasoning or repeat an answer after a short follow-up, especially when Memory, Knowledge, notes, or documents were included. Current questions and relevant background are now ordered consistently, and a turn can finish normally even when no Knowledge reference is found.
2. Failed or interrupted model output no longer leaks into later conversation history. Tool completion, clean stream endings, long-conversation recovery, consecutive memory writes, and reasoning-panel scrolling are also more reliable.

#### Upgrade notes

- Upgrade directly from 2.0.3 to 2.1.0 without rebuilding conversations, Knowledge, or long-term memory. Saved Provider and model settings are upgraded automatically.
- 2.1.0 does not rewrite content already stored in old conversations. If an older conversation already contains repeated answers or failed turns, create a new conversation after upgrading.
- `main.js` in 2.1.0 is about 12.64 MiB, above the 5 MiB per-file limit of Obsidian Sync Standard. Local installation and Community downloads still work, but update the plugin separately on each device or use a sync method that supports larger files.
- Obsidian Desktop 1.11.4 or later is still required. Mobile is not supported.

## 2.0.3 - 2026-08-16

![EchoInk Agent 2.0.3](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.0.3/assets/releases/echoink-agent-2.0.1-release.png)

### 中文

1. 修复 Obsidian Community 审核标记的标题与静态样式 Error：设置页标题与分组标题改用 Obsidian Setting API 的 `setHeading()`，弹窗预格式化正文的静态样式移入 `styles.css`。
2. 补强本地审核门禁：所有 `obsidianmd/*` 的 error 级问题现在一律硬性失败，不再被 baseline 放行。
3. 修复 OpenAI 和 Anthropic 兼容 Provider 无法发出请求的问题，云端对话恢复可用。
4. 已知限制：`main.js` 约为 5.71 MiB，超过 Obsidian Sync Standard 的 5 MiB 单文件上限；本地安装与社区下载不受影响，但 Standard Sync 无法同步该文件。

### English

1. Fixed the heading and static-style errors flagged by the Obsidian Community review: the settings page and section headings now use the Obsidian Setting API `setHeading()`, and the modal preformatted body styles moved into `styles.css`.
2. Strengthened the local review gate: every `obsidianmd/*` error now fails hard instead of being allowed by the baseline.
3. Fixed OpenAI- and Anthropic-compatible Providers failing before requests were sent, restoring cloud conversations.
4. Known limitation: `main.js` is about 5.71 MiB, above the 5 MiB per-file limit of Obsidian Sync Standard. Local installation and Community downloads still work, but Standard Sync cannot synchronize this file.

## 2.0.2 - 2026-08-16

![EchoInk Agent 2.0.2](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.0.2/assets/releases/echoink-agent-2.0.1-release.png)

### 中文

1. 大幅减小插件包体（`main.js`），恢复 Obsidian Sync Standard 计划的同步兼容。
2. 移除了 EchoInk 未使用的 Pi CLI、工具下载安装器和自更新相关代码。
3. 修正社区目录 Manifest 描述，去除冗余单词。

### English

1. Significantly reduced the plugin bundle (`main.js`) to restore compatibility with the Obsidian Sync Standard plan.
2. Removed the unused Pi CLI, tool download installer, and self-update code that EchoInk does not use.
3. Fixed the community directory Manifest description by removing a redundant word.

## 2.0.1 - 2026-08-15

![EchoInk Agent 2.0.1](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.0.1/assets/releases/echoink-agent-2.0.1-release.png)

### 中文

#### EchoInk Agent

1. 插件对外名称正式变更为 `EchoInk Agent`，不再使用 `Codex EchoInk` 作为产品名称。
2. 公开介绍改为个人知识 Agent：帮助整理和维护 Obsidian 知识，沉淀可查看、可修正的长期记忆，并随着使用逐渐理解用户的关注点和正在推进的事情。
3. 插件 ID 和 GitHub 仓库地址保持不变，现有用户可以直接升级，不需要迁移会话、知识或记忆。

#### 更直接的 Provider 接入

1. 普通安装不需要 Codex CLI。在 Provider 设置中填入 OpenAI 或兼容服务的 API URL、API Key 和模型即可开始使用。
2. 会话、知识维护、长期记忆、记忆修正和复盘功能保持不变。

### English

#### EchoInk Agent

1. The public plugin name is now `EchoInk Agent`; `Codex EchoInk` is no longer used as the product name.
2. The public description now presents EchoInk Agent as a personal knowledge agent that organizes and maintains Obsidian knowledge, builds visible and correctable long-term memory, and gradually learns what matters to the user.
3. The plugin ID and GitHub repository remain unchanged, so existing users can upgrade in place without migrating conversations, knowledge, or memory.

#### Direct Provider setup

1. Normal installation does not require Codex CLI. Add the API URL, API key, and model for OpenAI or a compatible service in Provider settings to get started.
2. Conversations, knowledge maintenance, long-term memory, memory correction, and review continue to work as before.

## 2.0.0 - 2026-08-15

![EchoInk 2.0](https://raw.githubusercontent.com/AKin-lvyifang/codex-echoink/2.0.0/assets/releases/echoink-2.0.0-release.png)

### 中文

#### 统一的会话与 Agent

1. 对话主链统一为 Pi-native AgentSession。打开或切换会话时，本地历史恢复与 AgentSession 激活同时进行，可以直接继续聊天。
2. 会话支持新建、重命名、归档、恢复和软删除。已归档会话从聊天弹窗移到 **设置 → EchoInk → 复盘**，原始 Pi Session JSONL 保留。
3. 对话栏、消息操作与输入工具条重新整理；发送按钮尺寸收敛，低价值的 Agent 状态胶囊和知识库健康模块已移除。

#### 可查看、可修正的长期记忆

1. 当前 Memory 按事实、观点、决定、进行中和经历五类展示，每条记录包含标题、内容和召回情境，不暴露内部文件路径或 revision。
2. 修正弹窗同时保留灰色原记忆、输入内容和浅青色修正后预览。生成预览时可以停止，且不会写入原记忆。
3. 只有点击保存才创建新版本。输入变化会立即使旧预览失效；关闭、停止、生成失败、迟到结果和版本冲突都不会覆盖当前记忆。

#### 更直接的知识维护与复盘

1. `/maintain` 不带参数时执行全局维护；通过输入区 `+` 选择一篇 Raw 笔记时只维护该笔记；尾随名称时会模糊搜索相关 Raw 笔记。
2. 已提炼且没有新变化的内容会以无写入结果结束。维护候选与目标版本绑定，生成期间目标发生变化时不会覆盖新内容。
3. 周报生成与输出设置合并在复盘页，可选择 Agent 或知识库、统计周期、Vault 内输出文件夹，以及生成后是否打开 HTML；不再维护“最近报告”列表。

#### Provider 与升级说明

1. Provider 设置现在直接保存 API Key，不再要求额外的 Credential 配置步骤。升级后如果旧配置只有 Credential 引用，需要重新输入一次 API Key。
2. 2.0 不读取或迁移已经退役的 Codex、OpenCode、Hermes 会话，以及旧 Cognitive、Reflection 或 Memory 数据，也不会主动删除这些旧文件。
3. 最低 Obsidian 版本为 1.11.4，仅支持桌面端。升级前建议按自己的 Vault 备份习惯保留快照。

### English

#### One conversation and Agent path

1. Conversations now use one Pi-native AgentSession path. Opening or switching a conversation restores local history while activating its AgentSession, so it is ready to continue.
2. Conversations can be created, renamed, archived, restored, and soft-deleted. Archived conversations moved from the chat dialog to **Settings → EchoInk → Review**, while the original Pi Session JSONL remains intact.
3. The conversation header, message actions, and composer toolbar were rebuilt. The send button is smaller, and low-value Agent status and knowledge-health widgets were removed.

#### Visible, correctable long-term memory

1. Current Memory is grouped into Facts, Views, Decisions, Active, and Episodes. Each record shows its title, content, and recall context without exposing internal paths or revisions.
2. The correction dialog keeps the original memory, correction input, and cyan corrected preview visible together. Preview generation can be stopped and never writes the original record.
3. Only Save creates a new version. Editing the input immediately invalidates an old preview; closing, stopping, failure, late results, and revision conflicts cannot overwrite current Memory.

#### Direct knowledge maintenance and review

1. `/maintain` without arguments runs globally. Selecting one Raw note with the composer's `+` targets that note, while trailing text fuzzy-searches related Raw notes.
2. Already-refined content with no changes settles without another write. Candidates are bound to target revisions, preventing a generated result from overwriting newer content.
3. Report generation and destination settings now share one Review page. Choose Agent or knowledge-base reports, the date range, any vault folder, and whether to open the generated HTML. The recent-report list has been removed.

#### Providers and upgrade notes

1. Provider setup now stores API keys directly and no longer requires a separate Credential step. Existing configurations that contain only a retired Credential reference require the API key to be entered once.
2. EchoInk 2.0 does not read or migrate retired Codex, OpenCode, or Hermes conversations, or retired Cognitive, Reflection, and Memory data. It does not proactively delete those old files.
3. Obsidian 1.11.4 or later is required, and EchoInk remains desktop-only. Keep a vault snapshot before upgrading, following your normal backup practice.

## v1.4.0 - 2026-07-23

版本号：`v1.4.0`

### 中文

#### 可靠对话与自动迁移

1. Conversation V2 成为普通对话和知识库对话的本地历史真源，插件重载、上下文切换或更换 Agent 后仍可恢复连续对话。
2. 旧会话会自动迁移并保留消息、工作区边界和后端连接信息；新建空白对话也可以正常保存和继续。
3. 对话线程、单轮执行和 Agent 原生会话使用明确身份，避免恢复时把不同运行记录误判为同一个会话。

#### 更安全的知识维护

1. `/maintain` 默认使用启动时选中的 Agent；只有失败尝试已安全隔离且没有可提交成果时，才尝试备用 Agent。
2. 维护成果先在隔离环境中验证，再通过可恢复提交写入 Vault；超时、重载或部分失败不会重复提交同一成果。
3. 大文件、无变化来源和恢复中的任务会得到准确状态，不再被误标为已提炼或普通失败。
4. 修复维护报告在界面保留执行详情后，被误判为“实时对话与持久记录不一致”的问题；执行详情仍可查看，但不会再阻断下一轮正常对话。
5. 后台定时维护不再向交互对话追加消息；只有明确可重试的失败才会再次运行，并限制为当天最多 3 次，间隔 5 分钟和 15 分钟。
6. EchoInk 启动的 Codex 进程会关闭全局 Hook 和全局 Memory 注入，避免维护 Shadow 被外部记忆系统改写；插件自带的 `.echoink/memory` 保持不变。
7. 修复 Obsidian 自动更新 `updated` 元数据恰好发生在事务安装窗口时，合法硬链接被误判为外部篡改、导致维护恢复受阻的问题；真正的额外硬链接仍会被严格拦截。

#### 记录治理与界面改进

1. 对话历史、工作流运行、业务成果和 Agent 原生会话使用独立的保留、恢复与清理规则。
2. 新增紧凑会话选择器，支持搜索、键盘导航和批量管理，并保护知识库频道与运行中会话。
3. 修复知识库报告无法稳定展开/收起的问题，报告中的 Vault 笔记现在可以直接点击打开。

升级说明：从 `v1.3.0` 直接覆盖安装 `main.js`、`manifest.json`、`styles.css` 即可。现有 Vault 笔记和 EchoInk 会话会自动升级，不需要手动迁移或重置会话。

### English

#### Durable conversations and automatic migration

1. Conversation V2 now provides the local history of record for Chat and Knowledge conversations, preserving continuity across plugin reloads, context changes, and Agent switches.
2. Existing sessions migrate automatically while preserving messages, workspace boundaries, and backend bindings. New blank chats can also be saved and continued normally.
3. Conversation threads, individual turns, and native Agent sessions now use distinct identities so recovery does not confuse separate execution records.

#### Safer Knowledge maintenance

1. `/maintain` starts with the selected Agent and tries a fallback only when the failed attempt is safely isolated and contains no committable result.
2. Maintenance output is validated in isolation before a recoverable commit reaches the Vault. Timeouts, reloads, and partial failures do not commit the same result twice.
3. Oversized sources, unchanged inputs, and recovering tasks now receive accurate states instead of being marked as processed or reduced to generic failures.
4. Fixed maintenance execution details being mistaken for a divergence between the live conversation and its durable record. Diagnostics remain visible without blocking the next turn.
5. Scheduled maintenance no longer appends background messages to the interactive conversation. Only explicitly retryable failures run again, with at most three daily attempts after 5- and 15-minute delays.
6. Codex processes launched by EchoInk disable global hooks and global memory injection so maintenance Shadows cannot be rewritten by an external memory layer. EchoInk's own `.echoink/memory` remains unchanged.
7. Fixed recovery being blocked when Obsidian updated `updated` metadata during the transactional install window and the expected hardlink was mistaken for external tampering. A genuine additional hardlink remains strictly blocked.

#### Record governance and interface improvements

1. Conversation history, workflow runs, business artifacts, and native Agent sessions now follow separate retention, recovery, and cleanup rules.
2. A compact session picker adds search, keyboard navigation, and batch management while protecting the Knowledge channel and running sessions.
3. Knowledge reports now expand and collapse reliably, and referenced Vault notes open directly from the report.

Upgrade: replace `main.js`, `manifest.json`, and `styles.css` from `v1.4.0`. Existing Vault notes and EchoInk conversations upgrade automatically; no manual migration or session reset is required.

## v1.3.0 - 2026-07-17

版本号：`v1.3.0`

### 中文

#### 多 Agent 运行时

1. 新增 Codex、OpenCode、Hermes 统一安装与连接面板，集中处理安装、修复、重新检测和运行状态。
2. 三个后端统一展示公开推理、工具调用、处理时长和最终回答；切换后端不再改变对话结构。
3. 加强 OpenCode 会话恢复、Hermes 工具终态和中断处理，避免断流后重复执行任务。

#### Memory V2 与知识规则

1. 新增 EchoInk Memory V2，在本地保存跨会话、跨后端可复用的信息，同时保留各 Agent 原生记忆。
2. 知识库任务每轮都会重新读取并校验指定的 Markdown 规则文件，异常时在 Agent 启动前停止。
3. 知识规则不再依赖或合并 `AGENTS.md`，默认继续使用 `LLM-WIKI.md`。

#### 提示词增强

1. 提示词增强拥有独立 Agent 后端与模型设置，不改动普通聊天主模型。
2. 增强模型改为下拉列表，并支持通过“新增模型”加入自定义模型 ID。
3. Codex 默认使用 `gpt-5.6-terra`、中等思考和快速响应；OpenCode 与 Hermes 只显示实际支持的选项。

#### 修复

1. 修复中断 Memory 事务可能留下不完整状态的问题。
2. 修复提示词增强切换后端后残留不兼容模型、Agent 或 Profile 的问题。
3. 修复部分后端仍显示不支持的思考强度或快速档位控件的问题。

升级说明：从 `v1.2.2` 直接覆盖安装 `main.js`、`manifest.json`、`styles.css` 即可。现有 Vault 文件和 EchoInk 会话无需迁移。

### English

#### Multi-Agent runtime

1. Added a unified setup and connection dashboard for Codex, OpenCode, and Hermes, covering installation, repair, rechecks, and runtime status.
2. All three backends now share one presentation for public reasoning, tool calls, processing time, and final answers.
3. Hardened OpenCode session recovery, Hermes tool terminal states, and interrupted runs to prevent duplicate execution after a dropped stream.

#### Memory V2 and Knowledge rules

1. Added EchoInk Memory V2 for locally curated recall across sessions and backends while preserving native Agent memory.
2. Every Knowledge run now reloads and validates its configured Markdown rules file before the Agent starts.
3. Knowledge rules no longer depend on or merge `AGENTS.md`; `LLM-WIKI.md` remains the default.

#### Prompt enhancement

1. Prompt enhancement now has its own Agent backend and model settings without changing the main chat model.
2. Enhancer models now use a selectable list with an **Add model** action for custom model IDs.
3. Codex defaults to `gpt-5.6-terra`, medium reasoning, and fast responses. OpenCode and Hermes show only supported controls.

#### Fixes

1. Fixed interrupted Memory transactions leaving incomplete state.
2. Fixed incompatible model, Agent, or Profile selections carrying across prompt-enhancer backends.
3. Fixed unsupported reasoning or fast-response controls appearing for some backends.

Upgrade: replace `main.js`, `manifest.json`, and `styles.css` from `v1.3.0`. Existing Vault files and EchoInk sessions do not require migration.

## v1.2.2 - 2026-07-16

版本号：`v1.2.2`

### 中文

#### 审核兼容修复

1. 修复 Agent 参数菜单使用直接样式赋值导致 Obsidian 自动审核失败的问题。
2. 保持菜单的定位、显隐和交互行为不变，并扩大源码防回归检查范围，覆盖全部 Agent 侧栏模块。

升级说明：从 `v1.2.1` 直接覆盖安装 `main.js`、`manifest.json`、`styles.css` 即可，不需要迁移 Vault 文件或重建会话。

### English

#### Review compatibility fix

1. Fixed the direct style assignments in Agent parameter menus that caused Obsidian's automated source review to fail.
2. Preserved menu positioning, visibility, and interaction behavior while extending regression coverage across all Agent sidebar modules.

Upgrade: replace `main.js`, `manifest.json`, and `styles.css` from `v1.2.2`. No Vault migration or session reset is required.

## v1.2.1 - 2026-07-15

版本号：`v1.2.1`

### 中文

#### 知识库命令菜单优化

1. 重新设计知识库频道输入 `/` 后的命令菜单：移除厚重卡片和粉色文字，默认使用透明列表、黑色命令名与灰色说明，仅当前项显示浅灰选中背景。
2. 支持 `↑` / `↓` 循环选择命令，并在长列表中自动滚动到当前项。
3. `Enter` 将当前命令填入输入框但不自动发送，`Esc` 关闭菜单，避免误触发知识库任务。

升级说明：从 `v1.2.0` 直接覆盖安装 `main.js`、`manifest.json`、`styles.css` 即可，不需要迁移 Vault 文件或重建会话。

### English

#### Knowledge command menu polish

1. Redesigned the `/` command menu in the Knowledge channel with a transparent list, neutral text and icons, concise descriptions, and a light-gray background only for the active item.
2. Added wraparound `ArrowUp` / `ArrowDown` navigation with automatic scrolling for long command lists.
3. `Enter` now fills the selected command without sending it, while `Escape` closes the menu to prevent accidental Knowledge runs.

Upgrade: replace `main.js`, `manifest.json`, and `styles.css` from `v1.2.1`. No Vault migration or session reset is required.

## v1.2.0 - 2026-07-15

版本号：`v1.2.0`

### 中文

#### 后端大改版：统一 Agent Harness

1. 普通对话、知识库、编辑区写作和提示词增强统一进入 EchoInk Harness，不再由各功能分别拼接 Agent 后端。
2. Codex、OpenCode、Hermes 通过统一 Adapter 接入，共用运行状态、事件、上下文、原生会话租约和停止/超时口径。
3. 切换 Agent 后，下一轮立即使用新后端，不清空当前 EchoInk 会话；能力设置中明确固定的后端仍保持优先。
4. 后端差异由 Adapter 吸收，EchoInk 负责统一对话过程和最终结果展示，后续增加新的 Agent 后端不需要重写整套侧栏。

#### UI 完全重构

1. 对话区默认突出最终回答；思考、命令、文件编辑和工具过程收进可展开的处理时间线，并保留本轮 token 和上下文占用。
2. 输入区将工作区放到左上角，Plan 模式显示“计划”标记；收藏、Skill、提示词增强、权限、模型、推理和速度改为轻量、响应式控件。
3. 顶部“活跃”状态改为 Codex / OpenCode / Hermes 切换器；MCP 和设置按钮改为透明图标样式。
4. 模型、推理和速度菜单会根据侧栏空间自动调整位置，避免浮层越界或被遮挡。

#### 新增小功能

1. 新增独立提示词增强：可单独选择 Agent 后端、Provider、API 路径和模型，内置 WorkBuddy Meta-Prompt，并支持一键“还原”原输入。
2. 改写、扩写、续写和提示词增强作为独立轻量任务调用模型，不再改动主 Agent 聊天模型；未指定时优先使用对应后端的快速模型。
3. 公众号和公开网页合并为一个“收藏”入口，插件根据链接自动选择采集路径。

#### 修复

1. 修复消息区上滑后被新内容强制吸回底部的问题。
2. 修复知识库任务状态、报告卡片和滚动抖动，并统一失败、中断、取消和超时显示。
3. 修复部分升级路径仍显示旧输入区、缺少独立提示词增强设置或继续使用旧提示词模板的问题。
4. 修复窄侧栏下工作区名称、Plan 标记和参数菜单的溢出问题。

升级说明：从 `v1.1.0` 直接覆盖安装 `main.js`、`manifest.json`、`styles.css` 即可，不需要迁移 Vault 文件或重建会话。

### English

#### Backend redesign: one Agent Harness

1. Chat, Knowledge, editor writing, and prompt enhancement now enter the EchoInk Harness instead of assembling backend-specific flows independently.
2. Codex, OpenCode, and Hermes connect through shared adapters and use the same run states, events, context rules, native-session leases, stop behavior, and timeout semantics.
3. Switching the main Agent applies to the next turn without clearing the current EchoInk session. Explicit per-capability backend overrides still take priority.
4. Backend differences are absorbed by adapters while EchoInk owns the conversation projection, making future Agent backends easier to add without rebuilding the sidebar.

#### Complete UI rebuild

1. Final answers stay prominent while reasoning, commands, file edits, and tool activity live in an expandable processing timeline with per-turn tokens and context usage.
2. The composer moves workspace selection to the upper-left and shows a Plan marker when needed. Bookmark, Skill, prompt enhancement, permissions, model, reasoning, and speed controls now use lightweight responsive controls.
3. The old active-state pill is now a Codex / OpenCode / Hermes switcher. MCP and Settings use transparent icon buttons.
4. Model, reasoning, and speed menus reposition themselves within narrow sidebars so popovers stay visible.

#### Smaller additions

1. Prompt enhancement is now an independent capability with its own Agent backend, provider, API path, and model. It uses the built-in WorkBuddy Meta-Prompt and includes a concise Restore action.
2. Rewrite, expand, continue, and prompt enhancement run as lightweight utility tasks without changing the main chat model. Automatic routing favors the fast model for each backend.
3. WeChat articles and public web pages now share one Bookmark entry that routes each URL automatically.

#### Fixes

1. Fixed message lists snapping back to the bottom after the user scrolls upward.
2. Stabilized Knowledge task states, report cards, and scrolling, with consistent failed, interrupted, canceled, and timed-out states.
3. Fixed upgrade paths that could still show the old composer, omit the independent prompt-enhancer settings, or keep an outdated prompt template.
4. Fixed workspace-name, Plan-marker, and parameter-menu overflow in narrow sidebars.

Upgrade: replace `main.js`, `manifest.json`, and `styles.css` from `v1.2.0`. No Vault migration or session reset is required.

## v1.1.0 - 2026-07-10

版本号：`v1.1.0`

Agent 工具和知识提炼更新：

1. 新增工具代理基础层：vault 资源、MCP 工具、Skills 和工具包有更清楚的开关和作用范围。
2. Agent 过程时间线更清楚：搜索、文件处理、工具调用和完成状态更容易看懂。
3. 知识库提炼流程更严格：先读懂 Raw，再拆出知识，写入 Wiki / Projects，最后确认来源证据后才标记 Raw。
4. 新增 Hermes 后端的第一阶段入口；Hermes 的模型和 provider 仍由 Hermes 自己配置。
5. 将大型 Agent 侧栏拆成更小的界面模块，后续维护和审核更稳。

使用说明：

1. 安装 `v1.1.0` 后，在 Obsidian 中打开 EchoInk，选择你正在使用的 Agent 后端。
2. 在知识库频道使用 `/check`、`/maintain` 或 `/reingest` 检查和提炼 Raw 笔记。
3. 到设置里检查聊天、知识库、写作三个场景的资源开关。

## v1.0.3 - 2026-07-02

版本号：`v1.0.3`

审核样式修复版：

1. 将 Codex 侧栏里的直接样式赋值改为 Obsidian 推荐的 `setCssStyles` / `setCssProps`。
2. 保持知识库健康分 tooltip、年度热力图、虚拟消息列表和上下文用量环的显示逻辑不变。
3. 增加源码扫描测试，避免后续再次引入不符合官方审核规则的直接样式赋值。

使用说明：

1. 安装 `v1.0.3` 后正常使用 EchoInk 首页和 Codex 侧栏即可。
2. 这是审核兼容修复版，没有新增大功能，也没有更换头图。

## v1.0.2 - 2026-07-02

版本号：`v1.0.2`

审核兼容修复版：

1. 调整 Obsidian 视图注册方式，避免在插件实例上缓存 view，降低视图生命周期误用风险。
2. 卸载插件时不再强制关闭 EchoInk 相关面板，避免重载插件后打乱用户工作区布局。
3. 移除对较新 Obsidian API 的依赖，继续兼容声明的 `minAppVersion`。

使用说明：

1. 安装 `v1.0.2` 后正常打开 EchoInk 首页、Codex 侧栏或复盘预览即可。
2. 如果之前看到社区审核失败提示，请等待 Obsidian 后台重新检查最新 Release。

## v1.0.1 - 2026-07-01

版本号：`v1.0.1`

小功能修复版：

1. 首页日历支持切换上个月、下个月，并可一键回到本月，避免日历按钮只是静态展示。
2. 知识库维护会预检 Wiki 里的数字后缀冲突副本，例如 `标题 2.md`、`标题 3.md`，并转移到 `outputs/maintenance/conflict-duplicates-*`，避免同一知识页继续分叉。
3. 知识库维护提示词明确禁止用数字后缀绕开同名 Wiki；同标题页面已存在时，必须更新正式页或在报告里说明冲突。
4. Dashboard、Raw discovery 和 `/ask` 增加文件读取预算，大 PDF、图片和超大 Markdown 不再被完整读入，降低 Obsidian 卡顿和内存暴涨风险。
5. 超出读取预算的 Raw 会被列为未纳入本轮来源，不写 tracker、不标记 processed，避免把未处理资料误判为已消化。

使用说明：

1. 安装 `v1.0.1` 后，如果 Wiki 里已有数字后缀冲突副本，运行 `/maintain` 会先做预检转移。
2. 转移记录会写入本轮维护报告，备份目录位于 `outputs/maintenance/conflict-duplicates-*`。
3. 大文件 Raw 如未纳入本轮，可按报告提示拆分或下次单独处理。

## v1.0.0 - 2026-06-29

版本号：`v1.0.0`

知识库首页工作台更新：

1. 新增 EchoInk 首页：可在设置里开启默认打开，标签页可关闭，并可通过 Obsidian 命令重新打开。
2. Ribbon 图标会同时打开 EchoInk 对话侧栏和首页，减少在知识库管理和对话之间来回切换。
3. 首页展示知识库状态：Wiki 状态、Raw 待提炼、年度体检热力图、日历、健康分数和关键统计。
4. 新增知识卡片流：默认优先显示最近 Wiki 更新；如果没有 Wiki 更新，会自动切到猜你想看。
5. 卡片流支持按标签、更新时间、相关度和一级文件夹筛选，窗口变小时会自动减少列数和展示密度。
6. 卡片更多菜单支持复制 Obsidian 内链、相对路径和 Markdown 链接。

使用说明：

1. 打开 Obsidian 后，首页可作为知识库工作台查看整体状态。
2. 在首页上方切换筛选和排序，快速定位最近更新、待提炼或指定文件夹里的笔记。
3. 点击卡片更多菜单，复制内链、相对路径或 Markdown 链接。

## v0.8.0 - 2026-06-04

版本号：`v0.8.0`

知识库安全与历史治理更新：

1. Raw 原始资料保护升级：知识库维护、体检和校准会更严格保护 Raw 正文、路径、权限和来源证据，避免任务失败时留下半提交状态。
2. 知识库历史改为插件本地历史优先：旧记录可继续通过 `/history` 按天查看和恢复到页面，不依赖 Codex Desktop 已归档会话。
3. 知识库命令和自动维护产生的后台 Codex 会话会在任务结束后归档，减少对 Codex Desktop 侧边栏 recent / active 会话池的污染。
4. `/check`、`/maintain`、`/calibrate raw` 的取消、超时、重试、报告恢复和状态保存更稳定，失败原因更容易在面板和历史里看懂。
5. 知识库 dashboard 的 Raw 统计改为素材源口径，不再把 `.assets/` 图片附件算成 Raw 笔记。

使用说明：

1. 用 `/check` 做只读体检，确认 Raw/Wiki/Inbox 和健康状态。
2. 用 `/maintain` 处理待提炼 Raw；如果本轮还有剩余 Raw，会留到下一次维护。
3. 用 `/history` 查看本地历史；删除 Codex 已归档会话不会删除插件历史。

## v0.7.2 - 2026-05-27

版本号：`v0.7.2`

任务队列和输入菜单稳定性补丁：

1. 点击输入区里非 Skill 菜单、非知识库命令菜单的位置时，会收起输入菜单。
2. 点击 Skill 菜单或知识库命令菜单本身时，不会误关闭菜单。
3. 补充输入菜单收起逻辑的单元测试，降低后续队列入口交互回归风险。

## v0.7.1 - 2026-05-26

版本号：`v0.7.1`

任务队列稳定性补丁：

1. 队列成功、失败和手动停止后的结算更明确：成功才继续下一条，失败或停止会暂停并保留剩余任务。
2. 普通任务、知识库任务或队列启动中时，不会并发启动下一条排队任务。
3. 队列拖拽事件不会冒泡到输入区附件拖放逻辑，降低误触发风险。

## v0.7.0 - 2026-05-26

版本号：`v0.7.0`

新增侧栏任务队列：

1. 普通会话和知识库频道的输入型任务都可以排队，每个会话独立排队。
2. 当前任务运行中，如果输入框有内容，主按钮会变成 `入队发送`，新任务会等当前任务结束后再执行。
3. 当前任务运行中，如果输入框为空，主按钮仍然是停止当前任务。
4. 队列项会锁定入队时的文本、附件、Skill、模型、权限、模式和工作区，后续切换设置不会改掉已排队任务。
5. 任务成功后自动执行下一条；失败或手动停止后队列暂停，保留未执行任务，用户可以手动继续。

优化知识库频道串行：

1. `/ask`、`/maintain`、`/journal` 等输入型知识库任务会按队列逐条执行，避免并发污染知识库上下文。
2. `/clear`、`/history` 这类本地界面命令不会排队；运行中会提示任务结束后再操作。
3. 队列只保存在本次插件运行内，Obsidian 或插件重启后自动清空。

使用说明：

1. 当前任务还在运行时，继续在输入框写下一条任务，点击 `入队发送`。
2. 在输入框上方查看队列，可以删除未执行任务，也可以拖动调整顺序。
3. 如果停止了当前任务，点击 `继续队列` 恢复后续任务。

## v0.6.0 - 2026-05-21

版本号：`v0.6.0`

新增首次启动向导：

1. 设置页顶部会先检测 Codex CLI、Codex 登录态、OpenCode CLI、OpenCode server、OpenCode 模型和 Agent。
2. 缺少必要环境时，隐藏普通状态摘要，改为显示缺失项、安装命令、复制命令和官方文档入口。
3. 用户安装或登录后，可以点击 `重新检测`，插件会重新探测 CLI、刷新 Codex 登录态，并在需要时连接或启动 OpenCode。
4. 全部通过后显示 `Start`；点击后只写入 setup 状态并打开 EchoInk 侧栏，不自动发送消息，不自动跑知识库任务。
5. V1 不做静默安装，避免插件擅自改用户机器环境。

优化知识库历史：

1. 知识库频道只保留最近有记录的一天，旧日期消息按天归档到插件 `history/` 目录。
2. `/history` 改为按天查看知识库历史，可筛选用户、回复、过程和失败记录。
3. 设置页新增历史存储统计、重建索引、导出历史和压缩旧过程记录。

优化知识库维护：

1. `/maintain` 收敛为 `Ingest + Structure Normalize + Lint`，维护后会整理 wiki、outputs、inbox、projects 结构并输出报告。
2. 知识库维护不再直接给 Agent 整个 `raw/` 写权限；raw 整文件完整性由插件做确定性校验。
3. raw 路径归一只写入报告风险，维护任务不自动移动或重命名 raw 文件、来源目录和附件目录。
4. 维护报告、dashboard、历史入口和过程渲染补齐了更多可见状态，排查失败更直接。

修复：

1. Codex CLI 和 OpenCode CLI 自动探测补充 Windows 常见安装路径。
2. 知识库历史入口位置和按天恢复逻辑修复，避免当天新输入覆盖最近历史日。
3. 知识库回复里的本地路径渲染更稳定，能直接打开对应 Vault 文件。

使用说明：

1. 新用户安装后，先打开插件设置，按顶部向导补齐环境。
2. 已安装用户可以直接点 `重新检测` 刷新状态；环境通过后点 `Start` 进入侧栏。
3. 知识库维护继续使用 `/maintain`，只读问答继续显式使用 `/ask`。

## v0.5.2 - 2026-05-19

版本号：`v0.5.2`

新增复盘周报：

1. 设置页新增 `复盘`，可分别启用知识库周报和 Agent 对话周报。
2. 默认每周日 21:00 自动生成，错过后下次打开 Obsidian 补跑。
3. 周报写入 `outputs/obsidian-weekly-review/`，同时生成 Markdown 和同名 HTML。
4. HTML 固定复用 `Codex 使用效率周复盘` 看板模板，只替换数据。
5. EchoInk 内置 HTML 预览，不依赖 Obsidian 官方 Web viewer 打开本地 HTML。

优化知识库日记：

1. `/journal` 按当前 `journal/` 体系写入 daily 月份目录，例如 `journal/daily/YYYY-MM/YYYY-MM-DD-周X.md`。
2. 新 vault 首次写日记时自动创建 `journal/daily`、weekly、monthly、quarterly、yearly 目录。
3. 写日记默认走 Codex 工作日记提示词，参考最近日记格式，只增量更新目标日记。
4. 当天记录窗口固定为目标日 `00:00` 到次日 `06:00` 前；Codex CLI 后端读取 Codex sessions，OpenCode API 后端读取 OpenCode 聊天记录。

优化知识库频道过程展示：

1. Codex CLI 知识库任务会复用普通 Agent 对话栏的过程卡片，展示思考、命令、文件改动、工具调用和最终结果。
2. 知识库任务的最终结果会移动到本轮过程之后，方便先看执行链路，再看产物路径和结论。

优化知识库问答引用：

1. `/ask` 的本地检索范围从 `wiki/` 扩展到 `wiki/`、`journal/` 和 `outputs/`。
2. 问答上下文会带上来源集合、标题、引用片段、证据强度和命中原因。
3. 回答规则明确区分 Wiki 稳定依据与 Journal / Outputs 背景依据，降低把过程记录误当结论的概率。

优化设置页：

1. 设置页新增中文 / English 显示语言切换，只影响设置页文案，不改 Prompt 和用户内容。
2. 连接状态、Provider、OpenCode、知识库和复盘设置文案统一收敛，便于排查配置问题。

修复 Codex 连接诊断：

1. 默认模型改为 `自动`，旧的 `gpt-5.5` 默认设置会迁移为自动。
2. Windows WebSocket、代理拒绝、CLI 缺失、超时和 app-server 退出会显示具体原因、当前上下文、建议处理和原始错误。
3. README 增加 Windows `responses_websocket` / `os error 10061` 排障说明。

同版本补充修复：

1. 知识库频道里的普通输入默认改回普通 Agent 对话；只有显式 `/ask`、`/query`、`/问`、`/查询` 才进入知识库只读问答。
2. 知识库频道里的普通 Agent 对话运行中，主按钮会停止当前对话，不再误触发知识库任务取消。
3. 知识库频道输入框文案改为区分普通对话、`/ask` 查询和 `/check` / `/maintain` 管理命令。
4. 知识库任务失败时保留更完整的 app-server、JSON-RPC、OpenCode 和 turn 错误信息，便于定位断流、超时和后端失败。
5. 知识库回复里的本地笔记路径和报告路径会渲染成可点击链接，方便直接打开对应 Vault 文件。
6. 知识库规则里的 raw 权限边界改为只约束知识库管理任务；普通 Agent 对话中，如果用户明确要求整理 raw 文件，可以按当前权限移动、删除、合并或重命名。
7. 知识库规则里的 Query 边界同步改为只在 `/ask` 或明确要求查询本地依据时生效，避免普通对话被规则文件误导成知识库问答。

## v0.5.1 - 2026-05-17

版本号：`v0.5.1`

社区审核修复版：修正自动检查指出的 manifest 描述问题。

更新内容：

1. `manifest.json` 描述移除冗余的 `Obsidian` 字样，满足社区自动检查要求。
2. `manifest.json` 移除新社区 schema 不再接受的 `main` 字段；Release 仍保留 `main.js` 资产。
3. 保持 `main.js`、`manifest.json`、`styles.css` 和 zip 资产完整发布。

使用说明：

1. 在最新 Release 下载 `codex-echoink-0.5.1.zip`，或等待 Obsidian 社区审核通过后从社区插件安装。
2. 手动安装路径仍为 `<vault>/.obsidian/plugins/codex-echoink/`。

## v0.5.0 - 2026-05-17

版本号：`v0.5.0`

社区上架准备版：插件正式更名为 `Codex EchoInk`，社区插件 id 改为 `codex-echoink`。

更新内容：

1. 插件名称从 `Codex for Obsidian` 改为 `Codex EchoInk`。
2. 插件 id 从 `obsidian-codex` 改为 `codex-echoink`，避开 Obsidian 官方命名限制。
3. README、README_CN、安装路径、Release 链接和打包产物统一切换到 `codex-echoink`。
4. 兼容旧手动安装版放在 `.obsidian/plugins/obsidian-codex/raw` 下的大型原文缓存。
5. 新增隐私与权限说明，明确 Codex CLI、OpenCode、模型服务、自定义 API key 和知识库写入边界。
6. Release 资产准备为社区下载格式：`main.js`、`manifest.json`、`styles.css` 和 `codex-echoink-0.5.0.zip`。

使用说明：

1. 在最新 Release 下载 `codex-echoink-0.5.0.zip`，或等待 Obsidian 社区审核通过后从社区插件安装。
2. 手动安装路径为 `<vault>/.obsidian/plugins/codex-echoink/`。
3. 如果从旧手动安装版迁移，保留旧 `.obsidian/plugins/obsidian-codex/` 目录可让大型原文缓存继续兜底读取。

## v0.4.1 - 2026-05-17

版本号：`v0.4.1`

新功能：知识库频道增强，让提问、体检可视化和能力开关更好用。

更新内容：

1. 新增 `/ask` 只读问答：先检索 `wiki/` 里的相关笔记，再回答问题，并区分 Vault 依据和补充信息。
2. 当时支持自然问题自动进入问答流程；`0.5.2` 已改为只有显式 `/ask` 才进入知识库问答。
3. LLM Wiki 初始化向导改为默认生成 `LLM-WIKI.md`；`AGENTS.md` 只保留 Codex/OpenCode 运行层背景。
4. `/init` 只生成预览，`/init confirm` 才创建目录和规则文件；初始化不删除、不覆盖、不移动已有笔记。
5. 知识库频道顶部状态面板升级为健康仪表盘：默认展示规则文件、Raw/Wiki/Inbox 数量和健康状态；展开后展示健康分、目录表、Raw/Inbox 表和年度体检热力图。
6. 体检热力图升级为 GitHub 风格年度视图，展示月份、星期、成功和失败状态。
7. 健康分改为读取真实 `outputs/.ingest-tracker.md` 和最新维护报告；外部 Agent 已完成的体检/消化也会被识别。
8. 设置页新增知识库指南“检查并修复”，可在规则文件缺失时创建默认 `LLM-WIKI.md`，或补齐用户指定 Markdown 的最小运行规则。
9. 知识库健康和体检新鲜度拆成两条进度；体检新鲜度会随未体检天数下降，但不拉低知识库健康分。
10. Codex CLI 模式下，知识库频道底部可以直接选择模型和思考强度，知识库任务不再固定使用同一个强度。
11. 普通会话新增工作区选择器；未选择文件夹前不能发送，附加笔记只作为上下文，不再默认把当前 Vault 当工作区。
12. 当前 vault 的能力管理页新增搜索栏，`插件`、`MCP`、`Skills` 三个标签都可以搜索名称、id/路径、元信息和描述。
13. 修复 Skills 等长文本把列表撑太宽的问题：写不下时用省略号，右侧勾选框保持可见可点。
14. 设置页新增 `codex-memory-lite` 可选推荐；插件不打包记忆 Skills，也不会自动修改用户的 `AGENTS.md`。

使用说明：

1. 打开 Codex 侧栏里的 `知识库` 频道。
2. 新 vault 先输入 `/init` 预览初始化方案，确认无误后输入 `/init confirm`。
3. 已有结构的 vault 先用 `/check` 体检，再按需要用 `/ask` 提问、`/maintain` 维护，或用 `/outputs` 整理长期价值内容。
4. 使用 Codex CLI 模式时，在知识库输入框右下角选择模型和思考强度。
5. 展开知识库健康仪表盘，查看年度体检热力图和风险原因。
6. 进入插件设置的当前 vault 能力管理，在 `插件`、`MCP` 或 `Skills` 标签下搜索后再勾选。

## v0.4.0 - 2026-05-15

版本号：`v0.4.0`

新功能：知识库自动化运维，用来在 Obsidian 里维护当前 vault。

更新内容：

1. 新增绑定当前 vault 的常驻知识库频道。
2. 新增命令模板：`/check`、`/maintain`、`/outputs`、`/journal`、`/inbox`。
3. 新增公众号、网页和文件收藏入口，把资料先收进 Raw Sources。
4. 新增知识库操作指南文件设置，默认读取 `LLM-WIKI.md`，也可以改成自定义 Markdown 文件。
5. 新增 OpenCode 模型选择和 OpenCode Agent 选择。
6. 新增编辑区选中文字翻译成英文。
7. 优化知识库设置页对齐、运行状态说明和规则文件选择。
8. 保留安全边界：不自动改写、删除或归档已有 Raw 正文。

使用说明：

1. 打开 Codex 侧栏里的 `知识库` 频道。
2. 在设置页选择知识库后端：`Codex CLI` 或 `OpenCode API`。
3. 如果使用 OpenCode 模式，先在本机安装 OpenCode，再刷新并选择模型和 Agent。
4. 在知识库频道输入 `/check 断链检查`、`/maintain 处理新增 raw`、`/outputs 整理本周输出`。
5. 用快捷入口收藏公众号、网页或文件资料。

## v0.3.0 - 2026-05-10

版本号：`v0.3.0`

新功能：写作上下文 Harness，用于编辑区改写、扩写和续写。

更新内容：

1. 新增 `快速`、`质量`、`严格` 三档写作质量模式。
2. 新增侧栏可见的写作上下文面板，展示当前文件、模型、理解状态和结构化文章理解。
3. 新增结构化文章理解：主题、受众、写作目的、文章结构、关键事实、风格特征、禁止编造、局部写作建议。
4. 新增文章理解软复用：小幅连续改写、扩写、续写会复用已有理解，不再每次重新理解全文。
5. 新增严格模式审校：候选生成后再检查事实、风格、衔接、重复和 Markdown。
6. 保留灰色候选闭环：`Enter` 确认，`Esc` 取消。
7. 文章理解不会进入普通聊天记录。

使用说明：

1. 在插件设置里开启写作操作。
2. 选择默认写作质量：`快速`、`质量` 或 `严格`。
3. 在编辑区选中文字，运行 `改写`、`扩写` 或 `续写`。
4. 点击侧栏顶部 `写作` 状态，查看或刷新文章理解。
5. 按 `Enter` 接受灰色候选，或按 `Esc` 取消。

## v0.2.0 - 2026-05-08

版本号：`v0.2.0`

Bug 修复：修复 Codex 账号重新登录后，插件因为找不到 Codex Desktop 内置 CLI 而报 `spawn codex ENOENT` 的问题；设置页新增“刷新登录状态”按钮。

实验功能：编辑区选中文字后可执行改写、扩写、续写，并在原地显示候选。该功能仍处于实验阶段，默认关闭，不成熟，不建议日常稳定使用。

测试方法：

1. 在插件设置里开启写作操作。
2. 在编辑区选中文字，右键选择 `改写`、`扩写` 或 `续写`。
3. 按 `Enter` 接受灰色候选，或按 `Esc` 取消。
4. 先在非关键笔记里测试。

## v0.1.2 - 2026-04-30

版本号：`v0.1.2`

新功能：公开发布内容保护，GitHub 仓库只保留安装和使用必要内容。

使用说明：

1. 下载最新 Release 安装包。
2. 安装 `codex-echoink` 插件文件夹。
3. 直接使用插件，不需要阅读内部项目文档。

## v0.1.1 - 2026-04-29

版本号：`v0.1.1`

新功能：在 Codex 输入框里直接粘贴微信截图或系统截图。

使用说明：

1. 截图。
2. 点击 Codex 输入框。
3. 按 `Command+V`，然后发送。

## v0.1.0 - 2026-04-27

- 首个公开版本。
- 支持在 Obsidian 侧栏中使用 Codex 管理当前 vault。
