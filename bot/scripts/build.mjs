/**
 * Builds the bot into ../dist: plain JavaScript, ready to copy to the server.
 *
 *   npm run build
 *
 * Every .ts file under src/ and modules/ becomes a .js file at the same path, because the bot
 * finds its folders (modules/, config/, logs/, locales) relative to its own files. Nothing is
 * bundled: the loader imports each module's files at runtime.
 *
 * The server's config/, logs/ and .env are never shipped, so copying dist over an existing
 * install leaves its live settings alone.
 */
import { transform } from 'esbuild';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const OUT = join(ROOT, '..', 'dist');

/** Folders that hold code; everything that isn't TypeScript in them is copied as is. */
const SOURCE_DIRS = ['src', 'modules'];

/** Files at the bot's root that go with the build. */
const ROOT_FILES = ['.env.example'];

const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));

/** Every file under a folder, as paths relative to ROOT. */
function walk(dir) {
  return readdirSync(join(ROOT, dir)).flatMap((name) => {
    const path = join(dir, name);
    return statSync(join(ROOT, path)).isDirectory() ? walk(path) : [path];
  });
}

/** `from './x.ts'` and `import('./x.ts')` → `.js`. Only relative paths; packages are left alone. */
function rewriteImports(code) {
  return code.replace(/(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])(\.{1,2}\/[^'"]+?)\.ts\2/g, '$1$2$3.js$2');
}

async function compile(path) {
  const source = readFileSync(join(ROOT, path), 'utf8');

  const { code } = await transform(source, {
    loader: 'ts',
    format: 'esm',
    target: 'node20',
    sourcefile: path,
    // Same rules as tsconfig: type-only imports are dropped, every other import is kept.
    tsconfigRaw: { compilerOptions: { verbatimModuleSyntax: true } },
  });

  return rewriteImports(code);
}

function write(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

// ───── Build ─────

rmSync(OUT, { recursive: true, force: true });

let compiled = 0;
let copied = 0;

for (const dir of SOURCE_DIRS) {
  for (const path of walk(dir)) {
    if (path.endsWith('.d.ts')) continue;

    if (path.endsWith('.ts')) {
      write(join(OUT, path.replace(/\.ts$/, '.js')), await compile(path));
      compiled++;
    } else {
      write(join(OUT, path), readFileSync(join(ROOT, path)));
      copied++;
    }
  }
}

for (const file of ROOT_FILES) {
  if (existsSync(join(ROOT, file))) cpSync(join(ROOT, file), join(OUT, file));
}

// Empty folders the bot writes to; the server keeps its own contents.
for (const dir of ['config', 'logs']) write(join(OUT, dir, '.gitkeep'), '');

write(join(OUT, 'index.js'), `// Entry point. Built by bot/scripts/build.mjs; do not edit.
await import('./src/index.js');
`);

/*
 * The Pterodactyl egg always starts the bot with `ts-node --esm index.js`. ts-node needs a
 * TypeScript it can load, and TypeScript 7 has no JavaScript API, so 5 is pinned here. ts-node
 * only passes .js files through, and transpileOnly stops it type checking anything.
 */
const { chalk, 'discord.js': discord } = pkg.dependencies;

write(join(OUT, 'package.json'), `${JSON.stringify({
  name: pkg.name,
  private: true,
  type: 'module',
  main: 'index.js',
  engines: pkg.engines,
  scripts: { start: 'node index.js' },
  dependencies: { chalk, 'discord.js': discord, typescript: '~5.9.0' },
}, null, 2)}\n`);

write(join(OUT, 'tsconfig.json'), `${JSON.stringify({
  compilerOptions: { module: 'nodenext', target: 'es2022', allowJs: false, skipLibCheck: true },
  'ts-node': { esm: true, transpileOnly: true },
}, null, 2)}\n`);

write(join(OUT, 'README.md'), `# ModCorpBot (built)

Built from \`bot/\` with \`npm run build\`. Copy this whole folder to the server's
\`/home/container\` (replacing the old files), keeping the server's own \`.env\`, \`config/\`
and \`logs/\`.

- First time: copy \`.env.example\` to \`.env\` and fill it in.
- The egg runs \`npm install\` on start, then the bot. MAIN_FILE stays \`index.js\`.
- Run locally with \`npm install\` then \`node index.js\`.
`);

console.log(`Built ${compiled} files (${copied} copied) into ${relative(process.cwd(), OUT) || OUT}`);
