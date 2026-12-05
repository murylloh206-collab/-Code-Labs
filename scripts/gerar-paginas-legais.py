#!/usr/bin/env python3
"""Gera as páginas legais estáticas da <Code> Labs (public/<slug>/index.html)."""
import html, os, sys

OUT = sys.argv[1] if len(sys.argv) > 1 else "public"
SITE = 'https://startcodelabs.com'
EMAIL = 'contato.codelabs@gmail.com'
WA = 'https://wa.me/5519995952224'
WA_TXT = '(19) 99595-2224'
DATA = '5 de dezembro de 2026'

PAGES = [('privacidade', 'Privacidade'), ('termos', 'Termos de uso'), ('cookies', 'Cookies'), ('exclusao-de-dados', 'Exclusão de dados')]


def page(slug, title, desc, eyebrow, h1, lead, badge, tag, band, summary_title, summary, sections, cta_h, cta_p, extra_btn=''):
    toc = ''.join(f'<a href="#{s[0]}">{i + 1:02d}. {html.escape(s[1])}</a>' for i, s in enumerate(sections))
    secs = ''.join(
        f'<section class="sec rv" id="{sid}"><span class="n" aria-hidden="true">{i + 1:02d}</span><h2>{html.escape(t)}</h2>{body}</section>'
        for i, (sid, t, body) in enumerate(sections))
    band_items = ''.join(f'<span>{w}</span><span class="{"a" if i % 2 == 0 else "b"}">✳</span>' for i, w in enumerate(band * 2))
    nav = ''.join(f'<a class="nl" href="/{s}/"{" aria-current=page" if s == slug else ""}>{t}</a>' for s, t in PAGES)
    h1html = ''.join(f'<span class="d{i + 1}"{" style=color:#7e3bed" if i == len(h1) - 1 else ""}>{w}</span>' for i, w in enumerate(h1))
    sum_li = ''.join(f'<li>{x}</li>' for x in summary)
    return f'''<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(title)} — &lt;Code&gt; Labs</title>
<meta name="description" content="{html.escape(desc)}">
<meta name="theme-color" content="#f3efe9">
<link rel="canonical" href="{SITE}/{slug}/">
<meta property="og:title" content="{html.escape(title)} — &lt;Code&gt; Labs">
<meta property="og:description" content="{html.escape(desc)}">
<meta property="og:url" content="{SITE}/{slug}/">
<meta property="og:type" content="website">
<link rel="icon" href="/favicon.png" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="stylesheet" href="/legal/legal.css">
</head>
<body>
<div class="prog" aria-hidden="true"></div>
<a class="sr" href="#conteudo" style="position:absolute;left:-9999px">Pular para o conteúdo</a>
<header class="wrap top">
  <a class="brand" href="/" aria-label="Code Labs, voltar ao início"><span class="sym"><img src="/img/logo-violeta.png" alt=""></span><b class="wide">&lt;Code&gt; Labs</b></a>
  <nav class="navl" aria-label="Páginas legais">{nav}</nav>
  <a class="btn btn-o" href="/">← <span class="back-t">Voltar ao site</span></a>
</header>
<main id="conteudo">
<section class="wrap hero">
  <div>
    <div class="eb d1">{eyebrow}</div>
    <h1 class="big wide">{h1html}</h1>
    <p class="lead u1">{lead}</p>
    <div class="meta u2"><span class="pill"><i></i>Atualizada em {DATA}</span><span class="pill l">Feita em português claro, sem juridiquês</span></div>
  </div>
  <div class="hv" aria-hidden="true">
    <div class="r1"><div class="spin"></div></div>
    <div class="r2"><div class="spin2"></div></div>
    <div class="badge flt"><img src="/img/logo-violeta.png" alt=""></div>
    <span class="star tw">✳</span>
    <span class="tag">{tag}</span>
  </div>
</section>
<div class="band" aria-hidden="true"><div class="marq wide">{band_items}</div></div>
<div class="wrap body">
  <nav class="toc" aria-label="Nesta página"><b>NESTA PÁGINA</b>{toc}</nav>
  <div>
    <div class="sum rv"><span class="spin" aria-hidden="true"></span><small>RESUMO EM 30 SEGUNDOS</small><h2 class="wide">{summary_title}</h2><ul>{sum_li}</ul></div>
    {secs}
    <div class="cta rv"><span class="tw" aria-hidden="true">✦</span><div><div class="h">{cta_h}</div><p>{cta_p}</p></div><div class="acts">{extra_btn}<a class="btn btn-v ping" href="mailto:{EMAIL}">{EMAIL}</a><a class="btn btn-w" href="{WA}" target="_blank" rel="noopener">WhatsApp</a></div></div>
  </div>
</div>
</main>
<footer class="wrap ft">
  <div class="row">
    <a class="brand" href="/"><span class="sym"><img src="/img/logo-violeta.png" alt=""></span><b class="wide" style="font-size:16px">&lt;Code&gt; Labs</b></a>
    <nav aria-label="Rodapé"><a class="nl" href="/">Início</a><a class="nl" href="/#/portfolio">Portfólio</a>{nav}</nav>
  </div>
  <div class="low"><span>© <span id="ano">2026</span> &lt;Code&gt; Labs · Divinolândia, SP</span><span>Ideia <span style="color:#7e3bed">•</span> Código <span style="color:#7e3bed">•</span> Resultado</span></div>
  <div class="pw"><img src="/img/powered-by.jpg" alt="Powered By Code Labs"></div>
</footer>
<script src="/legal/legal.js" defer></script>
</body>
</html>
'''


