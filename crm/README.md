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

## WhatsApp pela API oficial da Meta (Cloud API) — recomendado

Sem servidor próprio e sem QR code: a Meta entrega as mensagens direto na função do Supabase.

1. **No painel da Meta** (developers.facebook.com → seu app → WhatsApp → Configuração da API), anote o **ID do número de telefone**.
2. **Token permanente**: em business.facebook.com → Configurações do negócio → Usuários do sistema, crie um usuário (Admin), adicione o app e o número, e gere um token com `whatsapp_business_messaging` e `whatsapp_business_management` (validade: nunca). O token temporário do painel vence em 24 h.
3. **Chave secreta do app**: Configurações do app → Básico → Chave secreta do app.
4. **Segredos no Supabase**:
   ```
   npx supabase secrets set WA_PROVIDER=meta WA_NUMBER=5519995952224 WA_WEBHOOK_TOKEN=uma-frase-sem-espacos
   npx supabase secrets set META_WA_TOKEN=token-permanente META_WA_PHONE_ID=id-do-numero META_APP_SECRET=chave-secreta-do-app
   # opcional: modelo padrão para quem não escreveu nas últimas 24 h
   npx supabase secrets set META_WA_TEMPLATE=nome_do_modelo META_WA_TEMPLATE_LANG=pt_BR
   ```
5. **Publicar**: `npx supabase functions deploy whatsapp-webhook --no-verify-jwt` e `npx supabase functions deploy whatsapp-send`.
6. **Webhook na Meta** (WhatsApp → Configuração): URL de callback `https://SEU-PROJETO.supabase.co/functions/v1/whatsapp-webhook` (sem `?token`), token de verificação = `WA_WEBHOOK_TOKEN`. Clique em **Verificar e salvar** e assine o campo **messages** (e **smb_message_echoes**, se o número também fica no app WhatsApp Business).
7. Deixe o app no modo **Ativo** (Live). Se as mensagens não chegarem, ligue o app à conta do WhatsApp: `POST https://graph.facebook.com/v25.0/ID_DA_CONTA_WHATSAPP/subscribed_apps` com o token.

Regras da API oficial que o CRM já segue:
- Responder é livre por **24 h** depois da última mensagem do cliente. Fora disso (ou para quem nunca escreveu), a conversa mostra o envio de **modelo aprovado** (o `hello_world` vem pronto, em inglês; crie os seus no Gerenciador do WhatsApp).
- A Meta não deixa importar contatos nem conversas antigas: elas aparecem a partir das próximas mensagens.
- Celular com o 9 ou sem o 9 cai na mesma conversa.

### Fotos, áudios, vídeos e PDF (v6)

1. No Supabase, SQL Editor: rode `supabase-v6-midia.sql` (cria as colunas e o bucket privado `wa-media`).
2. Publique de novo `whatsapp-webhook` (com `--no-verify-jwt`) e `whatsapp-send`.
3. **Receber**: foto, áudio, vídeo, documento e figurinha são baixados da Meta na hora e guardados no bucket (limite de 25 MB por arquivo recebido). Se o download falhar (ex.: token vencido), a mensagem aparece com o motivo e o botão **Tentar baixar** (a Meta guarda o arquivo por 30 dias).
4. **Enviar**: clipe ao lado da caixa de texto (ou arrastar o arquivo, ou colar uma imagem). O texto digitado vira a legenda. Aceita JPG/PNG (até 5 MB), MP4 (16 MB), áudio MP3, M4A, AAC, AMR e OGG (16 MB), e PDF, DOC(X), XLS(X), PPT(X) e TXT (até 50 MB). WebP, GIF e fotos grandes são convertidos para JPG no navegador. Áudio não leva legenda.
5. Só pela API oficial, e só dentro da janela de 24 h (igual ao texto). Os arquivos abrem por link temporário; o bucket não é público.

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
3. **Banco**: rode `supabase-v4-whatsapp.sql` no SQL Editor (depois do `supabase-v3.sql`).
4. **Publicar as funções**
   ```
   supabase functions deploy whatsapp-webhook --no-verify-jwt
   supabase functions deploy whatsapp-send
   supabase functions deploy whatsapp-sync
   ```
