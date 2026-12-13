import assert from "node:assert/strict";
import { connect } from "./cdp.mjs";

// Keep every task and simulated projection in this window. No note, task,
// provider setting or conversation catalog needs to be written for this test.
async function exercise(count) {
  const plugin = app.plugins.plugins["codex-echoink"];
  const view = app.workspace.getLeavesOfType("codex-echoink-home").find(leaf => leaf.view.active())?.view;
  if (!view || !view.snapshot || !view.entries) throw Error("Open the workbench overview in the test Vault first.");
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const paint = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const until = async predicate => {
    const start = performance.now();
    while (!predicate()) {
      if (performance.now() - start > 8000) throw Error("Workbench did not settle.");
      await wait(40);
    }
  };
  // Wait for the host's opening reminders and the last scheduled refresh
  // before replacing only the in-memory view model for this measurement.
  let stableAt = performance.now(), version = view.refreshVersion;
  await until(() => {
    if (view.refreshFlight || view.refreshTimer || view.refreshVersion !== version) {
      stableAt = performance.now();
      version = view.refreshVersion;
    }
    return performance.now() - stableAt > 500;
  });
  const root = view.contentEl;
  const group = () => root.querySelector('[data-wb-group="completed"] .wb-rows');
  const row = index => group()?.querySelector('[data-task="list-test-' + index + '"]');
  const button = index => row(index)?.querySelector("button");
  const focus = () => root.ownerDocument.activeElement?.closest("[data-task]")?.dataset.task;
  const saved = { entries: view.entries, selection: view.selectedTask, scroll: root.scrollTop, read: plugin.readPiConversationProjection };
  const originalPreviews = view.completedPreviews;
  const ownReader = Object.hasOwn(plugin, "readPiConversationProjection");
  const refresh = Object.getOwnPropertyDescriptor(view, "refresh");
  const now = new Date().setHours(12, 0, 0, 0);
  const tasks = Array.from({ length: count }, (_, index) => ({
    conversationId: "list-test-" + index, piSessionId: "fixture-" + index, agentId: "sol",
    title: "Synthetic task " + index, resultSummary: "Synthetic result " + index,
    status: "active", taskStatus: "completed", updatedAt: now - index - 1,
    taskStartedAt: now - 60000 - index, taskCompletedAt: now - index - 1, createdAt: now - 60000 - index
  }));
  const data = { count, times: [], reads: 0 };
  const show = async (entries, name) => {
    view.entries = entries;
    const start = performance.now();
    view.render(now);
    const syncMs = performance.now() - start;
    await paint();
    if (name) data.times.push({ name, syncMs, twoFramesMs: performance.now() - start,
      mounted: group().querySelectorAll("[data-task]").length });
  };
  const visible = () => {
    const bounds = root.getBoundingClientRect();
    return [...group().querySelectorAll("[data-task]")].filter(node => {
      const rect = node.getBoundingClientRect();
      return rect.top < bounds.bottom && rect.bottom > bounds.top && rect.height > 0;
    });
  };
  try {
    // The benchmark supplies its own rows. Defer snapshots from unrelated
    // reminders so they cannot replace them during the frame samples.
    view.refresh = async () => {};
    view.stopPreviewCards();
    view.completedPreviews = new Map();
    root.scrollTop = 0;
    await show(tasks, "initial");
    const kept = button(8), changed = row(3);
    kept.focus({ preventScroll: true });
    await show(tasks, "unchanged");
    data.retained = button(8) === kept && focus() === tasks[8].conversationId;
    const update = tasks.slice();
    update[3] = { ...tasks[3], title: "Edited title" };
    await show(update, "changed");
    data.updated = row(3) !== changed && row(3)?.textContent.includes("Edited title") && button(8) === kept;
    const moved = [{ ...tasks.at(-1), taskCompletedAt: now }, ...update.slice(0, -1)];
    await show(moved, "reordered");
    data.ordered = group().querySelector("[data-task]").dataset.task === moved[0].conversationId;

    await show(tasks.slice(0, 55));
    button(28).focus({ preventScroll: true });
    const partial = tasks.slice(0, 240).map((entry, i) => i < 48 || i >= 192 ? entry : { ...entry, resultSummary: undefined });
    await show(partial);
    data.focusAcrossThreshold = focus() === tasks[28].conversationId;
    root.ownerDocument.activeElement?.blur();
    view.selectedTask = tasks[117].conversationId;
    const reads = new Set();
    plugin.readPiConversationProjection = async function(id, ...args) {
      if (!id.startsWith("list-test-")) return await saved.read.call(this, id, ...args);
      data.reads++;
      reads.add(id);
      await wait(4);
      return { messages: [{ id: "answer-" + id, role: "assistant", text: "Loaded " + id, itemType: "assistant", at: now }] };
    };
    await view.loadCompletedPreviews(partial, view.refreshVersion, now, new Map());
    await wait(150);
    data.beforeScroll = data.reads;
    data.scroll = [];
    for (const fraction of [0.5, 1, 0.5]) {
      const bounds = group().getBoundingClientRect();
      root.scrollTop += bounds.top - root.getBoundingClientRect().top + (bounds.height - root.clientHeight) * fraction;
      await paint();
      await until(() => {
        if (view.entries !== partial) throw Error("A new workbench snapshot replaced the test data.");
        const rows = visible();
        return rows.length && rows.every(node => /Loaded list-test-|Synthetic result/.test(node.textContent));
      });
      const rows = visible().map(node => node.getBoundingClientRect());
      const overlap = rows.some((r, i) => i && rows[i - 1].bottom > r.top + 0.2);
      data.scroll.push({ fraction, visible: rows.length, overlap, reads: data.reads });
      if (fraction === 0.5) data.selected = button(117)?.getAttribute("aria-current") === "true";
      if (fraction === 1) data.end = visible().at(-1)?.dataset.task === partial.at(-1).conversationId;
    }
    data.duplicates = data.reads - reads.size;
    await show([]);
    data.released = !group() && !view.completedGroups;
    return data;
  } finally {
    view.stopPreviewCards();
    view.completedPreviews = originalPreviews;
    view.selectedTask = saved.selection;
    view.entries = saved.entries;
    if (ownReader) plugin.readPiConversationProjection = saved.read;
    else delete plugin.readPiConversationProjection;
    if (refresh) Object.defineProperty(view, "refresh", refresh);
    else delete view.refresh;
    view.render();
    root.scrollTop = saved.scroll;
    await view.refresh();
  }
}

const count = Number(process.argv[2] ?? 2000);
assert(Number.isInteger(count) && count >= 240);
const c = await connect();
try {
  const result = await c.evaluate("window.__workbenchListTrial = (" + exercise.toString() + ")(" + count + ")");
  await c.write((process.env.ECHOINK_PERF_NAME ?? "workbench-list-" + count) + ".json", result);
  console.log(JSON.stringify(result));
  assert(result.retained && result.updated && result.ordered && result.focusAcrossThreshold);
  assert(result.selected && result.end && result.released && result.scroll.every(position => !position.overlap));
  assert(result.beforeScroll === 0 && result.reads > 0 && result.reads < 80 && !result.duplicates);
} finally {
  await c.evaluate("delete window.__workbenchListTrial").catch(() => {});
  c.close();
}
