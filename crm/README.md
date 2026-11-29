# CodeLabs CRM

CRM interno da &lt;Code&gt; Labs. Cada pessoa entra com a própria conta `@codelabs.com`, e os dados ficam no banco da empresa (Supabase). Por isso aparecem iguais no PC (Windows) e no tablet (Android).

## O que tem

- **Login por pessoa** com saudação de bom dia, boa tarde ou boa noite.
- **Tasks**: só o admin geral cria e distribui as tasks. Cada pessoa marca as suas como feitas. O Início mostra:
  - o que foi feito e o que falta no dia;
  - a task mais difícil;
  - as atrasadas;
  - o andamento da equipe.
  
  Também dá para criar tasks que se repetem todo dia ou em dias úteis.
- **Leads**: os pedidos do site chegam sozinhos, e o WhatsApp vai chegar quando o gateway for ligado. Tem funil, notas e PDF.
- **Métricas do site**: visitas, cliques, conversão, nota de satisfação, erros, cliques de frustração e rolagem.
- **Simulação**: divisão do lucro entre os sócios, com modo apresentação. O "repasse da minha parte" só o admin geral vê.
- **Cofre de senhas**: tudo é criptografado no aparelho com a senha mestra. O banco só guarda texto embaralhado.
- **Equipe**: o admin geral cria contas, troca senhas, desativa pessoas e pode deixar uma conta visível só para ele.

## Papéis

| Papel | O que pode |
| --- | --- |
| Admin geral | Tudo: cria contas, distribui tasks, leads, métricas, simulação, cofre. |
| Admin | Leads, métricas, simulação e cofre. Conclui as tasks que receber, mas não distribui. |
| Colaborador | Só vê e conclui as próprias tasks. |

As permissões ficam no banco, por regras de segurança (RLS). Mesmo que alguém mexa no aplicativo, o banco não entrega o que a pessoa não pode ver.

## Primeira configuração (uma vez só)

