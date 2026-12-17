// Jest transformer: ts-jest plus two rewrites. Nest 12 is ESM-only and a few of its files use
// `import.meta.url`, which has no CommonJS equivalent after transpiling. `createRequire(import.meta.url)`
// is dropped (CommonJS already has `require`) and any other `import.meta.url` becomes the file URL of
// the current module. Only used by tests; the app itself runs Nest as published.
const { createTransformer } = require('ts-jest').default;

const LOCAL_REQUIRE = /\b(?:const|let|var)\s+require\s*=\s*createRequire\(import\.meta\.url\);?/g;
const IMPORT_META_URL = /import\.meta\.url/g;
const CJS_FILE_URL = "require('node:url').pathToFileURL(__filename).href";

const rewrite = (source) =>
  source.includes('import.meta.url')
    ? source.replace(LOCAL_REQUIRE, '').replace(IMPORT_META_URL, CJS_FILE_URL)
    : source;

module.exports = {
  createTransformer(options) {
    const tsJest = createTransformer(options);
    return {
      process: (source, path, config) => tsJest.process(rewrite(source), path, config),
      getCacheKey: (source, path, config) => tsJest.getCacheKey(rewrite(source), path, config),
    };
  },
};
