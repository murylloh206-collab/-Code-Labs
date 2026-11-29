// Configuração do instalador do Windows (electron-builder).
// A URL pública do bucket "releases" é montada a partir do VITE_SUPABASE_URL do .env.
const fs = require('fs');
const path = require('path');

function supabaseUrl() {
  if (process.env.VITE_SUPABASE_URL) return process.env.VITE_SUPABASE_URL;
  try {
    const env = fs.readFileSync(path.join(__dirname, '.env'), 'utf8');
    const m = env.match(/^\s*VITE_SUPABASE_URL\s*=\s*(.+?)\s*$/m);
    if (m) return m[1].replace(/^['"]|['"]$/g, '');
  } catch { /* sem .env */ }
  throw new Error('Defina VITE_SUPABASE_URL no .env antes de gerar o instalador.');
}
const updateBase = `${supabaseUrl().replace(/\/+$/, '')}/storage/v1/object/public/releases/windows`;

/** @type {import('electron-builder').Configuration} */
module.exports = {
  appId: 'br.com.codelabs.crm',
  productName: 'CodeLabs CRM',
  directories: { output: 'release' },
  // o código do Capacitor já vai dentro do dist/ (é só do tablet); não precisa no instalador
  files: ['dist/**', 'electron/**', 'package.json', '!node_modules/@capacitor/**', '!node_modules/@capawesome-team/**'],
  // O app lê esse endereço para procurar atualizações (cada versão fica em windows/<versão>/).
  extraMetadata: { updateBase },
  publish: { provider: 'generic', url: updateBase },
  win: {
    icon: 'build/icon.ico',
    target: ['nsis'],
    artifactName: 'CodeLabs-CRM-Setup-${version}.${ext}',
    // ASSINATURA DE CÓDIGO (quando tivermos o certificado):
    //  1. defina as variáveis de ambiente antes de rodar "npm run dist":
    //       CSC_LINK=C:\caminho\certificado.pfx   CSC_KEY_PASSWORD=senha-do-pfx
    //     (o electron-builder assina sozinho quando elas existem; nada de senha neste arquivo)
    //  2. descomente a linha abaixo com o nome EXATO do titular do certificado.
    //     Com ela, o atualizador só aceita instaladores assinados por esse titular.
    // publisherName: ['<Code> Labs'],
  },
  nsis: {
    oneClick: false,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true,
    shortcutName: 'CodeLabs CRM',
  },
};
