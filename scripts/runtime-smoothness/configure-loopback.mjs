// A separate, explicit step after deployment, shared by the desktop and mobile fixtures.
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { out, vault } from "./cdp.mjs";

export async function configureLoopback(origin) {
  const preparedFile = path.join(out, "prepared-environment.json");
  const prepared = JSON.parse(await fs.readFile(preparedFile, "utf8"));
  if (prepared.vault !== vault || path.dirname(vault) !== path.join(os.homedir(), "EchoInk-TestVaults")
    || !path.basename(vault).startsWith("测试仓库-")) throw Error("Use the test copy just created by prepare.mjs");
  const file = path.join(vault, ".obsidian/plugins/codex-echoink/data.json");
  const data = JSON.parse(await fs.readFile(file, "utf8"));
  const provider = {
    id: "mobile-perf-local", name: "本机固定回放", providerId: "deepseek", authMode: "api-key",
    apiProtocol: "openai-completions", baseUrl: origin + "/v1", apiKey: "fake-local-only",
    mobileStreaming: true, defaultModelId: "deepseek-chat",
    models: [{ id: "deepseek-chat", displayName: "固定回放", input: ["text"], contextWindow: 64000,
      maxOutputTokens: 4096, reasoning: true, reasoningEnabled: true, toolCalling: true }]
  };
  Object.assign(data, {
    apiProviders: [provider], activeApiProviderId: provider.id, defaultModel: "deepseek-chat",
    autoOpenHome: false, syncMirrorEnabled: false, cloudSync: { enabled: false },
    smartJudgment: { enabled: false }, mobileMemory: { dreamEnabled: false, autoArchive: false }
  });
  for (const agent of data.agentRegistry?.agents ?? []) { delete agent.model; delete agent.modelBinding; }
  prepared.sourceCommit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  await fs.writeFile(file, JSON.stringify(data));
  await fs.writeFile(preparedFile, JSON.stringify(prepared, null, 2));
  console.log("Configured only the disposable copy with a fake loopback provider. No key output.");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await configureLoopback("http://127.0.0.1:" + (process.env.ECHOINK_FAKE_PORT ?? 19464));
}