def ul(*items):
    return '<ul>' + ''.join(f'<li>{x}</li>' for x in items) + '</ul>'


def p(*ps):
    return ''.join(f'<p>{x}</p>' for x in ps)


CONTATO = f'<a href="mailto:{EMAIL}">{EMAIL}</a> ou WhatsApp <a href="{WA}" target="_blank" rel="noopener">{WA_TXT}</a>'

# ------------------------------------------------------------------ PRIVACIDADE
privacidade = page(
    'privacidade', 'Política de Privacidade',
    'Como a Code Labs coleta, usa, guarda e protege os seus dados pessoais, de acordo com a LGPD.',
    'POLÍTICA DE PRIVACIDADE · LGPD', ['SEUS DADOS,', 'COM', 'CUIDADO.'],
    'Aqui explicamos, sem rodeio, quais dados a &lt;Code&gt; Labs recebe quando você usa o site, pede um orçamento ou fala com a gente pelo WhatsApp, para que usamos e como você controla tudo isso.',
    '&lt;C&gt;', 'Lei nº 13.709/2018 (LGPD)',
    ['PRIVACIDADE', 'TRANSPARÊNCIA', 'SEUS DIREITOS', 'LGPD', 'SEGURANÇA'],
    'O que você precisa saber',
    ['Só pedimos o que é preciso para te atender e montar a sua proposta.',
     'Não vendemos nem alugamos os seus dados para ninguém.',
     'Contagem de visitas só acontece se você aceitar os cookies de estatísticas.',
     f'Você pode pedir para ver, corrigir ou apagar seus dados quando quiser: <a style="color:#c6ff34" href="/exclusao-de-dados/">veja como</a>.'],
    [
        ('quem', 'Quem somos', p(
            'A <strong>&lt;Code&gt; Labs</strong> é um estúdio de software de Divinolândia (SP) que cria sites, cardápios e lojas online, sistemas de gestão (CRM) e automações.',
            'Para os dados tratados no site <strong>startcodelabs.com</strong>, nos nossos canais de atendimento e no nosso sistema de atendimento, a &lt;Code&gt; Labs é a <strong>controladora</strong>, ou seja, quem decide como e para que eles são usados.',
            f'Fale com a gente sobre privacidade: {CONTATO}.')),
        ('coleta', 'Quais dados coletamos',
            '<h3>Quando você pede um orçamento, faz o quiz ou monta uma prévia no Estúdio</h3>'
            + ul('Nome e nome do seu negócio;', 'o serviço que você procura e o que você escreveu sobre a sua necessidade;', 'escolhas feitas na prévia (tipo de negócio, cores, partes do site);', 'WhatsApp, quando você informa.')
            + '<h3>Quando você conversa com a gente pelo WhatsApp</h3>'
            + ul('Seu número e o nome do seu perfil no WhatsApp;', 'as mensagens trocadas, com data e hora, e a confirmação de entrega e leitura;', 'fotos, áudios ou arquivos aparecem para nós só como aviso (ex.: “foto”) no nosso sistema, a menos que sejam necessários para o seu projeto.')
            + '<h3>Quando você navega no site</h3>'
            + ul('<strong>Sempre:</strong> a sua escolha sobre cookies, guardada no seu próprio navegador;',
                 '<strong>Só se você aceitar cookies de estatísticas:</strong> páginas vistas e cliques, ligados a um código aleatório que vale só para aquela aba. Esse contador não guarda nome, e-mail nem endereço IP;',
                 '<strong>Registros técnicos da hospedagem</strong> (como endereço IP, data e hora de acesso), que o provedor do site mantém por segurança.')),
        ('uso', 'Para que usamos', ul(
            'Responder o seu contato e o seu pedido de orçamento;',
            'entender a sua necessidade e preparar a proposta;',
            'prestar o serviço contratado, dar suporte e avisar sobre o andamento do projeto;',
            'organizar o atendimento no nosso CRM (por exemplo: saber se a conversa é um pedido de orçamento ou de suporte e quem precisa de retorno);',
            'entender, de forma agregada, quais páginas do site funcionam melhor (somente com o seu consentimento);',
            'cumprir obrigações legais e nos defender em caso de disputa.')
            + p('<strong>Não</strong> usamos os seus dados para decisões automáticas que afetem você sem participação de uma pessoa da equipe. A organização automática das conversas serve só para a equipe priorizar o atendimento.')),
        ('bases', 'Por que podemos usar (bases legais)', ul(
            '<strong>Pedido seu e preparação de contrato</strong> (art. 7º, V, da LGPD): orçamento, proposta e conversas sobre o projeto;',
            '<strong>Execução de contrato</strong> (art. 7º, V): quando você vira cliente;',
            '<strong>Consentimento</strong> (art. 7º, I): cookies de estatísticas e qualquer outro uso opcional. Você pode retirar quando quiser;',
            '<strong>Legítimo interesse</strong> (art. 7º, IX): segurança do site e organização do atendimento, sempre de forma compatível com o que você espera;',
            '<strong>Obrigação legal</strong> (art. 7º, II): guarda de registros exigida por lei, como o Marco Civil da Internet.')),
        ('compartilha', 'Com quem compartilhamos', p('Não vendemos dados. Compartilhamos apenas com empresas que nos ajudam a funcionar, e só o necessário:')
            + ul('<strong>Supabase</strong>: banco de dados e servidor do nosso sistema de atendimento (CRM), onde ficam pedidos de orçamento e conversas;',
                 '<strong>Meta (WhatsApp Business Platform)</strong>: entrega das mensagens de WhatsApp entre você e a &lt;Code&gt; Labs;',
                 '<strong>Provedor de hospedagem do site</strong>: para o site ficar no ar;',
                 '<strong>Google Fonts</strong>: entrega a fonte do site; o seu navegador se conecta ao Google para baixá-la;',
                 '<strong>Autoridades</strong>: quando a lei ou uma ordem judicial exigir.')
            + p('Alguns desses fornecedores guardam dados em servidores fora do Brasil. Nesses casos, a transferência segue o art. 33 da LGPD, com fornecedores que adotam garantias contratuais e de segurança.')),
        ('guarda', 'Por quanto tempo guardamos', ul(
            'Pedidos de orçamento e conversas: pelo tempo necessário para o atendimento e a negociação. Se o projeto não seguir em frente, apagamos ou anonimizamos quando não houver mais motivo para guardar;',
            'dados de clientes: durante o contrato e, depois, pelo prazo exigido por lei (por exemplo, obrigações fiscais) ou para exercício de direitos;',
            'a sua escolha de cookies: no seu navegador, até você mudar ou limpar os dados do navegador;',
            'registros técnicos de acesso: pelo prazo exigido pelo Marco Civil da Internet.')),
        ('direitos', 'Seus direitos', p('Pela LGPD (art. 18), você pode pedir a qualquer momento:')
            + ul('confirmação de que tratamos seus dados e acesso a eles;', 'correção de dados incompletos ou errados;', 'anonimização, bloqueio ou eliminação de dados desnecessários;', 'portabilidade;', 'eliminação dos dados tratados com consentimento;', 'informação sobre com quem compartilhamos;', 'revogação do consentimento.')
            + p(f'Para pedir, use {CONTATO}. Respondemos em até <strong>15 dias</strong>. Podemos pedir uma confirmação simples para ter certeza de que é você.',
                'Você também pode reclamar na Autoridade Nacional de Proteção de Dados (ANPD), em <a href="https://www.gov.br/anpd" target="_blank" rel="noopener">gov.br/anpd</a>.')),
        ('seguranca', 'Como protegemos', ul(
            'conexão criptografada (HTTPS) no site e no sistema;',
            'acesso ao sistema de atendimento só para a equipe, com login individual;',
            'regras no banco de dados que impedem o site de ler o que foi enviado: ele só consegue registrar pedidos;',
            'as chaves de acesso ao WhatsApp ficam só no servidor, nunca no site ou no aplicativo.')
            + p('Nenhum sistema é 100% invulnerável. Se acontecer um incidente que possa causar risco relevante a você, avisaremos você e a ANPD, como manda a lei.')),
        ('menores', 'Crianças e adolescentes', p('O site e os nossos serviços são voltados a negócios e a pessoas adultas. Se você é responsável por um menor e acredita que ele nos enviou dados, fale com a gente para apagarmos.')),
        ('mudancas', 'Mudanças nesta política', p(f'Podemos atualizar esta política quando o site ou os serviços mudarem. A data no topo da página sempre mostra a versão em vigor. Mudanças importantes serão avisadas no site.')),
    ],
    'Ficou alguma <span>dúvida</span>?', 'Fale com a gente sobre os seus dados. Respondemos em até 15 dias.')

