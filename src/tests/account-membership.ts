import { runWorkbenchNoticeTests } from "./workbench-notices";
import { mountWorkbenchGifts } from "../ui/workbench-gifts";
import type { WorkbenchNotices } from "../membership/workbench-notices";
import type { MobileShellSheet } from "../ui/mobile/shell-types";
import { installObsidianDom } from "./obsidian-dom";
import * as assert from "node:assert/strict";
import { App, Modal, Platform, openTestModals } from "obsidian";
import { mountAccountMembership, appendAccountComingSoon } from "../settings/account-membership";
import { createUnavailableAccountAdapter, type AccountMembershipViewModel } from "../settings/account-membership-model";
import { normalizeSettingsData, DEFAULT_SETTINGS } from "../settings/settings";
import { prepareDocument, fixture, mountDefinitions } from "./settings-search-dom";
import { betaBundle, pricingProducts, runAccountMembershipPricingTests } from "./account-membership-pricing";
import { runAccountMembershipSubscriptionTests } from "./account-membership-subscription";
import { displayedTooltipsForTests } from "./obsidian-shim";
import { renderDesktopCloudSync } from "../settings/cloud-sync-settings";
import { mountWorkbenchCloudSync, workbenchCloudSyncState } from "../home/cloud-sync-status";
import { syncLastSeen, syncUsagePresentation, syncDeviceIcon } from "../settings/cloud-sync-presentation";
import type CodexForObsidianPlugin from "../main";
import { cloudSyncStatusText } from "../ui/mobile/cloud-sync-settings";
import type { CloudSyncView } from "../sync/cloud/controller";

async function checkInStreakGiftCopyTests(win: Window & typeof globalThis) {
  const gift = { id: "streak", kind: "gift" as const, title: "连续签到奖励", desc: "每连续签到 10 天，额外送一份。", points: 50, grantsOnClaim: true };
  for (const [language, title, description] of [
    ["en", "Check-in streak gift", "An extra gift for every 10-day check-in streak."],
    ["zh-CN", gift.title, gift.desc],
  ]) {
    let opened: MobileShellSheet | undefined;
    const trigger = win.document.createElement("button"); win.document.body.append(trigger);
    const notices = {
      pendingGifts: () => [gift], accountRevision: () => 1, subscribe: () => () => {},
      giftSequenceCurrent: () => true, giftSequenceActive: () => false,
      beginGiftSequence: () => 1, endGiftSequence: () => {}, refreshNotices: async () => {},
      claimGift: async () => ({ granted: true, points: 50, balance: "50", expiresAt: Date.UTC(2027, 0, 1) }),
    } as unknown as WorkbenchNotices;
    const mounted = mountWorkbenchGifts(trigger, notices, {
      language: () => language, visible: () => true,
      mobileSheet: { openSheet: sheet => { opened = sheet; }, closeSheet: () => true },
    });
    trigger.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.ok(opened, `gift sheet opens in ${language}`);
    assert.equal(opened.title, title);
    assert.equal(opened.content.querySelector(".echoink-gift-description")?.textContent, description);
    mounted.dispose(); trigger.remove();
  }
}

