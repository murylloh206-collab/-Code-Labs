// Gera o APK de release assinado e copia para release/CodeLabs-CRM-<versão>.apk.
// Chamado por "npm run apk:release" (depois do build e do "cap sync").
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const android = join(root, 'android');
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const win = process.platform === 'win32';
const fail = (msg) => { console.error('\n✖ ' + msg + '\n'); process.exit(1); };

if (!existsSync(join(android, 'keystore.properties'))) {
  fail('android/keystore.properties não existe. Sem ele o APK sai sem assinatura e não instala por cima das versões anteriores. Veja o README (Tablet → Keystore).');
}

// ---- JDK 17 (o Gradle 8.2 do Capacitor 6 não roda em Java 21+) ----
const javaMajor = (home) => {
  try {
    const out = spawnSync(join(home, 'bin', win ? 'java.exe' : 'java'), ['-version'], { encoding: 'utf8' });
    const m = /version "(\d+)/.exec(out.stderr || out.stdout || '');
    return m ? Number(m[1]) : 0;
  } catch { return 0; }
};
const candidates = [
  process.env.JAVA_HOME,
  process.env.CRM_JAVA_HOME,
  ...[
    'C:/Program Files/Eclipse Adoptium', 'C:/Program Files/Microsoft', 'C:/Program Files/Java', 'C:/Program Files/Zulu',
    join(homedir(), 'AppData/Local/Programs/Eclipse Adoptium'), join(homedir(), '.jdks'),
  ].flatMap((dir) => { try { return readdirSync(dir).filter((n) => /17/.test(n)).map((n) => join(dir, n)); } catch { return []; } }),
].filter(Boolean);
const javaHome = candidates.find((h) => javaMajor(h) === 17);
if (!javaHome) {
  fail('JDK 17 não encontrado. Instale o "Eclipse Temurin 17 (LTS)" em https://adoptium.net/temurin/releases/?version=17 (Windows x64, .msi) e rode de novo. Se instalou em outro lugar, defina CRM_JAVA_HOME com a pasta do JDK 17.');
}

// ---- Android SDK ----
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || join(homedir(), 'AppData/Local/Android/Sdk');
if (!existsSync(join(sdk, 'platform-tools'))) fail(`Android SDK não encontrado em ${sdk}. Instale o Android Studio ou defina ANDROID_HOME.`);

console.log(`\n▶ Gerando APK ${version} (JDK: ${javaHome})\n`);
const env = { ...process.env, JAVA_HOME: javaHome, ANDROID_HOME: sdk, ANDROID_SDK_ROOT: sdk };
const gradlew = join(android, win ? 'gradlew.bat' : 'gradlew');
const gradle = spawnSync(win ? `"${gradlew}"` : gradlew, ['assembleRelease'], { cwd: android, env, stdio: 'inherit', shell: win });
if (gradle.status !== 0) fail('O Gradle falhou (veja o erro acima).');

const apk = join(android, 'app/build/outputs/apk/release/app-release.apk');
if (!existsSync(apk)) fail('O Gradle terminou, mas não encontrei app-release.apk. Confira se a assinatura está configurada.');
mkdirSync(join(root, 'release'), { recursive: true });
const out = join(root, 'release', `CodeLabs-CRM-${version}.apk`);
copyFileSync(apk, out);

// ---- confere a assinatura ----
const bt = join(sdk, 'build-tools');
const tools = existsSync(bt) ? readdirSync(bt).sort((a, b) => b.localeCompare(a, undefined, { numeric: true })) : [];
const apksigner = tools.map((v) => join(bt, v, win ? 'apksigner.bat' : 'apksigner')).find(existsSync);
if (apksigner) {
  try {
    const q = (s) => (win ? `"${s}"` : s);
    const info = execFileSync(q(apksigner), ['verify', '--print-certs', q(out)], { encoding: 'utf8', env, shell: win });
    // os WARNING de META-INF são normais com a assinatura v2: mostra só o certificado
    console.log('\n' + info.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('WARNING')).join('\n'));
  } catch (e) { fail('apksigner não validou a assinatura do APK:\n' + (e.stdout || e.message)); }
}
console.log(`\n✔ APK pronto: ${out}\n`);
