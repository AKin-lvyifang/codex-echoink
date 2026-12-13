import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

/** Git always expects slash-separated repository paths, even on Windows.
 * Apply the benchmark's matcher to that same path before substituting source. */
export function usePerfBaseline(build, commit, match, adapt) {
  if (!commit) return;
  let matched = false;
  build.onLoad({ filter: /\.ts$/, namespace: "file" }, args => {
    const file = path.relative(root, args.path).replaceAll("\\", "/");
    if (!(match instanceof Set ? match.has(file) : match.test("/" + file))) return;
    const source = execFileSync("git", ["show", commit + ":" + file], { cwd: root, encoding: "utf8" });
    matched = true;
    return { contents: adapt ? adapt(source, file) : source, loader: "ts", resolveDir: path.dirname(args.path) };
  });
  build.onEnd(result => {
    if (!matched && !result.errors.length) throw Error("No source from " + commit + " was used in the comparison.");
  });
}
