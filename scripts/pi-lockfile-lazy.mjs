import path from "node:path";

const namespace = "echoink-pi-lockfile-lazy";
const piLockfileImporter = /[\\/]@earendil-works[\\/]pi-coding-agent[\\/]dist[\\/]core[\\/](?:settings-manager|auth-storage)\.js$/;

export const piLockfileLazyPlugin = {
  name: namespace,
  setup(build) {
    build.onResolve({ filter: /^proper-lockfile$/ }, args => {
      if (args.kind !== "import-statement" || !piLockfileImporter.test(args.importer)) return;
      return { path: path.dirname(args.importer), namespace, sideEffects: false };
    });
    build.onLoad({ filter: /.*/, namespace }, args => ({
      resolveDir: args.path,
      loader: "js",
      // The in-memory Pi paths need neither the file lock nor its dependency
      // initialization, which installs process-wide exit and filesystem hooks.
      contents: `
const load = () => require("proper-lockfile");
export default {
  lock(...args) { return load().lock(...args); },
  lockSync(...args) { return load().lockSync(...args); }
};
`
    }));
  }
};
