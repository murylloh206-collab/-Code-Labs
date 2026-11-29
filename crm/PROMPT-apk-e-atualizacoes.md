# Tarefa: APK do tablet, instalador do Windows e atualização pelo próprio CRM

Você está no projeto `C:\projetos\CodeLabs\crm`, o CRM interno da <Code> Labs. Leia o `README.md` e o `supabase.sql` antes de começar.

## Contexto do projeto
- Vite + React 18 + TypeScript. O banco, o login e os arquivos ficam no Supabase. A conexão está em `.env` (`VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`).
- Desktop: Electron 33 (`electron/main.cjs`, `electron/preload.cjs`). O instalador é gerado com `electron-builder` (target nsis).
- Tablet: Capacitor 6. O projeto Android já existe em `android/`, com appId `br.com.codelabs.crm` e versão 1.0 (versionCode 1).
- Papéis em `profiles.role`: `owner` (admin geral, o Muryllo), `admin` (o Davi) e `member`. As permissões ficam no banco (RLS), com as funções `is_owner()`, `is_admin()` e `is_staff()`.
- A ponte com o Electron fica em `src/lib/api.ts`. A detecção de plataforma é `isDesktop`.
- Telas em português, sem dados de exemplo (mock), seguindo o visual que já existe (`src/styles.css`, componentes de `src/components.tsx`, ícones de `src/icons.tsx`).

## Regras
- Nunca coloque a chave `service_role`/`sb_secret` no app, no site ou no repositório. O app só usa a chave pública anon.
- Não afrouxe nenhuma regra de RLS que já existe. Tudo o que for novo também precisa de RLS.
- O keystore do Android e as senhas dele ficam FORA do repositório (`android/keystore.properties` e o `.jks` vão para o `.gitignore`).
- Só use bibliotecas mantidas e compatíveis com Capacitor 6 e Electron 33.
- Ao terminar cada etapa, rode `npx tsc --noEmit` e `npm run build`.

## Objetivo
1. Gerar o **APK de release do tablet**, assinado, para o Davi instalar.
2. Gerar o **instalador do Windows** (`.exe`) para o Muryllo baixar e instalar no PC.
3. Criar um **sistema de atualização**:
   - o Muryllo publica uma nova versão por dentro do CRM;
   - o tablet e o PC mostram "Nova versão disponível";
   - a pessoa atualiza com um clique, também por dentro do CRM.

## Etapa 1: versão única
- A versão oficial é a do `package.json` (ex.: `1.0.0`).
- No Android, `android/app/build.gradle` lê essa versão do `package.json`:
  - `versionName` = `"1.0.0"`;
  - `versionCode` calculado, `major*10000 + minor*100 + patch`.
- Exponha a versão para o front com `define: { __APP_VERSION__: JSON.stringify(pkg.version) }` no `vite.config.ts` e mostre essa versão em Ajustes → Aplicativo.
- Crie o script `npm run version:bump -- patch|minor|major`, que atualiza o `package.json`.

## Etapa 2: APK assinado (Android)
1. Confira se a máquina tem JDK 17 e Android SDK (o Android Studio instala os dois). Se faltar algo, diga exatamente o que instalar e onde, e espere eu confirmar.
2. Crie um keystore de release com `keytool` (alias `codelabs`). Grave em `android/keystore.properties`:
   - `storeFile`;
   - `storePassword`;
   - `keyAlias`;
   - `keyPassword`.

   Me peça as senhas ou gere senhas fortes e me mostre uma vez para eu guardar.

   **Avise em destaque:** sem esse mesmo keystore, as próximas versões não instalam por cima.
3. Configure o `signingConfigs.release` lendo `keystore.properties`. Gere com `npm run apk:release`, que faz `npm run build && npx cap sync android && cd android && gradlew assembleRelease`.
4. Copie o resultado para `release/CodeLabs-CRM-<versão>.apk`.
5. Permissões no `AndroidManifest.xml`:
   - `INTERNET`;
   - `REQUEST_INSTALL_PACKAGES` (para instalar a atualização);
   - um `FileProvider` para abrir o APK baixado.