async function cloudSyncPresentationTests(win: Window & typeof globalThis) {
  const gib = 1_073_741_824;
  assert.equal(syncUsagePresentation(.8999 * gib, gib).warning, false, "rounding to 90% must not prematurely warn");
  assert.equal(syncUsagePresentation(.9 * gib, gib).warning, true);
  assert.equal(syncUsagePresentation(6 * gib, 5 * gib).percent, 100);
  assert.equal(syncUsagePresentation(0, 0).label, "—");
  assert.equal(syncUsagePresentation(.2 * 1_048_576, 5 * gib).label, "0.2 MB / 5 GB");
  assert.equal(syncUsagePresentation(gib, 5 * gib).label, "1.00 GB / 5 GB");
  assert.deepEqual(["desktop", "phone", "tablet"].map(syncDeviceIcon), ["laptop", "smartphone", "tablet"]);
  assert.equal(syncLastSeen(0, false), "Not synced yet");
  assert.equal(syncLastSeen(120_000, false, 300_000), "Last synced 3 min ago");
  const listeners = new Set<() => void>(), accountListeners = new Set<() => void>();
  let view: CloudSyncView = { enabled: true, signedIn: true, passwordSet: true, deviceReady: true, keyReady: true, needsPassword: false, enableRateLimited: false,
    status: { phase: "idle", lastError: null, retryAt: null, usedBytes: 1.8 * gib, quotaBytes: 5 * gib, pending: 0, lastSyncAt: Date.now(), cursor: 1, live: true, conflicts: 0, nearQuota: false, activePath: null, activeDirection: null },
    devices: [{ deviceId: "local", name: "My laptop", kind: "desktop", lastSeenAt: Date.now() }, { deviceId: "other", name: "Phone", kind: "phone", lastSeenAt: Date.now() - 180_000 }] };
  let linkedDevices = view.devices.map(d => ({ id: d.deviceId, name: d.name, description: d.deviceId === "other" ? "iPhone" : "macOS", current: d.deviceId === "local" }));
  let failNextSave = false;
  const recovered: string[] = [];
  let removals = 0, settingsOpened = 0, releaseRemoval: (() => void) | undefined;
  const settings = { cloudSync: { enabled: true, excludedFolders: [], includeAttachments: false, deviceName: "" } };
  const controller = { deviceId: "local", view: () => view, subscribe: (fn: () => void) => { listeners.add(fn); return () => listeners.delete(fn); }, refreshDevices: async () => {}, folderChoices: async () => ["notes", "Inbox"], foldersRevision: 0, folderChildren: async (parent: string) => parent ? parent === "notes" ? ["notes/private"] : [] : ["notes", "Inbox"], allFolders: async () => ["Inbox", "notes", "notes/private"],
    revokeDevice: async () => { removals++; await new Promise<void>(resolve => { releaseRemoval = resolve; }); view = { ...view, devices: view.devices.slice(0, 1) }; linkedDevices = linkedDevices.slice(0, 1); listeners.forEach(fn => fn()); },
    enable: async (password: string) => { recovered.push(password); view = { ...view, needsPassword: false, keyReady: true, status: { ...view.status!, phase: "idle", lastError: null } }; listeners.forEach(fn => fn()); },
    disable: async () => { throw new Error("recovery must not turn sync off"); }, scopeChanged() {} };
  const plugin = { settings, cloudSync: controller, accountService: { read: () => ({ membership: { devices: linkedDevices, deviceLimit: 3 }, entitlements: { sync: { quotaBytes: 5 * gib, deviceLimit: 3, status: "active" } } }), subscribe: (fn: () => void) => { accountListeners.add(fn); return () => accountListeners.delete(fn); } }, saveSettings: async (force?: boolean) => { assert.equal(force, true, "cloud controls await durable settings writes"); if (failNextSave) { failNextSave = false; throw new Error("injected save failure"); } }, openEchoInkAccountSettings: async () => { settingsOpened++; } } as unknown as CodexForObsidianPlugin;
  const host = win.document.createElement("div"); win.document.body.append(host);
  let closeScope = () => {}; const scopePage = win.document.createElement("div"); win.document.body.append(scopePage);
  const dispose = renderDesktopCloudSync(plugin, host, false, (title, render) => { assert.equal(title, "Sync scope"); closeScope = render(scopePage); });
  const section = host.querySelector(".echoink-cloud-sync-settings")!;
  assert.ok(section.querySelector(".echoink-settings-section-header .echoink-cloud-sync-status"));
  assert.equal(section.querySelectorAll(".setting-item:not([hidden])").length, 3);
  const recovery = section.querySelector<HTMLElement>(".echoink-cloud-password-row")!;
  assert.equal(recovery.hidden, true);
  assert.deepEqual(recovered, []);
  const scopeRow = section.querySelector<HTMLButtonElement>("button.echoink-cloud-sync-scope-row")!;
  assert.equal(scopeRow.querySelector(".echoink-settings-navigation-value")!.textContent, "Whole vault");
  assert.equal(section.querySelector(".echoink-cloud-folder-choice"), null, "the overview shows one summary row, not the folder list");
  scopeRow.click();
  const tick = () => new Promise(resolve => setTimeout(resolve, 0));
  await tick(); await tick();
  assert.equal(scopePage.querySelectorAll(".echoink-cloud-folder-choice").length, 2);
  assert.equal(section.querySelector("textarea"), null);
  const firstFolder = scopePage.querySelector<HTMLButtonElement>('[role="checkbox"]')!;
  assert.equal(firstFolder.getAttribute("aria-checked"), "true");
  firstFolder.click(); await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(settings.cloudSync.excludedFolders, ["notes"]);
  failNextSave = true; firstFolder.click(); await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(settings.cloudSync.excludedFolders, ["notes"]);
  assert.equal(firstFolder.getAttribute("aria-checked"), "false", "failed save restores the checkbox");
  assert.equal(scopePage.querySelector(".echoink-cloud-scope-summary")!.textContent, "Whole vault, except 1 folder");
  // 展开到子文件夹：父级已排除时子级显示为不同步；勾回子级只恢复这一支。
  const notesRow = scopePage.querySelector<HTMLElement>('.echoink-cloud-folder-choice[data-path="notes"]')!;
  assert.equal(notesRow.querySelector(".echoink-cloud-scope-state")!.textContent, "Not synced");
  notesRow.querySelector<HTMLButtonElement>(".echoink-cloud-scope-twist")!.click(); await tick(); await tick();
  const child = scopePage.querySelector<HTMLElement>('.echoink-cloud-folder-choice[data-path="notes/private"]')!;
  assert.equal(child.querySelector('[role="checkbox"]')!.getAttribute("aria-checked"), "false");
  const query = scopePage.querySelector<HTMLInputElement>(".echoink-cloud-scope-query")!;
  query.value = "priv"; query.dispatchEvent(new win.Event("input", { bubbles: true })); await tick(); await tick();
  assert.deepEqual([...scopePage.querySelectorAll<HTMLElement>(".echoink-cloud-folder-choice")].map(row => row.dataset.path), ["notes/private"], "search finds nested folders by name");
  assert.equal(scopePage.querySelector(".echoink-cloud-scope-path")!.textContent, "notes");
  query.value = ""; query.dispatchEvent(new win.Event("input", { bubbles: true })); await tick();
  scopePage.querySelector<HTMLButtonElement>(".echoink-cloud-scope-reset")!.click(); await tick(); await tick();
  assert.deepEqual(settings.cloudSync.excludedFolders, []);
  assert.equal(scopePage.querySelector<HTMLButtonElement>(".echoink-cloud-scope-reset")!.hidden, true);
  scopePage.querySelector<HTMLButtonElement>('.echoink-cloud-folder-choice[data-path="notes"] [role="checkbox"]')!.click(); await tick(); await tick();
  assert.deepEqual(settings.cloudSync.excludedFolders, ["notes"]);
  const keptCheck = scopePage.querySelector<HTMLButtonElement>('.echoink-cloud-folder-choice[data-path="notes"] [role="checkbox"]')!;
  assert.equal(section.querySelectorAll('.echoink-settings-group .echoink-cloud-sync-status').length, 0);
  assert.match(section.textContent!, /Usage.*1.80 GB \/ 5 GB/s);
  assert.equal(host.querySelectorAll(".echoink-cloud-sync-device").length, 2);
  assert.match(host.querySelector(".echoink-cloud-sync-device-name")!.textContent!, /this device/);
  assert.equal(host.querySelector(".echoink-cloud-sync-device-count")!.textContent, "2 / 3");
  assert.equal(host.querySelectorAll(".echoink-cloud-sync-remove").length, 1);
  assert.match(host.textContent!, /Last synced 3 min ago/);
  const home = win.document.createElement("div"); win.document.body.append(home);
  let attentionChanges = 0;
  const stopHome = mountWorkbenchCloudSync(home, plugin, false, () => { attentionChanges++; });
  const cloudButton = home.querySelector<HTMLButtonElement>("button.wb-cloud-sync")!;
  const cloudDot = cloudButton.querySelector<HTMLElement>(".wb-cloud-sync-dot")!;
  assert.ok(cloudButton.getAttribute("aria-label")!.includes("1.80 GB / 5 GB"), "the title-bar button names the full status");
  assert.equal(cloudDot.hidden, true, "a healthy sync shows no dot");
  assert.equal(workbenchCloudSyncState(plugin, false)!.attention, null);
  assert.ok(cloudSyncStatusText(view, false).includes("1.80 GB / 5 GB"));
  const synced = view, now = Date.now();
  view = { ...view, status: { ...view.status!, phase: "rate-limited", lastError: "RATE_LIMITED", retryAt: now + 230_000 } };
  listeners.forEach(fn => fn());
  assert.equal(cloudSyncStatusText(view, true, now), "同步请求过多，约 4 分钟后自动继续");
  assert.equal(cloudSyncStatusText(view, true, now + 171_000), "同步请求过多，稍后自动继续");
  assert.equal(cloudSyncStatusText(view, true, now + 170_000), "同步请求过多，约 1 分钟后自动继续");
  assert.equal(section.querySelector(".echoink-cloud-sync-status")!.textContent, "Too many sync requests. Sync will resume in about 4 minutes.");
  assert.equal(cloudButton.getAttribute("aria-label"), "Cloud sync: Too many sync requests. Sync will resume in about 4 minutes.");
  assert.equal(cloudDot.hidden, false, "a sync limit marks the button");
  assert.equal(workbenchCloudSyncState(plugin, false)!.attention, "Too many sync requests. Sync will resume in about 4 minutes.", "and joins the reminders");
  assert.equal(attentionChanges, 1);
  view = { ...view, enabled: false, status: null, enableRateLimited: true };
  assert.equal(cloudSyncStatusText(view), "同步请求过多，请稍后重新开启");
  view = synced;
  const clock = Date.now;
  try { Date.now = () => clock() + 60_000; listeners.forEach(fn => fn()); assert.match(host.textContent!, /Last synced 4 min ago/); } finally { Date.now = clock; }
  assert.equal(cloudDot.hidden, true); assert.equal(attentionChanges, 2);
  cloudButton.click(); await Promise.resolve(); assert.equal(settingsOpened, 1, "the button opens account settings");
  view = { ...view, status: { ...view.status!, usedBytes: 4.5 * gib, nearQuota: true, phase: "syncing", pending: 3 } }; listeners.forEach(fn => fn());
  assert.ok(section.querySelector(".echoink-cloud-sync-meter.is-warning"));
  assert.equal(scopePage.querySelector('.echoink-cloud-folder-choice[data-path="notes"] [role="checkbox"]'), keptCheck, "status refresh preserves choice identity");
    closeScope();
  assert.equal(scopeRow.querySelector(".echoink-settings-navigation-value")!.textContent, "Whole vault, except 1 folder", "returning refreshes the summary");
  assert.equal(cloudDot.hidden, false, "90% of the quota marks the button");
  assert.equal(workbenchCloudSyncState(plugin, false)!.attention, "Cloud storage 90% used");
  assert.match(cloudButton.getAttribute("aria-label")!, /3 uploads pending/);
  host.querySelector<HTMLButtonElement>(".echoink-cloud-sync-remove")!.click();
  assert.equal(removals, 1); assert.equal(host.querySelector<HTMLButtonElement>(".echoink-cloud-sync-remove")!.disabled, true);
  releaseRemoval!(); await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(host.querySelectorAll(".echoink-cloud-sync-device").length, 1);
  assert.equal(host.querySelector(".echoink-cloud-sync-device-count")!.textContent, "1 / 3");
  view = { ...view, enabled: false, status: null, devices: [] }; listeners.forEach(fn => fn());
  assert.equal(host.querySelector(".echoink-cloud-sync-device-count")!.textContent, "1 / 3", "bound devices remain visible when synchronization is off");
  assert.match(section.textContent!, /— \/ 5 GB/);
  assert.equal(cloudDot.hidden, true, "sync turned off is not a problem to flag");
  view = { ...synced, needsPassword: true, keyReady: false, status: { ...synced.status!, phase: "error", lastError: "KEY_EPOCH_MISMATCH" } }; listeners.forEach(fn => fn());
  assert.equal(section.querySelector(".echoink-cloud-sync-status")!.textContent, "Your account password has changed. Enter the new password to turn cloud sync on again.");
  assert.equal(cloudSyncStatusText(view, true), "账号密码已修改。请输入新密码重新开启云同步。");
  assert.equal(recovery.hidden, false);
  const password = recovery.querySelector<HTMLInputElement>('input[type="password"]')!;
  password.value = "  synthetic-password  ";
  password.dispatchEvent(new win.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  await tick();
  assert.deepEqual(recovered, ["  synthetic-password  "]);
  assert.equal(password.value, "");
  assert.equal(recovery.hidden, true);
  stopHome(); dispose(); host.remove(); home.remove();
  assert.equal(listeners.size, 0); assert.equal(accountListeners.size, 0);
}

export async function runAccountMembershipTests(win: Window & typeof globalThis) {
  installObsidianDom(win);
  runAccountMembershipPricingTests();
  await runWorkbenchNoticeTests();
  const scheduler = prepareDocument(win);
  await checkInStreakGiftCopyTests(win);
  await cloudSyncPresentationTests(win);
  const adapter = createUnavailableAccountAdapter();
  const vm = adapter.read();
  const frame = win.document.createElement("iframe"); win.document.body.append(frame);
  const sidebar = frame.contentWindow!;
  installObsidianDom(sidebar);
  const legacyRoot = win.document.createElement("div"); legacyRoot.className = "echoink-mobile";
  win.document.body.append(legacyRoot);
  const legacy = mountAccountMembership(legacyRoot, { app: new App(), viewModel: vm, language: "zh-CN", openProviders() {} });
  const openModal = Modal.prototype.open;
  Modal.prototype.open = function () { sidebar.document.adoptNode(this.containerEl); openModal.call(this); };
  try {
    const opener = legacyRoot.querySelector<HTMLButtonElement>(".account-login-action")!;
    opener.focus(); opener.click();
    const modal = openTestModals.at(-1)!;
    assert.ok(sidebar.document.body.contains(modal.containerEl), "legacy account keeps the host-selected parent");
    assert.ok(modal.contentEl.contains(sidebar.document.activeElement), "focus enters the account form");
    win.document.dispatchEvent(new win.KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
    assert.equal(modal.containerEl.isConnected, true, "Escape in the source document leaves the modal open");
    const escape = () => new sidebar.KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    assert.equal(sidebar.document.dispatchEvent(escape()), false, "Escape closes the modal from its own document");
    assert.equal(modal.containerEl.isConnected, false);
    assert.equal(win.document.activeElement, opener);
    assert.equal(sidebar.document.dispatchEvent(escape()), true, "close removes the sidebar's Escape listener");
    console.log("OK legacy mobile account modal keeps host document, cleans up Escape and restores focus");
  } finally {
    legacy.dispose();
    Modal.prototype.open = openModal;
    legacyRoot.remove(); frame.remove();
  }
  assert.equal(vm.identity, null);
  assert.equal(vm.serviceAvailable, false);
  assert.equal(vm.statistics.totalTokens, null);
  assert.equal(vm.membership.devices, null);
  assert.equal(vm.provider, "unknown");
  assert.deepEqual(adapter.actions, {});
  assert.equal(normalizeSettingsData({ settingsTab: "account" }).settings.settingsTab, "account");
  assert.equal(normalizeSettingsData({ settingsTab: "not-a-tab" }).settings.settingsTab, DEFAULT_SETTINGS.settingsTab);
  const snapshot = JSON.stringify(vm);
  const parent = win.document.createElement("div"); win.document.body.appendChild(parent);
  let calls = 0;
  let currentVm = vm;
  const mount = () => mountAccountMembership(parent, { app: new App(), viewModel: currentVm, language: "zh-CN", actions: { signIn: async () => { calls++; }, saveProfile: async () => { calls++; }, openPasswordSettings: async () => { calls++; } }, openProviders: () => { calls++; } });
  const findButton = (root: HTMLElement, text: string) => [...root.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent === text)!;
  const accessibleName = (node: Element) => node.getAttribute("aria-label") ?? node.getAttribute("aria-labelledby")?.split(/\s+/u).map(id => win.document.getElementById(id)?.textContent ?? "").join(" ") ?? node.textContent;
  let page = mount(); await scheduler.flush();
  assert.equal(parent.querySelectorAll(".heat-cell").length, 365);
  assert.equal(parent.querySelectorAll('.heat-cell[tabindex="0"]').length, 1);
  assert.equal(parent.querySelectorAll(".metrics strong")[0].textContent, "—");
  assert.equal(parent.querySelector(".metric-label")?.textContent, "累计估算 Token");
  assert.equal(parent.querySelector(".metrics small")?.textContent, "暂无统计", "missing values retain their empty state");
  parent.querySelector<HTMLButtonElement>('[aria-label="查看统计口径"]')!.click();
  const statisticsDialog = openTestModals.at(-1)!;
  assert.match(statisticsDialog.contentEl.textContent ?? "", /o200k/);
  assert.match(statisticsDialog.contentEl.textContent ?? "", /每次追加调用分别累加/);
  assert.match(statisticsDialog.contentEl.textContent ?? "", /不代表模型服务的计费账单/);
  assert.match(statisticsDialog.contentEl.textContent ?? "", /此前历史不补算/);
  assert.match(statisticsDialog.contentEl.textContent ?? "", /多次模型调用仍只算一轮/);
  statisticsDialog.close();
  assert.equal(parent.querySelectorAll(".plan").length, 0);
  assert.equal(parent.querySelector(".price-amount"), null, "missing catalogue never shows fallback amounts");
  assert.equal(findButton(parent, "新建预算").disabled, true);
  assert.equal(findButton(parent, "生成讲解").disabled, true);
  assert.equal(parent.querySelectorAll(".plugin-feature-card").length, 3);
  assert.match(parent.textContent ?? "", /官方 PRO Skill/u);
  assert.ok(parent.querySelector(".coming-soon.span-full"));
  assert.ok(!parent.querySelector("iframe"));
  assert.equal(findButton(parent, "编辑资料"), undefined, "anonymous cannot edit a fake profile");
  assert.equal(parent.querySelector(".profile-section .avatar"), null);
  assert.deepEqual([...parent.querySelectorAll(".membership-footer button")].map(button => button.textContent), ["我的订单"], "anonymous can only open website orders and has no personal device actions");
  assert.equal(parent.querySelector(".activation-form"), null, "redemption only appears after sign-in");
  findButton(parent, "登录 / 注册").click();
  let modal = openTestModals.at(-1)!; assert.ok(modal);
  const form = modal.contentEl.querySelector("form")!;
  const email = form.querySelector<HTMLInputElement>('input[type="email"]')!; email.value = "synthetic@example.invalid";
  assert.ok(form.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled);
  form.dispatchEvent(new win.Event("submit", { bubbles: true, cancelable: true })); await Promise.resolve(); assert.equal(calls, 0);
  findButton(modal.contentEl, "密码登录").click();
  const secret = modal.contentEl.querySelector<HTMLInputElement>('input[type="password"]')!; secret.value = "synthetic-only-secret";
  findButton(modal.contentEl, "忘记密码").click();
  assert.equal(secret.value, "", "password field is cleared on modal replacement");
  modal = openTestModals.at(-1)!;
  assert.equal(modal.contentEl.querySelectorAll('input[type="password"]').length, 2);
  assert.ok(modal.contentEl.querySelector<HTMLInputElement>('input[inputmode="numeric"]'));
  win.document.dispatchEvent(new win.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  assert.equal(openTestModals.length, 0);
  const capturedLogin = findButton(parent, "登录 / 注册");
  capturedLogin.click(); assert.equal(openTestModals.length, 1);
  page.dispose(); page.dispose(); capturedLogin.click();
  assert.equal(openTestModals.length, 0, "page teardown closes modals and removes detached event handlers");
  assert.equal(parent.children.length, 0);
  page = mount(); await scheduler.flush();
  assert.equal(parent.querySelectorAll(".echoink-account").length, 1, "remount owns a single component"); page.dispose();
  currentVm = { ...vm, identity: { name: "林同学", email: "synthetic@example.invalid", joinedAt: null, avatar: "initial", passwordSet: false } };
  const originalCreate = win.URL.createObjectURL, originalRevoke = win.URL.revokeObjectURL;
  const created: string[] = [], revoked: string[] = [];
  win.URL.createObjectURL = () => { const url = `blob:synthetic-${created.length}`; created.push(url); return url; };
  win.URL.revokeObjectURL = url => { revoked.push(url); };
  const choose = (file: File) => {
    const picker = openTestModals.at(-1)!.contentEl.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(picker, "files", { configurable: true, value: [file] }); picker.dispatchEvent(new win.Event("change", { bubbles: true }));
  };
  const image = new win.File([new Uint8Array([137,80,78,71])], "avatar.png", { type: "image/png" });
  page = mount();
  findButton(parent, "设备管理").click(); assert.ok(openTestModals.at(-1)!.contentEl.textContent?.includes("设备信息暂不可用")); openTestModals.at(-1)!.close();
  assert.equal(parent.querySelector(".profile-section .muted"), null, "missing joined date is omitted");
  findButton(parent, "编辑资料").click(); modal = openTestModals.at(-1)!;
  const name = modal.contentEl.querySelector<HTMLInputElement>('input[type="text"]')!; name.value = "未保存的昵称"; name.dispatchEvent(new win.Event("input", { bubbles: true }));
  assert.equal(modal.contentEl.querySelector(".avatar-draft-preview")?.textContent, "未");
  choose(new win.File(["bad"], "avatar.gif", { type: "image/gif" })); assert.equal(created.length, 0);
  choose(new win.File([new Uint8Array(5 * 1024 * 1024 + 1)], "large.png", { type: "image/png" })); assert.equal(created.length, 0);
  choose(image); assert.equal(modal.contentEl.querySelector("img")?.getAttribute("src"), created[0]);
  assert.equal(modal.contentEl.querySelector(".form-error")?.textContent, "");
  assert.doesNotMatch(modal.contentEl.textContent!, /设置密码|修改密码/);
  choose(new win.File(["jpeg"], "next.jpg", { type: "image/jpeg" })); assert.deepEqual(revoked, [created[0]], "replacement releases previous draft");
  findButton(modal.contentEl, "恢复默认").click(); assert.deepEqual(revoked, created); assert.equal(modal.contentEl.querySelector("img"), null);
  choose(image); modal.close(); assert.deepEqual(revoked, created, "cancel releases image");
  findButton(parent, "编辑资料").click(); modal = openTestModals.at(-1)!;
  assert.equal(modal.contentEl.querySelector<HTMLInputElement>('input[type="text"]')!.value, "林同学");
  choose(image); modal.contentEl.querySelector("img")!.dispatchEvent(new win.Event("error"));
  assert.equal(modal.contentEl.querySelector("img"), null, "unreadable image restores default"); assert.deepEqual(revoked, created);
  choose(image); page.dispose(); assert.deepEqual(revoked, created, "unmount releases profile image");
  assert.equal(JSON.stringify(vm), snapshot, "form drafts never mutate display model");
  page = mountAccountMembership(parent, { app: new App(), viewModel: { ...currentVm, membership: { ...currentVm.membership, devices: [] } }, language: "zh-CN", openProviders() {} });
  findButton(parent, "设备管理 · 0 / —").click(); assert.ok(openTestModals.at(-1)!.contentEl.textContent?.includes("暂无已激活设备")); page.dispose();
  let saved: { name: string; avatar?: File | null } | undefined;
  page = mountAccountMembership(parent, { app: new App(), viewModel: { ...currentVm, serviceAvailable: true }, language: "zh-CN", actions: { saveProfile: async input => { saved = input; } }, openProviders() {} });
  findButton(parent, "编辑资料").click(); modal = openTestModals.at(-1)!; choose(image);
  findButton(modal.contentEl, "保存资料").click(); await Promise.resolve(); await Promise.resolve();
  assert.equal(saved?.avatar, image, "adapter receives original File, not blob URL"); assert.deepEqual(revoked, created);
  page.dispose();
  const customVm: AccountMembershipViewModel = { ...currentVm, serviceAvailable: true, identity: { ...currentVm.identity!, avatar: { url: "blob:external-owned-image" } } };
  page = mountAccountMembership(parent, { app: new App(), viewModel: customVm, language: "zh-CN", actions: { saveProfile: async input => { saved = input; } }, openProviders() {} });
  findButton(parent, "编辑资料").click(); modal = openTestModals.at(-1)!;
  findButton(modal.contentEl, "保存资料").click(); await Promise.resolve(); await Promise.resolve(); assert.equal(saved?.avatar, undefined, "untouched identity image stays unchanged");
  findButton(parent, "编辑资料").click(); modal = openTestModals.at(-1)!;
  findButton(modal.contentEl, "恢复默认").click(); findButton(modal.contentEl, "保存资料").click(); await Promise.resolve(); await Promise.resolve();
  assert.equal(saved?.avatar, null, "reset explicitly requests the nickname initial"); page.dispose();
  assert.ok(!revoked.includes("blob:external-owned-image"), "draft never revokes adapter-owned URLs");
  win.URL.createObjectURL = originalCreate; win.URL.revokeObjectURL = originalRevoke;
  const partial: AccountMembershipViewModel = { ...vm, statistics: { ...vm.statistics, totalTokens: 0, totalTurns: 0, currentStreak: 0, bestStreak: 0, coverage: "2026-10-06 起记录 · Token 估算", days: [{ date: "2026-10-06", tokens: 0, turns: null, input: null, output: 0 }], rankings: { all: { models: [{ name: "Actual all-range row", count: 8 }], skills: [] } } } };
  page = mountAccountMembership(parent, { app: new App(), viewModel: partial, language: "en", openProviders() {} });
  assert.equal(parent.querySelector(".metrics strong")?.textContent, "0", "reported zero differs from missing data");
  assert.equal(parent.querySelector(".metric-label")?.textContent, "Total estimated tokens");
  assert.equal(parent.querySelectorAll(".metrics small").length, 0, "known metrics show labels, values and units without explanatory footnotes");
  assert.ok(!parent.querySelector(".metrics")?.textContent?.includes(partial.statistics.coverage!), "coverage is not repeated beneath metric cards");
  const last = parent.querySelector<HTMLButtonElement>('.heat-cell[data-date="2026-10-06"]')!;
  assert.ok(accessibleName(last)?.includes("0 Token"));
  findButton(parent, "Turns").click(); assert.ok(accessibleName(parent.querySelector('.heat-cell[data-date="2026-10-06"]')!)?.includes("No statistics"));
  findButton(parent, "All").click(); assert.ok(parent.querySelector(".rank-title")?.textContent?.includes("Actual all-range row"));
  const previousDesktop = Platform.isDesktopApp; Platform.isDesktopApp = true;
  try {
    const focusedCell = parent.querySelector<HTMLButtonElement>('.heat-cell[data-date="2026-10-06"]')!;
    focusedCell.focus(); assert.ok(String(displayedTooltipsForTests.get(focusedCell)).includes("No statistics"));
    findButton(parent, "Token").click(); assert.equal(focusedCell.isConnected, false, "metric switch releases the previous day's controls");
    const tokenCell = parent.querySelector<HTMLButtonElement>('.heat-cell[data-date="2026-10-06"]')!;
    tokenCell.focus(); assert.ok(String(displayedTooltipsForTests.get(tokenCell)).includes("0 Token"));
    assert.equal(win.document.querySelector(".echoink-account-tooltip"), null, "heatmap delegates floating readings to the host");
  } finally { Platform.isDesktopApp = previousDesktop; }
  const tokenCell = parent.querySelector<HTMLButtonElement>('.heat-cell[data-date="2026-10-06"]')!;
  tokenCell.click();
  const usageDialog = openTestModals.at(-1)!;
  assert.match(usageDialog.titleEl.textContent ?? "", /2026-10-06/);
  assert.match(usageDialog.contentEl.textContent ?? "", /Completed turns —.*Estimated input — Token.*Estimated output 0 Token.*Estimated total 0 Token/su,
    "click retains the full daily usage detail");
  usageDialog.close();
  const cells = [...parent.querySelectorAll<HTMLButtonElement>(".heat-cell")];
  cells.at(-1)!.dispatchEvent(new win.KeyboardEvent("keydown", { key: "Home", bubbles: true, cancelable: true })); assert.equal(win.document.activeElement, cells[0]);
  page.dispose();
  page = mountAccountMembership(parent, { app: new App(), viewModel: { ...partial, provider: "configured", membership: { ...vm.membership, state: "active" } }, language: "en", openProviders() {} });
  assert.equal(findButton(parent, "New budget").disabled, false, "valid membership sample enables PRO display actions");
  page.dispose();
  const resolvedOptions = Intl.DateTimeFormat.prototype.resolvedOptions;
  try {
    for (const [timeZone, language, prices, savings] of [
      ["Asia/Shanghai", "en", ["¥29.9", "¥9", "¥19", "¥49"], ["-30%", "-55%"]],
      ["America/New_York", "zh-CN", ["¥29.9", "¥9", "¥19", "¥49"], ["-30%", "-55%"]]
    ] as const) {
      Intl.DateTimeFormat.prototype.resolvedOptions = function () { return { ...resolvedOptions.call(this), timeZone }; };
      page = mountAccountMembership(parent, { app: new App(), viewModel: { ...vm, products: pricingProducts }, language, openProviders() {} });
      assert.deepEqual([...parent.querySelectorAll(".price-amount")].map(node => node.textContent), prices, "server CNY pricing is independent of time zone and UI language");
      assert.deepEqual([...parent.querySelectorAll(".plan-saving-percent")].map(node => node.textContent), savings);
      assert.equal(parent.querySelectorAll(".plan")[1].querySelector(".plan-saving"), null, "monthly pass has no discount");
      assert.equal(parent.querySelector(".is-early .plan-saving"), null, "lifetime does not compare with annual subscriptions");
      assert.doesNotMatch(parent.textContent ?? "", /2\.x|限量|US\$|比年卡少付/);
      page.dispose();
    }
    Intl.DateTimeFormat.prototype.resolvedOptions = function () { throw new Error("Time zone unavailable"); };
    page = mount();
    assert.equal(parent.querySelector(".price-amount"), null, "no catalogue means no prices even when time zone is unavailable");
    page.dispose();
  } finally { Intl.DateTimeFormat.prototype.resolvedOptions = resolvedOptions; }
  for (const count of [2, 3]) { const card = appendAccountComingSoon(parent, count, true); assert.equal(card.classList.contains("span-full"), count % 2 === 0); card.remove(); }
  assert.equal(win.document.querySelectorAll(".echoink-account-tooltip").length, 0, "tooltip removed on teardown");
  parent.remove();
  const f = fixture(win, "zh-CN"); f.plugin.settings.settingsTab = "account";
  let native = mountDefinitions(f.tab); await scheduler.flush();
  assert.ok(f.tab.containerEl.querySelector(".echoink-account"));
  findButton(f.tab.containerEl, "登录 / 注册").click(); assert.equal(openTestModals.length, 1);
  f.tab.containerEl.querySelector<HTMLButtonElement>('button[data-settings-tab="providers"]')!.click(); await scheduler.flush();
  assert.equal(openTestModals.length, 0, "category change disposes the account modal");
  f.tab.containerEl.querySelector<HTMLButtonElement>('button[data-settings-tab="account"]')!.click(); await scheduler.flush();
  assert.equal(f.saved.at(-1)!.settingsTab, "account");
  assert.ok(!JSON.stringify(f.saved).includes("synthetic-only-secret"));
  findButton(f.tab.containerEl, "登录 / 注册").click(); f.tab.hide(); assert.equal(openTestModals.length, 0, "settings hide disposes the account component"); native.cleanup();
  native = mountDefinitions(f.tab); await scheduler.flush(); assert.ok(f.tab.containerEl.querySelector(".echoink-account"));
  native.cleanup(); f.registrations.forEach(cleanup => cleanup()); f.tab.containerEl.remove();
  const desktop = fixture(win, "zh-CN");
  const listeners = new Set<() => void>();
  let offers = [betaBundle], requests = 0, finish!: () => void;
  const catalogAdapter = {
    ...createUnavailableAccountAdapter(), checkCapability: () => false,
    read: () => ({ ...vm, offers, salesOpen: true, serviceAvailable: true, products: pricingProducts }),
    subscribe(fn: () => void) { listeners.add(fn); return () => listeners.delete(fn); },
    async refresh() {
      requests++;
      await new Promise<void>(resolve => { finish = resolve; });
      offers = [{ ...betaBundle, id: `replacement-${requests}` }];
      listeners.forEach(listener => listener());
    }
  };
  Object.assign(desktop.plugin, { accountService: catalogAdapter });
  Platform.isDesktopApp = true;
  try {
    const settings = mountDefinitions(desktop.tab);
    await scheduler.flush();
    const switchTo = async (tab: string) => {
      desktop.tab.containerEl.querySelector<HTMLButtonElement>(`button[data-settings-tab="${tab}"]`)!.click();
      await scheduler.flush();
    };
    const offerId = () => desktop.tab.containerEl.querySelector<HTMLElement>("[data-offer-id]")?.dataset.offerId;
    await switchTo("account");
    assert.equal(requests, 1);
    assert.equal(offerId(), betaBundle.id);
    finish(); await scheduler.flush();
    assert.equal(offerId(), "replacement-1");
    await switchTo("general"); await switchTo("account");
    assert.equal(requests, 2);
    assert.equal(offerId(), "replacement-1");
    finish(); await scheduler.flush();
    assert.equal(offerId(), "replacement-2");
    settings.cleanup();
  } finally {
    desktop.tab.hide(); desktop.registrations.forEach(cleanup => cleanup()); desktop.tab.containerEl.remove();
    Platform.isDesktopApp = previousDesktop;
  }
  await runAccountMembershipSubscriptionTests(win);
  console.log("PASS account membership: unavailable adapter, partial data, all-range filtering, transient forms, keyboard, parity, native navigation/persistence and teardown");
}
