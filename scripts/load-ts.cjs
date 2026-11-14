// 测试专用：复用项目已有的 TypeScript，不额外安装测试依赖。
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");

function createLoader(mocks = {}) {
  const cache = new Map();
  const candidates = (base) => [`${base}.ts`, `${base}.tsx`];
  return function loadTs(relative) {
    const filename = path.resolve(root, relative);
    if (cache.has(filename)) return cache.get(filename).exports;
    const loaded = new Module(filename, module);
    loaded.filename = filename;
    loaded.paths = Module._nodeModulePaths(path.dirname(filename));
    const originalRequire = loaded.require.bind(loaded);
    loaded.require = (id) => {
      if (Object.hasOwn(mocks, id)) return mocks[id];
      if (id.startsWith("@/")) {
        const base = id.slice(2);
        for (const candidate of candidates(base)) {
          if (fs.existsSync(path.resolve(root, candidate))) return loadTs(candidate);
        }
      }
      if (id.startsWith(".")) {
        for (const candidate of candidates(path.resolve(path.dirname(filename), id))) {
          if (fs.existsSync(candidate)) return loadTs(candidate);
        }
      }
      return originalRequire(id);
    };
    cache.set(filename, loaded);
    const { outputText } = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        esModuleInterop: true,
        jsx: ts.JsxEmit.ReactJSX,
      },
    });
    loaded._compile(outputText, filename);
    return loaded.exports;
  };
}

module.exports = { createLoader };