# ------------------------------------------------------------------ TERMOS
termos = page(
    'termos', 'Termos de Uso',
    'Regras de uso do site da Code Labs, do Estúdio de prévias e dos pedidos de orçamento.',
    'TERMOS DE USO', ['REGRAS', 'CLARAS,', 'SEM LETRA MIÚDA.'],
    'Estes termos valem para quem usa o site startcodelabs.com, monta uma prévia no Estúdio ou pede um orçamento. Ao usar o site, você concorda com eles.',
    '§', 'Válidos para todo o site',
    ['TERMOS DE USO', 'COMBINADO É COMBINADO', 'POR ESCRITO', 'SEM SURPRESA'],
    'O essencial',
    ['O site é gratuito e serve para conhecer a &lt;Code&gt; Labs e pedir orçamento.',
     'A prévia do Estúdio é uma ilustração, não um site pronto nem uma proposta.',
     'Preço, prazo e escopo valem só quando estão na proposta ou contrato por escrito.',
     'Os projetos do portfólio aparecem com autorização dos clientes.'],
    [
        ('uso', 'Uso do site', p('Você pode navegar, ver o portfólio, usar o Estúdio e pedir orçamento sem pagar nada. Pedimos que você:')
            + ul('use o site de forma lícita e informe dados verdadeiros nos formulários;', 'não tente invadir, sobrecarregar ou copiar o site de forma automatizada;', 'não envie conteúdo ofensivo, ilegal ou que viole direitos de terceiros.')),
        ('estudio', 'Estúdio e prévias', p('A prévia do Estúdio mostra como o site do seu negócio <strong>poderia</strong> ficar, a partir das suas escolhas. Ela é uma demonstração: o layout final, os recursos e o conteúdo são definidos na proposta.',
            'Nomes, logos e imagens que você colocar na prévia continuam sendo seus. Usamos esse material só para te mostrar a prévia e preparar o orçamento.')),
        ('orcamentos', 'Orçamentos, propostas e contratos', p('O pedido de orçamento não gera compromisso para nenhum dos lados. Depois da conversa, enviamos uma proposta por escrito com o que está incluído, o valor e o prazo.',
            'As condições do projeto (escopo, pagamento, prazos, suporte, garantia e direitos sobre o código) valem conforme a proposta aceita e o contrato. Se algo destes termos for diferente do contrato, vale o contrato.')),
        ('conteudo', 'Conteúdo e marca', p('Textos, imagens, a marca &lt;Code&gt; Labs, o símbolo &lt;C&gt; e o código do site pertencem à &lt;Code&gt; Labs ou são usados com autorização. Não é permitido copiar ou reutilizar sem permissão.',
            'Os projetos do portfólio pertencem aos respectivos clientes e aparecem com autorização. Algumas telas são demonstrações e estão identificadas assim.')),
        ('whatsapp', 'Atendimento pelo WhatsApp', p('Quando você fala com a gente pelo WhatsApp, as mensagens ficam registradas no nosso sistema de atendimento para que qualquer pessoa da equipe consiga continuar a conversa. Seguimos as regras da Meta para o WhatsApp Business: não enviamos propaganda em massa e você pode pedir para parar de receber mensagens a qualquer momento, respondendo “parar”.',
            'Veja como tratamos esses dados na <a href="/privacidade/">Política de Privacidade</a>.')),
        ('links', 'Links para outros sites', p('O site pode ter links para outros serviços, como WhatsApp, Instagram ou sites de clientes. Eles têm regras próprias, e não respondemos pelo conteúdo deles.')),
        ('responsabilidade', 'Disponibilidade e responsabilidade', p('Trabalhamos para o site ficar sempre no ar e com informações corretas, mas ele pode sair do ar para manutenção ou por falhas de terceiros. Informações gerais do site não substituem a proposta para o seu caso.',
            'Nada nestes termos limita os direitos que você tem pelo Código de Defesa do Consumidor, quando ele se aplica.')),
        ('lei', 'Lei e foro', p('Estes termos seguem as leis do Brasil. Eventuais disputas serão resolvidas no foro da comarca da sede da &lt;Code&gt; Labs, no Estado de São Paulo, ressalvado o direito do consumidor de escolher o foro do seu domicílio.')),
        ('mudancas', 'Mudanças nos termos', p('Podemos atualizar estes termos. A versão em vigor é sempre a publicada nesta página, com a data no topo.')),
    ],
    'Quer combinar algo <span>por escrito</span>?', 'Peça a sua proposta. Ela mostra exatamente o que está incluído.')

