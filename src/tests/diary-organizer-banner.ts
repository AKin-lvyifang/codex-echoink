import assert from "node:assert/strict";
import { TestDocument } from "./lifestyle-finance-ui";
import { confirmAllDiaryReviews, diaryOrganizerInvitation, diaryReviewItems, diaryReviewTitle, renderDiaryReviewList } from "../home/diary-organizer-banner";
import type CodexForObsidianPlugin from "../main";
import type { DiaryActionOptions, DiaryFinanceCandidate, DiaryItem } from "../diary-organizer/types";
import { parseDiaryExtraction } from "../diary-organizer/validation";
import { DIARY_HOME_RECENT_MS } from "../home/diary-organizer-summary";
import { diaryReviewFinanceAmount, diaryReviewFinanceTitle, diaryReviewReason } from "../home/diary-review-presentation";

export async function runDiaryOrganizerBannerTests(): Promise<void> {
  const previous = globalThis.document;
  const document = new TestDocument(); globalThis.document = document as unknown as Document;
  try {
    const now = Date.now();
    const item: DiaryItem = { id: "recent", documentId: "journal", candidate: { type: "todo", quote: "真实待办", text: "真实待办", confidence: "high", occurred: true, ownership: "self" },
      status: "written", reasons: [], revision: 1, createdAt: now, updatedAt: now, writtenAt: now, sourceFingerprint: "test" };
    let items = [item];
    let confirmed: { id: string; options: DiaryActionOptions } | undefined, ignored = "", opened = "";
    let confirmResult: "blocked" | "written" = "blocked";
    const confirmedIds: string[] = [];
    let enabled = 0, saved = 0;
    const plugin = { settings: { diaryOrganizerEnabled: true, diaryOrganizerPromptDismissed: true, settingsLanguage: "zh-CN", lifestyle: { finance: { categories: [] } } },
      app: { workspace: { openLinkText: async (path: string) => { opened = path; } } },
      async saveSettings() { saved++; }, notifyHomeSurfacesChanged() {},
      diaryOrganizer: { hasJournals: true, async setEnabled() { enabled++; }, engine: { getState: () => ({ items, documents: [{ id: "journal", path: "journal/2026-10-29.md" }] }),
        confirm: async (id: string, options: DiaryActionOptions) => { confirmed = { id, options: structuredClone(options) }; confirmedIds.push(id);
          return confirmResult === "written" ? { status: "written", item: items.find(entry => entry.id === id) } : { status: "blocked", reason: "fixture keeps the draft" }; },
        ignore: async (id: string) => { ignored = id; return { status: "blocked", reason: "fixture keeps the item" }; }
      } } } as unknown as CodexForObsidianPlugin;
    const host = document.createElement("div"); document.body.appendChild(host);
    const render = () => renderDiaryReviewList(host as unknown as HTMLElement, plugin);
    render();
    assert.equal(host.children.length, 0, "written results are no longer listed on the overview");
    assert.deepEqual(diaryReviewItems(plugin), [], "only items waiting for a check count");
    assert.equal(diaryOrganizerInvitation(plugin), null, "an enabled organizer offers nothing");
    plugin.settings.diaryOrganizerEnabled = false; plugin.settings.diaryOrganizerPromptDismissed = false;
    const invitation = diaryOrganizerInvitation(plugin)!;
    assert.equal(invitation.text, "从日记自动整理待办与账目");
    assert.match(invitation.note, /模型服务/u, "the offer says where journal content goes");
    await invitation.enable(); assert.equal(enabled, 1);
    await invitation.dismiss(); assert.equal(plugin.settings.diaryOrganizerPromptDismissed, true); assert.equal(saved, 1);
    assert.equal(diaryOrganizerInvitation(plugin), null, "a dismissed offer stays away");
    items = [{ ...item, status: "review", writtenAt: now - DIARY_HOME_RECENT_MS - 1000 }];
    assert.deepEqual(diaryReviewItems(plugin), [], "a disabled organizer has nothing to confirm");
    plugin.settings.diaryOrganizerEnabled = true;
    assert.deepEqual(diaryReviewItems(plugin).map(entry => entry.id), ["recent"], "old reviews remain until checked");
    assert.equal(diaryReviewTitle(items[0]), "真实待办");
    render();
    assert.ok(host.querySelector(".wb-rows.diary-organizer-list")); assert.equal(host.querySelectorAll(".diary-organizer-review").length, 1);
    items = [{ ...items[0], id: "a", updatedAt: now - 1 }, { ...items[0], id: "b", updatedAt: now }];
    confirmResult = "written";
    assert.deepEqual(await confirmAllDiaryReviews(plugin), { confirmed: 2 }); assert.deepEqual(confirmedIds, ["b", "a"], "newest first, as listed");
    confirmResult = "blocked"; confirmedIds.length = 0;
    assert.deepEqual(await confirmAllDiaryReviews(plugin), { confirmed: 0, stoppedAt: "b", reason: "fixture keeps the draft" }, "the first unresolved item stops the batch");
    assert.deepEqual(confirmedIds, ["b"]);

    const reasons = ["上下文提到他人付款或请客，请核对这笔是否由你支付", "上下文含购买计划，请核对这笔是否已经发生", "金额与原文不一致", "转账、退款或分摊需核对", "分类未对应到已启用分类", "交易对象不明确"];
    const expected = ["可能是别人付的，确认一下", "可能还没发生，确认一下", "金额、币种或垫付关系还不清楚", "转账、退款或分摊，确认一下", "分类还没对上，选一下", "交易对象还不清楚，改一下"];
    for (let index = 0; index < reasons.length; index++) {
      const remaining = reasons.slice(index).reverse();
      assert.equal(diaryReviewReason(remaining, true), expected[index], "priority is independent of stored order");
      assert.deepEqual(remaining, reasons.slice(index).reverse(), "presentation does not rewrite reasons");
    }
    assert.equal(diaryReviewReason(["未知模型原因一；未知模型原因二"], true), "这条还需要你确认");
    assert.equal(diaryReviewReason([reasons[0]], false), "Someone else may have paid. Please check.");
    const finance: DiaryFinanceCandidate = { type: "finance", merchant: "", description: "停车费", quote: "朋友请客，我付了停车费 20 元。", kind: "expense", amountCents: 2000, currency: "CNY", date: "2026-10-29", category: "交通", ownership: "self", occurred: true, confidence: "high" };
    assert.equal(diaryReviewFinanceTitle(finance), "停车费");
    assert.equal(diaryReviewFinanceTitle({ ...finance, description: undefined }), "停车费");
    assert.equal(diaryReviewFinanceTitle({ ...finance, merchant: "停车场" }), "停车场");
    assert.equal(diaryReviewFinanceTitle({ ...finance, description: "与对方吃饭，本人付款120元", quote: "我和她吃饭，我付了120元。" }), "与对方吃饭");
    assert.equal(diaryReviewFinanceTitle({ ...finance, description: "", quote: "我付了20元。" }), "");
    assert.equal(diaryReviewFinanceAmount(finance), "¥20.00");
    assert.equal(diaryReviewFinanceAmount({ ...finance, amountCents: 123456, currency: "USD" }), "USD 1,234.56");
    assert.equal(diaryReviewFinanceAmount({ ...finance, amountCents: 0 }), "");
    assert.equal(diaryReviewFinanceAmount({ ...finance, amountCents: NaN }), "");

    items = [{ ...item, id: "parking", status: "review", reasons, candidate: finance, revision: 4 }];
    const original = JSON.stringify(items);
    render();
    let row = host.querySelector(".diary-organizer-review")!;
    assert.equal(row.querySelector(".diary-organizer-title")!.textContent, "停车费");
    assert.equal(row.querySelector(".diary-organizer-amount")!.textContent, "¥20.00");
    assert.equal(row.querySelector(".diary-organizer-reason")!.textContent, expected[0]);
    assert.equal(row.querySelectorAll(".diary-organizer-reason").length, 1);
    assert.ok(!row.textContent.includes("AI 从日记记的") && !row.textContent.includes("CNY"));
    assert.equal(row.querySelectorAll("input").length, 0, "edit fields are not mounted by default");
    const quote = row.querySelector(".diary-organizer-quote")!;
    assert.equal(quote.textContent, finance.quote); quote.click(); assert.equal(opened, "journal/2026-10-29.md");
    let edit = row.querySelectorAll("button").find(button => button.textContent === "修改")!;
    assert.equal(edit.getAttribute("aria-expanded"), "false"); edit.click();
    assert.equal(edit.getAttribute("aria-expanded"), "true");
    assert.equal(row.querySelectorAll("input").length, 4); assert.equal(row.querySelectorAll("select").length, 2);
    assert.equal(row.querySelector(".diary-organizer-editor")!.hidden, false);
    assert.ok(row.closest(".diary-organizer-list")!.classList.contains("has-editor"), "open editors enable the list's existing scroll range");
    const financeFields = row.querySelectorAll(".diary-organizer-field");
    assert.deepEqual(financeFields.map(field => field.children[0].textContent), ["交易对象", "金额", "币种", "日期", "类型", "分类"], "every finance control has the same visible field label");
    assert.ok(financeFields.every(field => field.tagName === "label" && field.children.length === 2), "inputs and selects share the labelled container");
    const amount = row.querySelectorAll("input").find(input => input.getAttribute("aria-label") === "金额")!;
    amount.value = "21.50"; amount.dispatchEvent({ type: "input" }); edit.click();
    assert.ok(!row.closest(".diary-organizer-list")!.classList.contains("has-editor"), "closing the editor restores the collapsed list styling");
    edit.click();
    assert.equal(amount.value, "21.50", "collapse retains the edited draft");
    items = [...items, { ...item, id: "another" }]; render();
    row = host.querySelector(".diary-organizer-review")!;
    assert.equal(row.querySelector(".diary-organizer-editor")!.hidden, false, "unrelated refresh preserves editing");
    assert.equal(row.querySelectorAll("input").find(input => input.getAttribute("aria-label") === "金额")!.value, "21.50");
    row.querySelectorAll("button").find(button => button.textContent === "确认")!.click(); await Promise.resolve();
    assert.deepEqual(confirmed, { id: "parking", options: { expectedRevision: 4, candidate: { ...finance, amountCents: 2150 } } });
    assert.equal(JSON.stringify(items.slice(0, 1)), original, "editing and rendering never mutate organizer data");
    row.querySelectorAll("button").find(button => button.textContent === "忽略")!.click(); await Promise.resolve();
    assert.equal(ignored, "parking");
    items = [{ ...items[0], revision: 5 }]; render();
    assert.equal(host.querySelector(".diary-organizer-editor")!.hidden, true, "a new revision uses a fresh draft");
    items = [{ ...item, id: "todo-review", status: "review" }]; render();
    row = host.querySelector(".diary-organizer-review")!;
    row.querySelectorAll("button").find(button => button.textContent === "修改")!.click();
    assert.deepEqual(row.querySelectorAll("input").map(input => input.getAttribute("aria-label")), ["待办", "截止日期"]);
    assert.deepEqual(row.querySelectorAll(".diary-organizer-field").map(field => field.children[0].textContent), ["待办", "截止日期"], "the todo editor uses the same field structure");

    const partial = parseDiaryExtraction(JSON.stringify({ candidates: [{ type: "finance", quote: "买了杂志，金额忘了。", amountCents: "几十" }] })).candidates[0];
    const legacy = { ...finance, merchant: null, description: undefined, quote: "我付了停车费20元。", currency: null, amountCents: null, date: null } as unknown as DiaryFinanceCandidate;
    items = [
      { ...item, id: "partial-finance", status: "review", reasons: ["金额必须是正整数分"], candidate: partial, updatedAt: now + 2 },
      { ...item, id: "old-finance", status: "review", reasons: ["币种无效"], candidate: legacy, updatedAt: now + 1 },
      { ...item, id: "complete-todo", status: "review" }
    ];
    assert.equal(diaryReviewTitle(items[0]), partial.quote, "the workbench summary can display an unfinished candidate");
    assert.equal(diaryReviewTitle(items[1]), "停车费", "the original quote can supply a title for old incomplete data");
    render();
    const reviews = host.querySelectorAll(".diary-organizer-review");
    assert.equal(reviews.length, 3, "unknown finance details don't prevent the rest of the review list from rendering");
    assert.doesNotMatch(host.textContent, /undefined|NaN|null|0\.00/u);
    for (const incomplete of reviews.slice(0, 2)) {
      assert.equal(incomplete.querySelector(".diary-organizer-amount"), null);
      incomplete.querySelectorAll("button").find(button => button.textContent === "修改")!.click();
      assert.deepEqual(incomplete.querySelectorAll("input").map(input => input.value), ["", "", "", ""]);
    }
    const partialAmount = reviews[0].querySelectorAll("input").find(input => input.getAttribute("aria-label") === "金额")!;
    partialAmount.value = ""; partialAmount.dispatchEvent({ type: "input" });
    const previousAttempts = confirmedIds.length;
    reviews[0].querySelectorAll("button").find(button => button.textContent === "确认")!.click(); await Promise.resolve();
    assert.equal(confirmedIds.length, previousAttempts, "an empty amount edit never reaches confirm as zero");
    reviews[2].querySelectorAll("button").find(button => button.textContent === "确认")!.click(); await Promise.resolve();
    assert.equal(confirmedIds.at(-1), "complete-todo", "the other review remains independently actionable");
    console.log("Diary home UI: PASS (opt-in offer, review-only list, confirm-all stop + reason priority, title/amount, compact defaults, source link, lazy finance/todo editors, retained drafts, confirm/ignore forwarding and immutable data)");
  } finally { globalThis.document = previous; }
}
