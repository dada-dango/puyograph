// 組み立てたファイルに入る部品（dependencies とその先）のライセンス文を、dist/THIRD_PARTY_LICENSES.txt にまとめる。
// 組み立てると部品の著作権表示が削られるため、公開サイトにはこのファイルを一緒に置く（MIT などの条件）
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

/** パッケージの置き場所を探す（呼び出し元の中の node_modules から順に上へ） */
function resolve(name, from) {
  for (let dir = from; ; dir = dirname(dir)) {
    const p = join(dir, 'node_modules', name);
    if (existsSync(join(p, 'package.json'))) return p;
    if (dir === root || dirname(dir) === dir) break;
  }
  const p = join(root, 'node_modules', name);
  return existsSync(join(p, 'package.json')) ? p : null;
}

const found = new Map();
const queue = Object.keys(pkg.dependencies ?? {}).map((name) => ({ name, from: root }));
while (queue.length > 0) {
  const { name, from } = queue.shift();
  const dir = resolve(name, from);
  if (!dir || found.has(dir)) continue;
  const p = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  found.set(dir, p);
  for (const dep of Object.keys(p.dependencies ?? {})) queue.push({ name: dep, from: dir });
}

const parts = [...found]
  // 型の定義（@types）は組み立てたファイルに入らない
  .filter(([, p]) => !p.name.startsWith('@types/'))
  .sort((a, b) => a[1].name.localeCompare(b[1].name))
  .map(([dir, p]) => {
    const file = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
    const text = file ? readFileSync(join(dir, file), 'utf8').trim() : `License: ${p.license ?? '(不明)'}`;
    return `${p.name}@${p.version}（${p.license ?? '不明'}）\n${'-'.repeat(60)}\n${text}`;
  });

const header =
  'PuyoGraph が使っている部品（オープンソースソフトウェア）のライセンス\n' +
  'Licenses of the open source software used in PuyoGraph\n';
writeFileSync(join(root, 'dist', 'THIRD_PARTY_LICENSES.txt'), [header, ...parts].join('\n\n' + '='.repeat(60) + '\n\n') + '\n');
console.log(`THIRD_PARTY_LICENSES.txt：${parts.length} 個の部品`);
