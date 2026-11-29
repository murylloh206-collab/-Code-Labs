// Sobe a versão do app no package.json (e no package-lock.json).
// Uso: npm run version:bump -- patch|minor|major
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const kind = process.argv[2];
if (!['patch', 'minor', 'major'].includes(kind)) {
  console.error('Uso: npm run version:bump -- patch|minor|major');
  process.exit(1);
}
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const pkg = read('package.json');
const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(pkg.version);
if (!m) { console.error(`Versão atual inválida no package.json: ${pkg.version}`); process.exit(1); }
let [maj, min, pat] = m.slice(1).map(Number);
if (kind === 'major') { maj++; min = 0; pat = 0; } else if (kind === 'minor') { min++; pat = 0; } else pat++;
if (min > 99 || pat > 99) { console.error('minor e patch vão no máximo até 99 (o versionCode do Android usa 2 dígitos para cada).'); process.exit(1); }
const next = `${maj}.${min}.${pat}`;

pkg.version = next;
writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n');
if (existsSync('package-lock.json')) {
  const lock = read('package-lock.json');
  lock.version = next;
  if (lock.packages?.['']) lock.packages[''].version = next;
  writeFileSync('package-lock.json', JSON.stringify(lock, null, 2) + '\n');
}
console.log(`Versão: ${m[0]} -> ${next} (versionCode Android ${maj * 10000 + min * 100 + pat})`);