# ------------------------------------------------------------------ COOKIES
cookies = page(
    'cookies', 'Política de Cookies',
    'Quais cookies e armazenamentos o site da Code Labs usa e como mudar as suas escolhas.',
    'COOKIES', ['POUCOS', 'COOKIES.', 'VOCÊ ESCOLHE.'],
    'O site usa o mínimo de armazenamento no seu navegador. O que é opcional só liga se você autorizar, e você pode mudar de ideia quando quiser.',
    '✳', 'Desligados até você escolher',
    ['COOKIES', 'SÓ O NECESSÁRIO', 'SUA ESCOLHA', 'SEM RASTREIO ESCONDIDO'],
    'Em poucas palavras',
    ['Os essenciais só guardam a sua escolha sobre cookies.',
     'Estatísticas (páginas vistas e cliques) só com o seu “sim”.',
     'Hoje não usamos cookies de publicidade.',
     'Mude as escolhas a qualquer momento pelo botão abaixo ou pelo link “Cookies” no rodapé.'],
    [
        ('oque', 'O que são cookies', p('Cookies e armazenamentos locais são pequenos registros que o site guarda no seu navegador para lembrar escolhas ou contar visitas. Eles ficam no seu aparelho e você pode apagá-los nas configurações do navegador.')),
        ('quais', 'Quais usamos',
            '<table class="tbl"><thead><tr><th>Categoria</th><th>Nome</th><th>Para que serve</th><th>Duração</th></tr></thead><tbody>'
            '<tr><td><strong>Essencial</strong><br>sempre ativo</td><td><code>codelabs_lgpd_consent_v2</code></td><td>Guarda a sua escolha atual sobre cookies.</td><td>Até você mudar ou limpar o navegador</td></tr>'
            '<tr><td><strong>Essencial</strong><br>sempre ativo</td><td><code>codelabs_lgpd_audit_logs_v2</code></td><td>Histórico das suas escolhas (data, versão da política e categorias), para comprovar o consentimento.</td><td>Até você limpar o navegador</td></tr>'
            '<tr><td><strong>Essencial</strong><br>só se você usar</td><td><code>codelabs_lgpd_dsar_requests_v2</code></td><td>Comprovante dos pedidos sobre seus dados feitos pela central de privacidade do site.</td><td>Até você limpar o navegador</td></tr>'
            '<tr><td><strong>Essencial</strong><br>sempre ativo</td><td><code>codelabs_consent_status</code></td><td>Cookie com o resumo da sua escolha, para o site respeitá-la desde o carregamento.</td><td>12 meses</td></tr>'
            '<tr><td><strong>Estatísticas</strong><br>só com o seu “sim”</td><td><code>cl_sid</code></td><td>Código aleatório da visita, usado pelo nosso contador próprio de páginas vistas e cliques. Não guarda nome, e-mail ou IP.</td><td>Até fechar a aba</td></tr>'
            '<tr><td><strong>Funcionais</strong></td><td>—</td><td>Não usamos no momento.</td><td>—</td></tr>'
            '<tr><td><strong>Publicidade</strong></td><td>—</td><td>Não usamos no momento.</td><td>—</td></tr>'
            '</tbody></table>'
            + p('Se um dia passarmos a usar cookies funcionais ou de publicidade, eles continuarão desligados até você autorizar, e esta página será atualizada.')),
        ('terceiros', 'Serviços de terceiros', p('Para mostrar a fonte do site, o seu navegador baixa arquivos do <strong>Google Fonts</strong>. Ao clicar no botão do WhatsApp ou em links externos, você passa a seguir as regras desses serviços.')),
        ('escolhas', 'Como mudar as suas escolhas', p('Clique em <strong>Alterar minhas escolhas</strong> aqui embaixo ou no link <strong>Cookies</strong> no rodapé do site. Você também pode apagar os dados do site nas configurações do navegador: na próxima visita, perguntamos de novo.')),
        ('mais', 'Mais sobre os seus dados', p('Cookies são só uma parte. Veja tudo na <a href="/privacidade/">Política de Privacidade</a> e, para pedir a exclusão dos seus dados, a página <a href="/exclusao-de-dados/">Exclusão de dados</a>.')),
    ],
    'Quer mudar as <span>suas escolhas</span>?', 'Abra o painel de cookies no site e escolha o que fica ligado.',
    extra_btn='<a class="btn btn-l" href="/#cookies">Alterar minhas escolhas</a>')