## Etapa 3: instalador do Windows
- Configure o `electron-builder` com `publish: { provider: 'generic', url: '<URL pública do bucket de releases>/windows' }`, para gerar `latest.yml` e o `.blockmap`.
- Crie o script `npm run dist` → `release/CodeLabs-CRM-Setup-<versão>.exe`.
- Ainda não temos certificado de assinatura de código. Deixe a configuração pronta para quando tivermos e avise que o Windows SmartScreen vai mostrar "Mais informações → Executar assim mesmo".

## Etapa 4: onde ficam as versões (Supabase)
Crie o arquivo `supabase-releases.sql`, para eu rodar no SQL Editor:
- Bucket de Storage `releases`, **público para leitura**. Os arquivos do app não têm segredos.
- Políticas do bucket:
  - só `is_owner()` pode enviar, trocar e apagar arquivos;
  - leitura pública. Se preferir leitura só para `is_staff()`, use URLs assinadas e explique por quê.
- Tabela `app_releases` com as colunas:
  - `id`;
  - `platform` (`'android'` ou `'windows'`);
  - `version` (texto semver) e `version_code` (int);
  - `file_path` (caminho no bucket) e `size_bytes`;
  - `notes` (o que mudou);
  - `mandatory` (bool);
  - `published_by` (uuid) e `created_at`.
- RLS da tabela `app_releases`:
  - `select` para `is_staff()`;
  - `insert`, `update` e `delete` só para `is_owner()`.
- Coloque `app_releases` na publicação `supabase_realtime`.
- O arquivo pode rodar de novo sem erro, no mesmo estilo do `supabase.sql`.

## Etapa 5: publicar versão por dentro do CRM (só o admin geral)
Nova tela **Atualizações** no menu, visível só para `owner`:
- Formulário com:
  - plataforma (Android, Windows ou as duas);
  - versão;
  - "O que mudou";
  - "Atualização obrigatória";
  - envio do arquivo (`.apk` para Android; `.exe` + `latest.yml` + `.blockmap` para Windows).
- Barra de progresso no envio para o Storage, usando a sessão do Muryllo. Nada de chave secreta.
- Valide se a versão é maior que a última publicada daquela plataforma.
- Histórico das versões publicadas, com data, tamanho, notas e botão para apagar.

## Etapa 6: avisar e atualizar (todos os usuários)
- Ao abrir o app, e a cada 30 minutos (ou via realtime em `app_releases`), compare a versão instalada com a última da plataforma.
- Se houver versão nova, mostre um aviso no topo do CRM no estilo atual: "Versão X disponível", com as notas e o botão **Atualizar agora**. Se for obrigatória, mostre um modal que não fecha.
- **Android (Capacitor):**
  - baixe o APK com `@capacitor/filesystem` (ou equivalente), mostrando o progresso;
  - abra o instalador com um plugin mantido de abrir arquivos ou instalar APK, via `FileProvider`;
  - se o Android pedir "instalar apps desconhecidos", explique na tela como liberar e volte para a instalação.
- **Windows (Electron):** use `electron-updater` com o provider `generic` apontando para o bucket.
  - Exponha no preload: `checkUpdate`, `downloadUpdate` (com progresso), `installUpdate` (`quitAndInstall`) e o evento `onUpdateStatus`.
  - O botão do aviso baixa e depois mostra **Reiniciar e instalar**.
- Em Ajustes → Aplicativo:
  - a versão atual;
  - o botão **Procurar atualização**;
  - a data da última verificação.

## Etapa 7: testes antes de entregar
- [ ] `npx tsc --noEmit` e `npm run build` sem erros.
- [ ] APK 1.0.0 gerado e assinado (`apksigner verify --print-certs`).
- [ ] Instalei a 1.0.0, publiquei a 1.0.1 pela tela Atualizações, o aviso apareceu e a 1.0.1 instalou por cima, sem perder o login.
- [ ] Mesmo teste no Windows com o `.exe`.
- [ ] Logado como `admin` (Davi) ou `member`: não vejo a tela Atualizações e não consigo enviar arquivo para o bucket (teste a política).
- [ ] Nenhuma chave secreta em `git grep -i "service_role\|sb_secret"`.

## Entrega
Me diga em poucas linhas:
- onde estão o `.apk` e o `.exe`;
- onde está o keystore e o que eu preciso guardar;
- como publicar uma nova versão, passo a passo, para eu repetir sempre.

Atualize o `README.md` com essa rotina.
