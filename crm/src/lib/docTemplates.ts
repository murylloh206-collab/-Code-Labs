import type { Block, DocData, DocKind, Lead, Section, Settings } from '../types';
import { brl, mesAno, uid } from './util';

export const DOC_KINDS: { id: DocKind; label: string; desc: string; icon: string; rotulo: string }[] = [
  { id: 'proposta', label: 'Proposta comercial', desc: 'Apresenta a solução, o investimento e os próximos passos para o cliente aprovar.', icon: 'file', rotulo: 'PROPOSTA COMERCIAL' },
  { id: 'plano', label: 'Plano de início', desc: 'Como o projeto começa: quem faz o quê, combinados e as próximas semanas.', icon: 'cal', rotulo: 'PLANO DE INÍCIO' },
  { id: 'contrato', label: 'Fechamento de contrato', desc: 'Termo de fechamento com partes, escopo, valores, prazos e assinaturas.', icon: 'lock', rotulo: 'FECHAMENTO DE CONTRATO' },
  { id: 'escopo', label: 'Escopo e entregáveis', desc: 'Lista clara do que será entregue, o que não entra e como será aceito.', icon: 'target', rotulo: 'ESCOPO E ENTREGÁVEIS' },
  { id: 'entrega', label: 'Termo de entrega e aceite', desc: 'Registra o que foi entregue, acessos e o aceite do cliente.', icon: 'check', rotulo: 'TERMO DE ENTREGA' },
  { id: 'relatorio', label: 'Relatório mensal', desc: 'Resultados do mês, o que foi feito e o que vem a seguir.', icon: 'chart', rotulo: 'RELATÓRIO MENSAL' },
];

/** Telas que pedimos para ilustrar cada documento. section = índice da seção onde a imagem entra. */
export const SLOTS: Record<DocKind, { label: string; section: number; caption: string }[]> = {
  proposta: [
    { label: 'Tela inicial do projeto (computador)', section: 1, caption: 'Tela inicial do projeto. Textos, cores e imagens são demonstrativos.' },
    { label: 'Versão no celular', section: 1, caption: 'O mesmo projeto no celular, com todos os recursos.' },
    { label: 'Tela de gestão ou painel (se houver)', section: 1, caption: 'Painel de gestão. Dados demonstrativos.' },
  ],
  plano: [{ label: 'Demonstração do projeto (opcional)', section: 0, caption: 'Demonstração do projeto que será apresentado ao cliente.' }],
  contrato: [],
  escopo: [{ label: 'Mapa das páginas ou telas previstas (opcional)', section: 0, caption: 'Páginas e telas previstas no projeto.' }],
  entrega: [
    { label: 'Projeto no ar (computador)', section: 0, caption: 'Projeto publicado.' },
    { label: 'Projeto no ar (celular)', section: 0, caption: 'Versão para celular.' },
  ],
  relatorio: [{ label: 'Gráfico ou tela de resultados', section: 0, caption: 'Resultados do período.' }],
};

type Ctx = { lead?: Lead; empresa: Settings['empresa']; valor: number; entrada: number; prazo: number };

const FEATURES: Record<string, string[]> = {
  'Site institucional': ['Páginas de apresentação, serviços, sobre e contato', 'Visual no padrão da sua marca, com logo e cores', 'Funciona bem no celular, tablet e computador', 'Botão de WhatsApp em destaque', 'Publicação em endereço próprio (domínio)'],
  'Landing page': ['Uma página focada em vender um produto ou campanha', 'Chamadas claras para o WhatsApp ou formulário', 'Perguntas frequentes e depoimentos', 'Carregamento rápido e visual impactante'],
  'Cardápio e delivery': ['Cardápio digital com fotos, preços e categorias', 'Carrinho de pedido que chega pronto no WhatsApp da loja', 'Atualização simples de preços e itens', 'Funciona no celular do cliente sem baixar nada'],
  'Loja online': ['Vitrine com categorias, tamanhos e cores', 'Sacola de compras e favoritos', 'Pedido finalizado pelo WhatsApp ou meio de pagamento', 'Cadastro simples de produtos'],
  'Sistema / CRM': ['Cadastro de clientes com histórico de cada um', 'Orçamentos e encomendas organizados em quadro', 'Painel com números do dia a dia', 'Acesso com senha para a equipe'],
  Automação: ['Mapeamento do processo que se repete hoje', 'Automação das etapas repetitivas', 'Avisos automáticos por WhatsApp ou e-mail', 'Treinamento rápido da equipe'],
};
const feats = (c: Ctx) => FEATURES[c.lead?.interesse || ''] || FEATURES['Site institucional'];
const solucao = (c: Ctx) => c.lead?.interesse || 'solução digital';
const ARTIGO: Record<string, string> = { 'Site institucional': 'um site institucional', 'Landing page': 'uma landing page', 'Cardápio e delivery': 'um cardápio digital com pedido por WhatsApp', 'Loja online': 'uma loja online', 'Sistema / CRM': 'um sistema de gestão (CRM)', Automação: 'uma automação sob medida' };
const comArtigo = (c: Ctx) => ARTIGO[c.lead?.interesse || ''] || 'uma solução digital';
const cli = (c: Ctx) => c.lead?.empresa || 'seu negócio';
const sec = (eyebrow: string, title: string, blocks: Block[]): Section => ({ id: uid(), eyebrow, title, blocks });

