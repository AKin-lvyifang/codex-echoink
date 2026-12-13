import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { piLockfileLazyPlugin } from "./pi-lockfile-lazy.mjs";

const require = createRequire(import.meta.url);
const src = "@earendil-works/pi-coding-agent/dist";
const bundle = await build({
  stdin: {
    contents: `
      export { SettingsManager, FileSettingsStorage } from "./node_modules/${src}/core/settings-manager.js";
      export { AuthStorage, FileAuthStorageBackend } from "./node_modules/${src}/core/auth-storage.js";
    `,
    resolveDir: fileURLToPath(new URL("../", import.meta.url))
  },
  bundle: true,
  format: "cjs",
  platform: "node",
  external: ["undici"],
  define: { "import.meta.url": JSON.stringify(new URL(`../node_modules/${src}/config.js`, import.meta.url).href) },
  plugins: [piLockfileLazyPlugin],
  write: false
});
const readGlobalHooks = () => ({
  chdir: process.chdir,
  reallyExit: process.reallyExit,
  emit: process.emit,
  close: fs.close,
  closeSync: fs.closeSync,
  // Chromium uses SIGUSR2 while throttling the renderer on macOS. A lock
  // dependency must not take ownership of it when no file is being locked.
  usr2Listeners: process.listeners("SIGUSR2"),
  exitListeners: process.listeners("exit")
});
const before = readGlobalHooks();
const fixture = { exports: {} };
const load = request => request === "undici" ? {} : require(request);
new Function("require", "exports", "module", bundle.outputFiles[0].text)(load, fixture.exports, fixture);
const { SettingsManager, FileSettingsStorage, AuthStorage, FileAuthStorageBackend } = fixture.exports;
assert.deepEqual(readGlobalHooks(), before, "loading Pi's file and memory backends must not install process-wide hooks");

const settings = SettingsManager.inMemory();
settings.setQuietStartup(true);
await settings.flush();
assert.equal(settings.getQuietStartup(), true);
assert.ok(AuthStorage.inMemory() instanceof AuthStorage);
assert.deepEqual(readGlobalHooks(), before, "using Pi's in-memory backends must not install process-wide hooks");

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "echoink-pi-lockfile-"));
try {
  const settingsPath = path.join(scratch, "settings.json");
  const globalSettings = new FileSettingsStorage(scratch, scratch);
  globalSettings.withLock("global", old => {
    assert.equal(old, undefined);
    return "{\"quietStartup\":true}";
  });
  globalSettings.withLock("global", old => {
    assert.equal(old, "{\"quietStartup\":true}");
    assert.ok(fs.existsSync(`${settingsPath}.lock`), "Pi SettingsManager must acquire the original lock");
  });
  assert.equal(fs.existsSync(`${settingsPath}.lock`), false);

  const authPath = path.join(scratch, "synthetic-store.json");
  const fileAuth = new FileAuthStorageBackend(authPath);
  const example = fileAuth.withLock(old => {
    assert.equal(old, "{}");
    assert.ok(fs.existsSync(`${authPath}.lock`));
    return { result: "sync result", next: "{\"fixture\":true}" };
  });
  assert.equal(example, "sync result");
  assert.equal(fs.existsSync(`${authPath}.lock`), false);
  const asyncExample = await fileAuth.withLockAsync(async old => {
    assert.equal(old, "{\"fixture\":true}");
    await Promise.resolve();
    assert.ok(fs.existsSync(`${authPath}.lock`));
    return { result: "async result" };
  });
  assert.equal(asyncExample, "async result");
  assert.equal(fs.existsSync(`${authPath}.lock`), false);
  await assert.rejects(fileAuth.withLockAsync(async () => { throw new Error("fixture error"); }), /fixture error/);
  assert.equal(fs.existsSync(`${authPath}.lock`), false, "a failed operation must release the original lock");
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}

console.log("Pi file locks: PASS (no process or filesystem hooks during import or in-memory use, real sync and async file locks on demand)");