5. **Webhook no gateway**: `https://SEU-PROJETO.supabase.co/functions/v1/whatsapp-webhook?token=WA_WEBHOOK_TOKEN`
   - Evolution: eventos `MESSAGES_UPSERT`, `MESSAGES_UPDATE` e `SEND_MESSAGE`.
   - Z-API: "Ao receber" e "Status da mensagem".
6. Em **Ajustes**, o cartão WhatsApp deve mostrar "conectado".
7. Na aba **WhatsApp**, clique em **Sincronizar** para trazer todos os contatos e as últimas 60 mensagens de cada conversa.

Como funciona: todo contato aparece na aba **WhatsApp**, classificado por tipo (Novo cliente, Orçamento, Cliente ativo, Suporte, Fornecedor/parceiro, Outros) e interesse (Quente, Morno, Frio). Só vira lead sozinho quem é *Novo cliente* ou *Orçamento* (no histórico importado, só quem falou nos últimos 30 dias); os outros viram lead pelo botão **Virar lead**. O tipo pode ser trocado à mão e fica fixo. Se o número já está em um lead (com ou sem o 9), a conversa entra nele. Dá para responder qualquer contato e abrir **Nova conversa** com um número, tudo pelo número da empresa, sem o celular por perto (o WhatsApp desconecta aparelhos vinculados se o celular ficar uns 14 dias sem abrir o app). A Evolution do grupo de ofertas pode ser a mesma: o CRM ignora as outras instâncias. Grupos são ignorados. Mensagens repetidas não duplicam. O que você manda pelo celular também aparece no CRM. A resposta só sai quando alguém clica em enviar.

## Versão 5: leads para o dia a dia de vendas

### Ligar (uma vez)
1. No SQL Editor do Supabase, rode **`supabase-v5-leads.sql`** (depois do `supabase-v4-whatsapp.sql`; pode rodar de novo).
2. Publique as funções desta versão:
   ```
   supabase functions deploy whatsapp-webhook --no-verify-jwt
   supabase functions deploy whatsapp-sync
   supabase functions deploy whatsapp-send
   ```
3. Em **Ajustes → WhatsApp → Mensagens automáticas do WhatsApp Business**, cole a saudação e a mensagem de ausência do celular. Elas não contam como resposta da equipe.

### Onde fica cada coisa
- **Início → Aguardando nossa resposta**: quem escreveu algo que pede resposta depois da nossa última resposta de verdade, os mais antigos primeiro. **Responder agora** abre a conversa certa. Sai da lista quando a resposta é enviada com sucesso ou com **Marcar como resolvido**; volta se o cliente pedir resposta de novo. Ler a conversa e mensagem automática não tiram da lista.
- **Início → Leads em andamento** e **Leads**: foto do WhatsApp, nome, loja e telefone. Sem nome, o card mostra **Adicionar nome** (o nome salvo pela equipe vale em todo o CRM e não é trocado pela sincronização). Sem foto, iniciais da loja ou do nome; sem nada, avatar neutro.
- **Marcar como lead / Remover dos leads**: no card e na conversa (Leads) e no topo da conversa (WhatsApp). Remover guarda contato, conversa e anotações, e o lead não volta sozinho se mandar mensagem. Os removidos ficam em **Leads → Removidos**.
- **Temperatura** (Quente, Morno, Frio, Sem dados suficientes): lida na conversa, com o motivo ao lado. **Corrigir** fixa à mão; **Voltar ao automático** devolve para a leitura da conversa. Silêncio sozinho não esfria o lead.
- **Etapa**: muda sozinha só com ação registrada no CRM (ex.: **Documentos → Registrar envio ao cliente** numa proposta, ou a primeira resposta enviada pelo CRM leva de Novo para Conversando). O que a conversa indica aparece como **Sugestão** (Aceitar/Ignorar). Etapa escolhida à mão não muda sozinha.

Testes das regras: `node --test scripts/test-leads.mjs`.