# ------------------------------------------------------------------ EXCLUSÃO
exclusao = page(
    'exclusao-de-dados', 'Exclusão de dados',
    'Como pedir para a Code Labs apagar os seus dados pessoais, inclusive conversas do WhatsApp.',
    'EXCLUSÃO DE DADOS', ['PEDIU,', 'A GENTE', 'APAGA.'],
    'Você pode pedir a exclusão dos seus dados pessoais a qualquer momento: pedidos de orçamento, cadastro no nosso sistema e conversas do WhatsApp com a &lt;Code&gt; Labs.',
    '⌫', 'Resposta em até 15 dias',
    ['EXCLUSÃO DE DADOS', 'SEUS DIREITOS', 'SIMPLES E RÁPIDO', 'LGPD'],
    'Como funciona',
    ['Mande o pedido por e-mail ou WhatsApp.',
     'Confirmamos que é você, sem burocracia.',
     'Apagamos e avisamos em até 15 dias.',
     'Só guardamos o que a lei obriga, e explicamos o motivo.'],
    [
        ('pedir', 'Como pedir',
            '<div class="steps"><div><b>01</b><span>Envie <strong>“Quero apagar meus dados”</strong> para ' + f'<a href="mailto:{EMAIL}?subject=Exclus%C3%A3o%20de%20dados">{EMAIL}</a>' + f' ou pelo WhatsApp <a href="{WA}?text=Quero%20apagar%20meus%20dados" target="_blank" rel="noopener">{WA_TXT}</a>.</span></div>'
            '<div><b>02</b><span>Informe o nome e o número ou e-mail que você usou com a gente, para encontrarmos os seus dados.</span></div>'
            '<div><b>03</b><span>Confirmamos a exclusão em até <strong>15 dias</strong>, com o número do seu pedido.</span></div></div>'
            + p('Vale para tudo o que você mandou pelo site e para as conversas com a gente no WhatsApp.')),
        ('apaga', 'O que é apagado', ul(
            'pedidos de orçamento, respostas do quiz e prévias do Estúdio ligadas a você;',
            'o seu cadastro como contato ou lead no nosso sistema de atendimento;',
            'as conversas de WhatsApp guardadas no nosso sistema;',
            'qualquer outro dado pessoal que não tenhamos obrigação de guardar.')),
        ('fica', 'O que pode ficar guardado', p('Alguns dados precisam ser mantidos por lei mesmo depois do pedido, como documentos fiscais de serviços contratados ou registros de acesso exigidos pelo Marco Civil da Internet. Nesses casos, eles ficam bloqueados, usados só para essa finalidade, e apagados quando o prazo terminar. Sempre avisamos quando isso acontecer.')
            + '<div class="note"><strong>Importante:</strong> as mensagens que ficam no <strong>seu</strong> celular e os dados que a Meta guarda na sua conta do WhatsApp são controlados por você e pela Meta. Para apagá-los, use as opções do próprio aplicativo.</div>'),
        ('navegador', 'Dados no seu navegador', p('A sua escolha de cookies fica guardada no seu próprio navegador. Para apagá-la, limpe os dados do site startcodelabs.com nas configurações do navegador. Saiba mais na página de <a href="/cookies/">Cookies</a>.')),
        ('outros', 'Outros pedidos', p('Além da exclusão, você pode pedir acesso, correção, portabilidade ou informações sobre com quem compartilhamos seus dados. Veja todos os seus direitos na <a href="/privacidade/#direitos">Política de Privacidade</a>.')),
    ],
    'Quer apagar os seus <span>dados</span>?', 'Mande uma mensagem. A gente cuida do resto e confirma por escrito.')

for slug, content in [('privacidade', privacidade), ('termos', termos), ('cookies', cookies), ('exclusao-de-dados', exclusao)]:
    os.makedirs(os.path.join(OUT, slug), exist_ok=True)
    with open(os.path.join(OUT, slug, 'index.html'), 'w', encoding='utf-8') as f:
        f.write(content)
print('ok')