1. Crie um projeto em [supabase.com](https://supabase.com).
2. Abra **SQL Editor**, cole todo o arquivo `supabase.sql` e clique em **Run**.
3. Em **Authentication → Sign In / Providers**, desligue **Allow new users to sign up**. As contas são criadas só pelo CRM.
4. Em **Authentication → Users → Add user → Create new user**:
   - e-mail `muryllo@codelabs.com`;
   - escolha uma senha;
   - marque **Auto Confirm User**.

   **O primeiro usuário vira o admin geral.**
5. Em **Project Settings → API**, copie a **Project URL** e a chave **anon public**.
6. Copie `.env.example` para `.env` e cole os dois valores. Assim o app já abre conectado. Se preferir, cole na tela de conexão que aparece na primeira vez.
7. Entre no CRM como Muryllo e crie as outras contas em **Equipe**: o Davi como **Admin** e quem mais precisar.

## Rodar no PC (desenvolvimento)

```bash
npm install
npm run app     # abre o CRM em modo de desenvolvimento
```

## Versão do aplicativo

A versão oficial é a do `package.json` (`"version": "2.0.0"`). Ela vale para tudo:

- aparece em **Ajustes → Aplicativo**;
- vira o `versionName` do Android, e o `versionCode` é calculado como `major*10000 + minor*100 + patch` (2.0.1 → 20001);
- vira a versão do instalador do Windows.

Para subir a versão: `npm run version:bump -- patch` (ou `minor`, ou `major`). O minor e o patch vão até 99.

## Instalador do Windows

```bash
npm run dist
```

Gera em `release/` o instalador e os 2 arquivos que o atualizador usa:

- `CodeLabs-CRM-Setup-<versão>.exe`;
- `CodeLabs-CRM-Setup-<versão>.exe.blockmap`;
- `latest.yml`.

O endereço de atualização sai do `VITE_SUPABASE_URL` do `.env` (bucket `releases`, pasta `windows/<versão>/`). A configuração fica em `electron-builder.config.cjs`.

**Ainda sem certificado de assinatura.** Na primeira instalação, o Windows SmartScreen mostra "O Windows protegeu o computador". Clique em **Mais informações → Executar assim mesmo**. Quando tivermos o certificado `.pfx`:

1. Antes do `npm run dist`, defina `CSC_LINK=C:\caminho\certificado.pfx` e `CSC_KEY_PASSWORD=<senha>`. Nunca grave a senha no repositório.
2. Em `electron-builder.config.cjs`, descomente o `publisherName` com o nome exato do titular do certificado.

## Tablet (APK Android)

### O que precisa na máquina (uma vez)

- **Android Studio**, que instala o Android SDK.
- **JDK 17**: o Gradle do Capacitor 6 não roda em Java 21 ou mais novo. Instale o "Eclipse Temurin 17 (LTS)", Windows x64 `.msi`, em <https://adoptium.net/temurin/releases/?version=17>. O script acha o JDK sozinho. Se instalou em outro lugar, defina `CRM_JAVA_HOME` com a pasta do JDK 17.

### Keystore (assinatura): leia com atenção

O APK é assinado com `android/codelabs-release.jks` (alias `codelabs`). As senhas ficam em `android/keystore.properties`. **Os dois arquivos estão no `.gitignore` e nunca vão para o git.**

> ⚠️ **Sem esse mesmo keystore e essas mesmas senhas, nenhuma versão nova instala por cima da que está no tablet.** A única saída seria desinstalar, e o tablet perderia o login. Guarde uma cópia do `.jks` e das senhas fora deste PC: num gerenciador de senhas e num pendrive ou drive da empresa.

### Gerar o APK

```bash
npm run apk:release
```

O script faz o build, roda o `cap sync`, roda o `gradlew assembleRelease` e confere a assinatura com o `apksigner`. O resultado fica em `release/CodeLabs-CRM-<versão>.apk`.

**Primeira instalação no tablet:** passe o `.apk` para o tablet (cabo, Drive ou WhatsApp) e toque nele. O Android pede para liberar "Instalar apps desconhecidos" para o app que abriu o arquivo. Libere e instale. As próximas versões chegam pelo próprio CRM.

> O APK antigo, feito pelo Android Studio (versão 1.0), foi assinado com a chave de debug. Para trocar para o de release, desinstale a 1.0 uma vez. Depois disso, as atualizações instalam por cima.

## Atualizações pelo CRM

### Primeira vez (só uma vez)

1. No Supabase, abra **SQL Editor**, cole todo o arquivo `supabase-releases.sql` e clique em **Run**. Ele cria:
   - o bucket `releases`, público para leitura e com envio só do admin geral;
   - a tabela `app_releases`;
   - as regras de acesso e o tempo real.
2. Instale nos aparelhos a versão que já tem o atualizador (2.0.0 ou mais nova).

### Rotina para publicar uma versão nova (sempre igual)

1. `npm run version:bump -- patch`: sobe a versão, por exemplo de 2.0.0 para 2.0.1.
2. Gere os arquivos:
   - **Android:** `npm run apk:release` → `release/CodeLabs-CRM-2.0.1.apk`;
   - **Windows:** `npm run dist` → o `.exe`, o `.exe.blockmap` e o `latest.yml` em `release/`.
3. Abra o CRM como admin geral → **Atualizações**:
   - escolha a plataforma;
   - digite a versão (o botão "Usar 2.0.1" preenche);
   - escreva "O que mudou";
   - marque **Atualização obrigatória** se ninguém puder ficar na versão antiga;
   - escolha os arquivos (no Windows, selecione os 3 juntos);
   - clique em **Publicar versão**.
4. Pronto. Em segundos, o tablet e o PC mostram "Versão 2.0.1 disponível". Quem estava com o app fechado vê o aviso ao abrir.

O CRM confere sozinho se:

- a versão é maior que a última publicada daquela plataforma (o banco também confere);
- os arquivos são da mesma versão que você digitou.

O histórico mostra data, tamanho e notas, e tem o botão para apagar uma versão.

### O que cada pessoa vê

- Uma faixa no topo do CRM: "Versão X disponível", com o botão **Atualizar agora**. Se a versão for obrigatória, aparece uma janela que não fecha.
- **Tablet:** o app baixa o APK, mostrando o progresso, e abre o instalador do Android. Na primeira vez, o Android pede para liberar "Instalar apps desconhecidos" para o CodeLabs CRM. A tela explica como fazer, e a instalação continua quando a pessoa volta para o CRM.
- **PC:** o app baixa a atualização e mostra **Reiniciar e instalar**.
- O login e os dados continuam depois da atualização.
- Em **Ajustes → Aplicativo** aparecem a versão atual, o botão **Procurar atualização** e a data da última verificação. O CRM também procura sozinho ao abrir, a cada 30 minutos e na hora em que uma versão é publicada.

### Limite de tamanho (plano Free do Supabase)

O plano Free aceita **no máximo 50 MB por arquivo** no Storage:

- o APK (cerca de 10 MB) passa;
- o instalador do Windows (cerca de 80 MB) **não passa**, e o envio é recusado.

Enquanto o projeto estiver no Free:

- o tablet se atualiza normalmente pelo CRM;
- no PC, instale o `.exe` novo à mão. Ele instala por cima e mantém o login.

Para ligar a atualização do Windows pelo CRM, passe o projeto para o **Pro** e, em **Storage → Settings**, aumente o **Upload file size limit** para 300 MB.

## Ligar o site ao CRM

Em **Ajustes → Site e pixel** tem o código pronto para colar em `src/site/config.ts` do site. O pixel respeita o aviso de cookies: visitas, cliques, rolagem e erros só contam com o consentimento de estatísticas. A nota de satisfação é anônima e dada pela própria pessoa.

## WhatsApp

Está aguardando o número da empresa. Quando tiver o número, ligamos o gateway, que pode ser a API oficial da Meta, a Z-API ou a Evolution API. A partir daí, cada conversa nova vira um lead com origem "WhatsApp".

## Cofre: cuidado com a senha mestra

Ela não fica guardada em lugar nenhum. Se for esquecida, ninguém consegue abrir o que foi guardado. Anote num lugar seguro, fora do computador.

## Versão 3: reuniões, apresentação, financeiro, calendário, caixa de entrada

### Banco (rodar uma vez, nesta ordem, no SQL Editor do Supabase)
1. `supabase.sql` (já rodado)  2. `supabase-releases.sql` (já rodado)  3. **`supabase-v3.sql`** (novo; pode rodar de novo sem estragar nada).

Ele cria: vendas, lançamentos, pagamentos e despesas fixas; reuniões e calendário (um evento só, ligado à reunião, ao retorno e à conta); simulações de CRM e versões de apresentação (o banco recusa custo/margem/notas internas na apresentação); mensagens e identidades de canal; avisos (caixa de entrada); lojas clientes, logins de lojista, veículos e o bucket público `veiculos`.

### Instagram Direct (API oficial da Meta, login do Instagram)
1. Conta do Instagram profissional. App na Meta com o produto Instagram e as permissões `instagram_business_basic` e `instagram_business_manage_messages`.
2. Segredos no Supabase (nunca no app):
   ```
   supabase secrets set IG_APP_SECRET=... IG_VERIFY_TOKEN=uma-frase-sua IG_ACCESS_TOKEN=... IG_ACCOUNT_ID=... IG_GRAPH_VERSION=v25.0
   ```
3. Publicar as funções:
   ```
   supabase functions deploy instagram-webhook --no-verify-jwt
   supabase functions deploy instagram-send
   ```
4. Na Meta: webhook = `https://SEU-PROJETO.supabase.co/functions/v1/instagram-webhook`, token de verificação = `IG_VERIFY_TOKEN`, assinar o campo `messages`.
5. Para responder clientes que não são da equipe do app, a Meta pede a análise do app (acesso avançado).

Regras: a assinatura `X-Hub-Signature-256` é conferida em todo evento; mensagens repetidas são ignoradas pelo id da Meta; contato novo que escreve vira lead (origem instagram); a resposta só sai quando alguém clica em Enviar e só dentro da janela de 24 h.

## WhatsApp no CRM (Evolution API ou Z-API)

Número da empresa: **(19) 99595-2224** (WhatsApp Business). Gateway não oficial: funciona lendo o QR code, como o WhatsApp Web. Evite mandar mensagens em massa para quem não conhece a empresa, para o número não ser bloqueado.

1. **Gateway**
   - *Evolution API* (grátis, precisa de um servidor seu): crie a instância `codelabs` e leia o QR code com o WhatsApp Business do celular.
   - *Z-API* (pago, já hospedado): crie a instância, leia o QR code e copie ID, token e Client-Token.
2. **Segredos no Supabase** (nunca no app):
   ```
   # comum
   supabase secrets set WA_PROVIDER=evolution WA_NUMBER=5519995952224 WA_WEBHOOK_TOKEN=uma-frase-longa-e-secreta
   # Evolution
   supabase secrets set EVO_URL=https://seu-servidor-evolution EVO_API_KEY=... EVO_INSTANCE=codelabs
   # ou Z-API (e WA_PROVIDER=zapi)
   supabase secrets set ZAPI_INSTANCE=... ZAPI_TOKEN=... ZAPI_CLIENT_TOKEN=...
   ```
3. **Publicar as funções**
   ```
   supabase functions deploy whatsapp-webhook --no-verify-jwt
   supabase functions deploy whatsapp-send
   ```
4. **Webhook no gateway**: `https://SEU-PROJETO.supabase.co/functions/v1/whatsapp-webhook?token=WA_WEBHOOK_TOKEN`
   - Evolution: eventos `MESSAGES_UPSERT`, `MESSAGES_UPDATE` e `SEND_MESSAGE`.
   - Z-API: "Ao receber" e "Status da mensagem".
5. Em **Ajustes**, o cartão WhatsApp deve mostrar "conectado".

Como funciona: quem escreve pela primeira vez vira lead (origem WhatsApp); se o número já está em um lead (com ou sem o 9), a conversa entra nele. Grupos são ignorados. Mensagens repetidas não duplicam. O que você manda pelo celular também aparece no CRM. A resposta só sai quando alguém clica em enviar.
