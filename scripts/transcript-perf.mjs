import { spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { desktopNodeTestAliases, desktopNodeTestBanner } from "./desktop-node-test-host.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const directory = await mkdtemp(path.join(tmpdir(), "echoink-transcript-"));
try {
  const outfile = path.join(directory, "tests.mjs");
  await build({
    stdin: { contents: `
      import { runPiChatUiProjectorTests } from "./src/tests/harness-v2/pi-chat-ui-projector";
      import { runMessageListIdentityTests } from "./src/tests/message-list-identity";
      import { runSmoothConversationUiTests } from "./src/tests/smooth-conversation-ui";
      import { runAnswerMarkdownTests } from "./src/tests/answer-markdown";
      await runPiChatUiProjectorTests();
      console.log("Pi Chat UI projector: PASS");
      await runMessageListIdentityTests();
      await runSmoothConversationUiTests();
      await runAnswerMarkdownTests();
    `, resolveDir: root },
    outfile, bundle: true, platform: "node", format: "esm", target: "node22",
    alias: desktopNodeTestAliases, banner: desktopNodeTestBanner,
    loader: { ".md": "text", ".svg": "dataurl", ".webp": "dataurl" },
    plugins: [{
      name: "desktop-transcript-test-host",
      setup(bundle) {
        bundle.onResolve({ filter: /^(?:@earendil-works\/pi-(?:agent-core|ai|coding-agent)(?:\/.*)?|yaml|jsdom)$/ }, args => ({
          path: fileURLToPath(import.meta.resolve(args.path)), external: true
        }));
        bundle.onResolve({ filter: /provider-brand-icons$/ }, () => ({
          path: path.join(root, "src/tests/composer-provider-brand-shim.ts")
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