export function investBlocks(c: Ctx): Block[] {
  const ent = Math.round((c.valor * c.entrada) / 100);
  return [
    { t: 'p', text: `O investimento para ${cli(c)} está dividido de forma simples: uma parte para começar e outra na entrega.` },
    { t: 'table', head: ['Item', 'Valor'], rows: [[`Projeto: ${solucao(c)}`, brl(c.valor)], [`Entrada para começar (${c.entrada}%)`, brl(ent)], [`Na entrega (${100 - c.entrada}%)`, brl(c.valor - ent)], ['Prazo de entrega', `${c.prazo} dias após o início`]], widths: [68, 32] },
    { t: 'callout', tone: 'cinza', text: 'Pagamento por Pix. Alterações pedidas depois da aprovação do layout podem ter custo à parte, sempre combinado antes por escrito.' },
  ];
}

export function makeDoc(kind: DocKind, ctx: Ctx): DocData {
  const k = DOC_KINDS.find((x) => x.id === kind)!;
  const now = new Date().toISOString();
  const c = ctx;
  let sections: Section[] = [];
  let titulo = k.label, subtitulo = '', closing = true;

  if (kind === 'proposta') {
    subtitulo = `${cli(c)} · ${solucao(c)}`;
    sections = [
      sec('01 · ENTENDIMENTO', `O que a ${cli(c)} precisa`, [
        { t: 'p', text: c.lead?.resumo || `Conversamos com a ${cli(c)} para entender o momento do negócio e onde a tecnologia pode ajudar a vender melhor e a atender com menos esforço.` },
        { t: 'h3', text: 'O que entendemos da sua necessidade' },
        { t: 'ul', items: ['Ser encontrado e passar mais confiança para quem chega', 'Receber os contatos e pedidos de forma organizada', 'Ter algo simples de usar no dia a dia, sem “tecniquês”'] },
      ]),
      sec('02 · SOLUÇÃO', `Como a <Code> Labs vai ajudar`, [
        { t: 'p', text: `Vamos construir ${comArtigo(c)} sob medida para a ${cli(c)}, com a identidade visual do seu negócio e foco em resultado.` },
        { t: 'h3', text: 'O que está incluso' },
        { t: 'ul', items: feats(c) },
      ]),
      sec('03 · INVESTIMENTO E PRAZO', 'Quanto custa e quando fica pronto', investBlocks(c)),
      sec('04 · COMO COMEÇAR', `Como começar na ${cli(c)}`, [
        { t: 'p', text: 'Propomos uma conversa de 30 minutos para alinhar os detalhes. Depois da aprovação, começamos em poucos dias.' },
        { t: 'table', head: ['Etapa', 'O que acontece', 'Quando'], rows: [['1. Aprovação', 'Você confirma a proposta e paga a entrada.', 'Dia 0'], ['2. Layout', `Mostramos como o projeto vai ficar, com as cores da ${cli(c)}.`, 'Até o dia 5'], ['3. Construção', 'Desenvolvemos e testamos no celular e no computador.', `Até o dia ${Math.max(10, c.prazo - 5)}`], ['4. Entrega', 'Publicamos, treinamos você e entregamos os acessos.', `Dia ${c.prazo}`]], widths: [22, 56, 22] },
        { t: 'h3', text: 'Próximo passo' },
        { t: 'p', text: 'Podemos agendar a conversa ainda esta semana. Basta responder esta mensagem no WhatsApp.' },
      ]),
    ];
  } else if (kind === 'plano') {
    subtitulo = `Como a <Code> Labs vai começar com ${cli(c)}`;
    sections = [
      sec('01 · A IDEIA', 'O que a <Code> Labs faz', [
        { t: 'p', text: `A <Code> Labs ajuda negócios como a ${cli(c)} a **atender e vender melhor** com sites, cardápios digitais e sistemas simples.` },
        { t: 'h3', text: 'Primeiro projeto' },
        { t: 'ul', items: feats(c).slice(0, 4) },
      ]),
      sec('02 · COMO FUNCIONA', 'Quem faz o quê', [
        { t: 'table', head: ['Tarefa', 'Cliente', '<Code> Labs'], rows: [['Enviar logo, textos e fotos', 'Responsável', 'Orienta'], ['Definir layout e cores', 'Aprova', 'Responsável'], ['Construir e testar', '—', 'Responsável'], ['Pedidos de alteração', 'Pede por escrito', 'Executa'], ['Suporte depois da entrega', 'Primeiro contato', 'Resolve']], widths: [50, 25, 25] },
        { t: 'callout', tone: 'lime', text: '**Regra de ouro:** cada cliente fala com uma pessoa só. Assim ninguém fica sem resposta.' },
      ]),
      sec('03 · COMBINADOS', 'O que precisa estar escrito entre nós', [
        { t: 'table', head: ['Ponto', 'O que combinar'], rows: [['Pagamento', `${c.entrada}% para começar e ${100 - c.entrada}% na entrega.`], ['Prazo', `${c.prazo} dias a partir do envio do material.`], ['Alterações', 'Ajustes pequenos incluídos; mudanças grandes são orçadas.'], ['Propriedade', 'O projeto é do cliente após o pagamento final.'], ['Suporte', '30 dias de suporte gratuito após a entrega.']], widths: [24, 76] },
      ]),
      sec('04 · PRÓXIMOS PASSOS', 'As próximas semanas', [
        { t: 'table', head: ['Até', 'Cliente', '<Code> Labs'], rows: [['Semana 1', 'Envia material e aprova o layout', 'Cria o layout'], ['Semana 2', 'Revisa a primeira versão', 'Constrói e testa'], ['Semana 3', 'Aponta ajustes finais', 'Ajusta e publica'], ['Semana 4', 'Recebe a entrega e os acessos', 'Treina e dá suporte']], widths: [20, 40, 40] },
      ]),
    ];
  } else if (kind === 'contrato') {
    titulo = 'Fechamento de contrato';
    subtitulo = `${cli(c)} · prestação de serviços`;
    const e = c.empresa;
    sections = [
      sec('01 · PARTES', 'Quem assina este documento', [
        { t: 'table', head: ['Parte', 'Dados'], rows: [['CONTRATADA', `${e.razao || e.nome} · CNPJ/CPF ${e.cnpj || '____________'} · ${e.cidade}`], ['CONTRATANTE', `${cli(c)} · responsável ${c.lead?.contato || '____________'} · ${c.lead?.cidade || '____________'}`]], widths: [22, 78] },
      ]),
      sec('02 · OBJETO E ESCOPO', 'O que será entregue', [
        { t: 'p', text: `A CONTRATADA desenvolverá para a CONTRATANTE: **${solucao(c).toLowerCase()}**, conforme escopo abaixo.` },
        { t: 'ul', items: feats(c) },
      ]),
      sec('03 · VALOR E PAGAMENTO', 'Quanto e como será pago', investBlocks(c)),
      sec('04 · PRAZOS E RESPONSABILIDADES', 'Quem faz o quê e até quando', [
        { t: 'p', text: `O prazo de entrega é de **${c.prazo} dias** contados do pagamento da entrada e do recebimento de todo o material (logo, textos, fotos). Atrasos no envio do material prorrogam o prazo na mesma proporção.` },
        { t: 'ul', items: ['A CONTRATADA entrega o projeto funcionando, testado e publicado.', 'A CONTRATANTE fornece o material e aprova cada etapa em até 3 dias úteis.', 'Alterações fora do escopo são orçadas e combinadas por escrito antes.'] },
      ]),
      sec('05 · PROPRIEDADE, DADOS E SIGILO', 'Uso do projeto e proteção de dados', [
        { t: 'p', text: 'Após o pagamento integral, o projeto e seus arquivos passam a ser da CONTRATANTE. As partes se comprometem a tratar os dados pessoais envolvidos conforme a LGPD (Lei 13.709/2018) e a manter sigilo sobre informações do negócio da outra parte.' },
        { t: 'h3', text: 'Cancelamento' },
        { t: 'p', text: 'Em caso de cancelamento pela CONTRATANTE após o início do trabalho, o valor da entrada não é devolvido e o que já foi produzido é cobrado proporcionalmente.' },
        { t: 'callout', tone: 'amarelo', text: 'Modelo-base de contrato. Antes de usar com um cliente, peça para um contador ou advogado revisar e adequar à sua situação.' },
      ]),
      sec('06 · ASSINATURAS', `${e.cidade}, ${mesAno().toLowerCase()}`, [
        { t: 'p', text: 'E, por estarem de acordo, as partes assinam este documento.' },
        { t: 'sign', left: `${e.responsavel || e.nome}\nCONTRATADA`, right: `${c.lead?.contato || cli(c)}\nCONTRATANTE` },
      ]),
    ];
    closing = false;
  } else if (kind === 'escopo') {
    subtitulo = `${cli(c)} · ${solucao(c)}`;
    sections = [
      sec('01 · ENTREGÁVEIS', 'O que vamos entregar', [
        { t: 'table', head: ['Entregável', 'Descrição', 'Prazo'], rows: feats(c).slice(0, 5).map((f, i) => [`Item ${i + 1}`, f, `Até o dia ${Math.round((c.prazo / 5) * (i + 1))}`]), widths: [18, 62, 20] },
      ]),
      sec('02 · FORA DO ESCOPO', 'O que não está incluso', [
        { t: 'ul', items: ['Criação de logo e identidade visual completa', 'Produção de fotos e vídeos', 'Anúncios pagos e gestão de redes sociais', 'Novas funcionalidades pedidas depois da aprovação do layout'] },
        { t: 'callout', tone: 'cinza', text: 'Se algo fora do escopo for necessário, a gente orça separadamente e só começa com a sua aprovação por escrito.' },
      ]),
      sec('03 · ACEITE', 'Como o projeto será aprovado', [
        { t: 'p', text: 'Ao final de cada etapa mostramos o resultado. O cliente tem até 3 dias úteis para aprovar ou pedir ajustes. Sem resposta nesse prazo, a etapa é considerada aprovada.' },
        { t: 'h3', text: 'O que precisamos do cliente' },
        { t: 'ul', items: ['Logo em boa qualidade e as cores da marca', 'Textos e fotos dos produtos ou serviços', 'Contatos que devem aparecer (WhatsApp, e-mail, endereço)'] },
      ]),
    ];
  } else if (kind === 'entrega') {
    subtitulo = `${cli(c)} · projeto concluído`;
    sections = [
      sec('01 · ENTREGA', 'O que foi entregue', [
        { t: 'p', text: `A <Code> Labs concluiu o projeto da ${cli(c)} e declara a entrega de:` },
        { t: 'ul', items: feats(c) },
        { t: 'table', head: ['Informação', 'Detalhe'], rows: [['Endereço do projeto', c.empresa.site || '____________'], ['Acessos', 'Enviados por mensagem segura'], ['Suporte gratuito', '30 dias a partir desta data']], widths: [32, 68] },
      ]),
      sec('02 · ACEITE', 'Confirmação do cliente', [
        { t: 'p', text: 'Ao assinar abaixo, a CONTRATANTE confirma que recebeu o projeto funcionando conforme o combinado.' },
        { t: 'sign', left: `${c.empresa.responsavel || c.empresa.nome}\nCONTRATADA`, right: `${c.lead?.contato || cli(c)}\nCONTRATANTE` },
      ]),
    ];
    closing = false;
  } else {
    subtitulo = `${cli(c)} · ${mesAno()}`;
    sections = [
      sec('01 · RESUMO', 'Como foi o mês', [
        { t: 'p', text: `Este relatório resume o que a <Code> Labs fez pela ${cli(c)} em ${mesAno().toLowerCase()} e o que vem a seguir.` },
        { t: 'table', head: ['Indicador', 'Resultado', 'Mês anterior'], rows: [['Visitas', '0', '0'], ['Cliques no WhatsApp', '0', '0'], ['Pedidos recebidos', '0', '0']], widths: [50, 25, 25] },
      ]),
      sec('02 · O QUE FOI FEITO', 'Entregas do período', [{ t: 'ul', items: ['Atualização de conteúdo', 'Ajustes de desempenho', 'Suporte e correções'] }]),
      sec('03 · PRÓXIMOS PASSOS', 'O que vem a seguir', [{ t: 'ul', items: ['Definir novas ofertas para o próximo mês', 'Revisar os resultados juntos'] }]),
    ];
  }
  return { id: uid(), kind, leadId: c.lead?.id, titulo, subtitulo, cliente: cli(c), cidadeData: `${(c.empresa.cidade || 'Divinolândia - SP').toUpperCase()} · ${mesAno().toUpperCase()}`, rotulo: k.rotulo, sections, closing, criadoEm: now, atualizadoEm: now };
}
