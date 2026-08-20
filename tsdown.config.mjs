const banner = `window.__ModuleLoader__.load({
  id: "dsh-custom-subagents",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
`
const footer = `    return module.exports;
  }
});`

export default {
  entry: ['src/client/client.js'],
  format: 'cjs',
  platform: 'browser',
  outDir: 'lib',
  clean: false,
  dts: false,
  sourcemap: true,
  banner,
  footer,
  outExtension: () => ({ js: '.js' }),
  deps: {
    // The DSH client module graph provides React and the DSH client packages;
    // everything else (zod, etc.) is inlined so the artifact is self-contained
    // except for the runtime-provided module graph.
    neverBundle: ['react', /@deepseek-ai\/dsh-/],
    alwaysBundle: ['zod'],
  },
}
