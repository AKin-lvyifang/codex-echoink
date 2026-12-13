import { usePerfBaseline } from "./perf-baseline.mjs";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { desktopNodeTestAliases, desktopNodeTestBanner } from "./desktop-node-test-host.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const projector = "src/harness/pi-native/pi-chat-ui-projector.ts";
const baseline = process.argv.find(value => value.startsWith("--baseline="))?.slice(11);
const checks = process.argv.includes("--check");
const directory = await mkdtemp(path.join(tmpdir(), "echoink-projection-scale-"));
try {
  const outfile = path.join(directory, "run.mjs");
  await build({
    stdin: { contents: `
      import assert from "node:assert/strict";
      import { PiChatUiProjector } from "./${projector}";
      ${checks ? 'import {runPiChatUiProjectorTests} from "./src/tests/harness-v2/pi-chat-ui-projector"; await runPiChatUiProjectorTests(); console.log("Pi Chat UI projector checks passed");' : ''}
      function source(size) {
        return Array.from({length:size}, (_,index) => ({type:"message", id:"entry-"+index,
          parentId:index ? "entry-"+(index-1) : null, timestamp:new Date(index+1).toISOString(),
          message:{role:index%2 ? "assistant" : "user", content:"History entry "+index, timestamp:index+1}}));
      }
      const event = {piSessionId:"fixture", activeLeafId:"leaf", productRunId:"run", conversationId:"fixture-conversation",
        messageKey:"answer", reasoningId:"public-reasoning"};
      function deltas(initial, count, mapsHistory) {
        const projector = new PiChatUiProjector();
        let view = projector.projectRuntimeEvent({current:initial,event:{...event,type:"provider_reasoning_start",occurredAt:20_000},ownsIntermediateView:true});
        view = projector.projectRuntimeEvent({current:view,event:{...event,type:"tool_execution_start",toolCallId:"read",toolName:"note_read",args:{relativePath:"Source.md"},occurredAt:20_001},ownsIntermediateView:true});
        const started = performance.now();
        let shared = 0;
        for (let index=0; index<count; index++) {
          const prior = view.messages[0];
          // The production runtime may replace the array when hiding an internal
          // skill prefix. This history already has no prefix to change.
          if (mapsHistory) view.messages = view.messages.map(message => message);
          view = projector.projectRuntimeEvent({current:view,event:{...event,type:"provider_reasoning_delta",occurredAt:20_002+index,textDelta:"片段"},ownsIntermediateView:true});
          if (prior === view.messages[0]) shared++;
        }
        const elapsed = performance.now()-started;
        const turn = view.messages.find(message => message.assistantTurn?.turnId === event.productRunId)?.assistantTurn;
        assert.equal(turn?.providerReasoningSegments?.[0].text,"片段".repeat(count));
        assert.equal(view.messages.length, initial.messages.length+2);
        return {elapsed,shared};
      }
      const half = values => {const ordered=[...values].sort((a,b)=>a-b); return Number(ordered[1].toFixed(2));};
      for (const size of [2000,8000]) {
        const entries = source(size);
        const settings = {piSessionId:event.piSessionId, activeLeafId:event.activeLeafId, entries};
        const projections = [], inline = [], runtime = [];
        for (let trial=0;trial<3;trial++) {
          const projection = new PiChatUiProjector();
          const started = performance.now();
          const initial = projection.projectSessionBranch(settings);
          projections.push(performance.now()-started);
          assert.equal(initial.messages.length,size);
          assert.equal(initial.messages.at(-1).text,"History entry "+(size-1));
          if(size===2000){
            inline.push(deltas(initial,129,false));
            runtime.push(deltas(initial,129,true));
          }
        }
        const summary = samples => ({ms:half(samples.map(sample=>sample.elapsed)), sharedHistoryDeltas:samples[0].shared});
        console.log(JSON.stringify({historySize:size, branchProjectionMs:half(projections),
          ...(size===2000 ? {ui:summary(inline), runtime:summary(runtime)} : {})}));
      }
    `, resolveDir: root },
    outfile, bundle: true, platform: "node", format: "esm", target: "node22",
    alias: desktopNodeTestAliases, banner: desktopNodeTestBanner,
    loader: { ".md": "text", ".svg": "dataurl", ".webp": "dataurl" },
    plugins: [{
      name: "projection-scale-fixture",
      setup(bundle) {
        usePerfBaseline(bundle, baseline, new Set([projector]));
        bundle.onResolve({ filter: /^(?:@earendil-works\/pi-(?:agent-core|ai|coding-agent)(?:\/.*)?|yaml|jsdom)$/ }, args => ({
          path: fileURLToPath(import.meta.resolve(args.path)), external: true
        }));
      }
    }]
  });
  const result = spawnSync(process.execPath, [outfile], { cwd: root, env: { ...process.env, PI_OFFLINE: "1" }, stdio: "inherit" });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  await rm(directory, { recursive: true, force: true });
}
