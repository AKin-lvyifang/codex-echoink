import path from "node:path";
import fs from "node:fs/promises";
import esbuild from "esbuild";
import { usageTokenWorkerPlugin } from "./usage-token-worker.mjs";
import { poolDesktopStrings, assertDesktopMarkersPreserved } from "./desktop-string-pool.mjs";
import { financeBrandsPlugin, agentAvatarAssetsPlugin, profileStringsPlugin, profileModulesPlugin, sharedAssetsBundle, sharedTokenRanksPlugin } from "./bundle-shared-assets.mjs";

export const membershipBuildDefines = {
  __ECHOINK_MEMBERSHIP_API_URL__: JSON.stringify(process.env.ECHOINK_MEMBERSHIP_API_URL || "https://echoink.cn"),
  __ECHOINK_MEMBERSHIP_WEBSITE_URL__: JSON.stringify(process.env.ECHOINK_MEMBERSHIP_WEBSITE_URL || "https://echoink.cn"),
};

// Keep Pi's real Agent, event stream and tool validation. Exclude the Node
// provider/auth catalog: mobile always injects its own requestUrl streamFn.
export const mobilePiPlugin = {
  name: "mobile-pi-browser-surface",
  setup(build) {
    build.onLoad({ filter: /[\\/]LICENSE$/ }, async args => ({ contents: await fs.readFile(args.path, "utf8"), loader: "text" }));
    build.onResolve({ filter: /(?:^|\/)origin-controls$/ }, args => {
      const importer = args.importer.replaceAll("\\", "/");
      if (importer.includes("/src/home/") || importer.includes("/src/lifestyle/") || importer.endsWith("/src/ui/modals.ts") || importer.endsWith("/src/settings/account-membership.ts") || importer.endsWith("/src/settings/settings-v2.ts")) return { path: path.resolve("src/ui/mobile/origin-controls.ts") };
    });
    const root = path.resolve("node_modules/@earendil-works");
    build.onResolve({ filter: /^@earendil-works\/pi-agent-core$/ }, () => ({ path: path.join(root, "pi-agent-core/dist/agent.js") }));
    build.onResolve({ filter: /^@earendil-works\/pi-ai$/ }, () => ({ path: "pi-mobile", namespace: "pi-mobile" }));
    build.onLoad({ filter: /.*/, namespace: "pi-mobile" }, () => ({
      contents: `export * from ${JSON.stringify(path.join(root, "pi-ai/dist/utils/event-stream.js"))}; export {validateToolArguments} from ${JSON.stringify(path.join(root, "pi-ai/dist/utils/validation.js"))};`,
      resolveDir: process.cwd(), loader: "js"
    }));
  }
};
export function mobileBuildOptions(entry = "src/mobile/plugin.ts") {
  return { entryPoints: [entry], bundle: true, write: false, format: "cjs", platform: "browser", target: "es2022", external: ["obsidian", "@codemirror/state", "@codemirror/view", "@codemirror/commands"], loader: { ".md": "text", ".svg": "dataurl" }, plugins: [usageTokenWorkerPlugin, mobilePiPlugin, financeBrandsPlugin(), agentAvatarAssetsPlugin(), profileStringsPlugin()], logLevel: "silent" };
}
export async function assemblePlatformBundle(desktopCode, minify) {
  const mobile = await esbuild.build({ ...mobileBuildOptions(), define: membershipBuildDefines,
    plugins: [usageTokenWorkerPlugin, profileModulesPlugin(), mobilePiPlugin, financeBrandsPlugin(true), agentAvatarAssetsPlugin(true), profileStringsPlugin(true), sharedTokenRanksPlugin], metafile: true, minify });
  const selector = await esbuild.build({ ...mobileBuildOptions("src/platform-entry.ts"), minify });
  const wrap = (name, code) => `function ${name}(){var module={exports:{}};var exports=module.exports;\n${code}\nreturn module.exports;}\n`;
  const desktop = minify ? poolDesktopStrings(desktopCode).code : desktopCode;
  let code = await sharedAssetsBundle(minify) + selector.outputFiles[0].text + "\n" + wrap("loadMobile", mobile.outputFiles[0].text) + wrap("loadDesktop", desktop);
  if (minify) {
    code = (await esbuild.transform(code, { minify: true, charset: "utf8", target: "es2022", format: "cjs", legalComments: "inline" })).code;
    assertDesktopMarkersPreserved(desktopCode, code);
  }
  // Community installs fetch main.js, manifest.json and styles.css only.
  // Keep the complete component terms with the artifact, outside executable code.
  const licenseFiles = ["LICENSE", "licenses/MIT.txt", "licenses/PRO-LICENSE.txt", "THIRD_PARTY_NOTICES.md"];
  const notices = await Promise.all(licenseFiles.map(async file =>
    `--- ${file} ---\n${await fs.readFile(new URL(`../${file}`, import.meta.url), "utf8")}`));
  const notice = notices.join("\n\n");
  if (notice.includes("*/")) throw new Error("License notice contains a JavaScript comment terminator.");
  code = `/*! EchoInk component licenses and third-party notices\n${notice}\n*/\n${code}`;
  await fs.writeFile("dist/main.js", code);
  await fs.mkdir(".tmp", { recursive: true });
  await fs.writeFile(".tmp/mobile-production-metafile.json", JSON.stringify(mobile.metafile));
  console.log(`Mobile browser bundle: ${mobile.outputFiles[0].contents.length} bytes; combined main.js: ${Buffer.byteLength(code)} bytes`);
}
