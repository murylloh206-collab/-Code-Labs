/** Preços, prazos e cálculos do "Simular CRM". Tudo em centavos. */
import { sum } from './money';

export type PlanId = 'basico' | 'profissional' | 'completo';
export type Prazo = 3 | 6 | 12;
export type Prices = {
  site: { nome: string; preco: number; itens: string[] };
  planos: Record<PlanId, { nome: string; mensal: number; usuarios: number; itens: string[] }>;
  setupPadrao: number;
  prazos: Record<Prazo, { setup: 'cobrado' | 'incluso'; texto: string }>;
  horaInterna: number;   // custo interno por hora (centavos)
  margemAlvo: number;    // % de margem sobre o preço
  horasSemana: number;   // capacidade da equipe por semana, para o prazo
};

export const DEFAULT_PRICES: Prices = {
  site: { nome: 'Site catálogo', preco: 220000, itens: ['Busca de veículos', 'Fotos e ficha de cada veículo', 'Botão de WhatsApp em cada anúncio', 'Painel para a loja cadastrar, editar e marcar como vendido'] },
  planos: {
    basico: { nome: 'CRM Básico', mensal: 29700, usuarios: 2, itens: ['Até 2 usuários', 'Cadastro de clientes', 'Funil de vendas', 'Histórico de atividades', 'Cadastro manual de leads'] },
    profissional: { nome: 'CRM Profissional', mensal: 49700, usuarios: 5, itens: ['Até 5 usuários', 'Tudo do Básico', 'Leads do formulário do site', 'Responsável por cada lead', 'Lembretes', 'Relatórios comerciais'] },
    completo: { nome: 'CRM Completo', mensal: 89700, usuarios: 10, itens: ['Até 10 usuários', 'Tudo do Profissional', 'Permissões por função', 'Relatórios por vendedor', '1 automação padrão definida na proposta'] },
  },
  setupPadrao: 49000,
  prazos: {
    3: { setup: 'cobrado', texto: 'Contrato de 3 meses, com implantação padrão cobrada à parte' },
    6: { setup: 'incluso', texto: 'Contrato de 6 meses, implantação padrão inclusa no escopo definido' },
    12: { setup: 'incluso', texto: 'Contrato de 12 meses, mensalidade fixa durante todo o período' },
  },
  horaInterna: 9000,
  margemAlvo: 40,
  horasSemana: 25,
};

export const mergePrices = (p?: Partial<Prices> | null): Prices => ({
  ...DEFAULT_PRICES, ...(p || {}),
  site: { ...DEFAULT_PRICES.site, ...(p?.site || {}) },
  planos: { basico: { ...DEFAULT_PRICES.planos.basico, ...(p?.planos?.basico || {}) }, profissional: { ...DEFAULT_PRICES.planos.profissional, ...(p?.planos?.profissional || {}) }, completo: { ...DEFAULT_PRICES.planos.completo, ...(p?.planos?.completo || {}) } },
  prazos: { ...DEFAULT_PRICES.prazos, ...(p?.prazos || {}) },
});

/* ------------------------------------------------------------------ */
/* Oferta padrão (site, site + CRM, só CRM)                            */
/* ------------------------------------------------------------------ */
export type Extra = { id: string; nome: string; valor: number; recorrente: boolean };
export type StdInput = {
  tipo: 'site' | 'site_crm' | 'crm';
  plano: PlanId;
  meses: Prazo;
  sitePreco: number;
  setup: number;          // valor da implantação quando cobrada
  setupIncluso: boolean;
  descontoMensalPct: number;
  descontoEntrada: number;
  extras: Extra[];
};
export const stdDefaults = (p: Prices, tipo: StdInput['tipo'] = 'site_crm'): StdInput => ({
  tipo, plano: 'profissional', meses: 6, sitePreco: p.site.preco, setup: p.setupPadrao, setupIncluso: p.prazos[6].setup === 'incluso', descontoMensalPct: 0, descontoEntrada: 0, extras: [],
});
export type Linha = { rotulo: string; valor: number; tipo: 'entrada' | 'mensal' | 'info' };
export type StdResult = { linhas: Linha[]; entrada: number; mensal: number; meses: number; total: number; itens: string[]; titulo: string; condicao: string };

export function calcStandard(i: StdInput, p: Prices): StdResult {
  const temSite = i.tipo !== 'crm', temCrm = i.tipo !== 'site';
  const plano = p.planos[i.plano];
  const linhas: Linha[] = [];
  if (temSite) linhas.push({ rotulo: p.site.nome, valor: i.sitePreco, tipo: 'entrada' });
  if (temCrm) linhas.push(i.setupIncluso ? { rotulo: 'Implantação padrão (inclusa)', valor: 0, tipo: 'entrada' } : { rotulo: 'Implantação padrão', valor: i.setup, tipo: 'entrada' });
  i.extras.filter((e) => !e.recorrente && e.valor).forEach((e) => linhas.push({ rotulo: e.nome || 'Extra', valor: e.valor, tipo: 'entrada' }));
  if (i.descontoEntrada) linhas.push({ rotulo: 'Desconto na entrada', valor: -i.descontoEntrada, tipo: 'entrada' });
  let mensal = 0;
  if (temCrm) {
    const desc = Math.round(plano.mensal * (i.descontoMensalPct || 0) / 100);
    linhas.push({ rotulo: `${plano.nome} (mensal)`, valor: plano.mensal, tipo: 'mensal' });
    if (desc) linhas.push({ rotulo: `Desconto de ${i.descontoMensalPct}% na mensalidade`, valor: -desc, tipo: 'mensal' });
    mensal = plano.mensal - desc;
  }
  i.extras.filter((e) => e.recorrente && e.valor).forEach((e) => { linhas.push({ rotulo: `${e.nome || 'Extra'} (mensal)`, valor: e.valor, tipo: 'mensal' }); mensal += e.valor; });
  const entrada = Math.max(0, sum(linhas.filter((l) => l.tipo === 'entrada').map((l) => l.valor)));
  const meses = temCrm || mensal ? i.meses : 0;
  const total = entrada + mensal * meses;
  const itens = [...(temSite ? p.site.itens : []), ...(temCrm ? plano.itens : []), ...i.extras.filter((e) => e.nome).map((e) => e.nome)];
  const titulo = i.tipo === 'site' ? p.site.nome : i.tipo === 'crm' ? plano.nome : `${p.site.nome} + ${plano.nome}`;
  const condicao = temCrm ? `${meses} meses · ${i.setupIncluso ? 'implantação inclusa' : 'implantação cobrada'}${meses === 12 ? ' · mensalidade fixa no período' : ''}` : 'Pagamento único';
  return { linhas, entrada, mensal, meses, total, itens, titulo, condicao };
}

/* ------------------------------------------------------------------ */
/* Projeto sob medida: questionário e estimativa                       */
/* ------------------------------------------------------------------ */
export const ND = 'Ainda não definido';
export type Questionario = {
  segmento: string; processo: string; problema: string;
  equipe: string; usuarios: string; unidades: string;
  modulos: string[]; permissoes: string; relatorios: string[];
  migracao: string; integracoes: string[]; automacoes: string;
  uso: string; treinamento: string; suporte: string; prazo: string;
};
export const Q_DEFAULT: Questionario = { segmento: '', processo: '', problema: '', equipe: '', usuarios: '', unidades: '', modulos: [], permissoes: '', relatorios: [], migracao: '', integracoes: [], automacoes: '', uso: '', treinamento: '', suporte: '', prazo: '' };

export type Modulo = { id: string; nome: string; horas: number; padrao: boolean; descricao: string };
export const MODULOS: Modulo[] = [
  { id: 'clientes', nome: 'Cadastro de clientes', horas: 12, padrao: true, descricao: 'Ficha do cliente, histórico e busca' },
  { id: 'funil', nome: 'Funil de vendas', horas: 16, padrao: true, descricao: 'Etapas, responsável e valor' },
  { id: 'lembretes', nome: 'Lembretes e agenda', horas: 10, padrao: true, descricao: 'Retornos e compromissos' },
  { id: 'form_site', nome: 'Leads do formulário do site', horas: 8, padrao: true, descricao: 'Pedidos do site entram sozinhos' },
  { id: 'rel_comercial', nome: 'Relatórios comerciais', horas: 14, padrao: true, descricao: 'Conversão, origem e funil' },
  { id: 'permissoes', nome: 'Permissões por função', horas: 12, padrao: true, descricao: 'Quem vê e edita o quê' },
  { id: 'estoque', nome: 'Estoque', horas: 40, padrao: false, descricao: 'Entrada, saída, custo e situação de cada item' },
  { id: 'comissoes', nome: 'Comissões', horas: 32, padrao: false, descricao: 'Regras por vendedor e fechamento do mês' },
  { id: 'rel_vendedor', nome: 'Relatórios por vendedor', horas: 18, padrao: true, descricao: 'Desempenho individual' },
  { id: 'financeiro', nome: 'Financeiro', horas: 36, padrao: false, descricao: 'Contas a receber e a pagar' },
  { id: 'app_tablet', nome: 'App para tablet/celular', horas: 24, padrao: false, descricao: 'Instalável, com acesso offline básico' },
  { id: 'multiunidade', nome: 'Várias unidades', horas: 16, padrao: false, descricao: 'Dados e relatórios por unidade' },
];
export const INTEGRACOES = [
  { id: 'site', nome: 'Formulário do site', horas: 0, padrao: true },
  { id: 'whatsapp', nome: 'WhatsApp (API)', horas: 32, padrao: false },
  { id: 'instagram', nome: 'Instagram Direct', horas: 28, padrao: false },
  { id: 'erp', nome: 'Sistema de gestão (ERP)', horas: 40, padrao: false },
  { id: 'portais', nome: 'Portais de anúncio (OLX, Webmotors…)', horas: 36, padrao: false },
  { id: 'nota', nome: 'Emissão de nota fiscal', horas: 30, padrao: false },
];

export type Estimate = {
  modulos: { id: string; nome: string; horas: number }[];
  etapas: { id: string; nome: string; horas: number }[];
  valorHora: number;
  servicosUnicos: { id: string; nome: string; valor: number }[];
  recorrentes: { id: string; nome: string; valor: number }[];
  suporteHorasMes: number;
  margemPct: number;
  meses: Prazo;
  entradaFinal: number | null;  // ajuste manual da oferta
  mensalFinal: number | null;
};
const n = (s: string) => { const x = Number(String(s).replace(/\D/g, '')); return Number.isFinite(x) && x > 0 ? x : 0; };
const round10 = (c: number) => Math.ceil(c / 1000) * 1000;

export function suggestEstimate(q: Questionario, p: Prices): Estimate {
  const mods = MODULOS.filter((m) => q.modulos.includes(m.id)).map((m) => ({ id: m.id, nome: m.nome, horas: m.horas }));
  INTEGRACOES.filter((x) => q.integracoes.includes(x.id) && x.horas).forEach((x) => mods.push({ id: 'int_' + x.id, nome: `Integração: ${x.nome}`, horas: x.horas }));
  const auto = n(q.automacoes);
  if (auto) mods.push({ id: 'automacoes', nome: `Automações (${auto})`, horas: auto * 10 });
  const dev = sum(mods.map((m) => m.horas));
  const usuarios = n(q.usuarios) || 3;
  const migr = q.migracao === 'sistema' ? 24 : q.migracao === 'planilha' ? 8 : 0;
  const etapas = [
    { id: 'descoberta', nome: 'Descoberta', horas: Math.max(6, Math.round(dev * 0.1)) },
    { id: 'design', nome: 'Design das telas', horas: Math.round(dev * 0.15) },
    { id: 'desenvolvimento', nome: 'Desenvolvimento', horas: dev },
    { id: 'testes', nome: 'Testes', horas: Math.round(dev * 0.2) },
    { id: 'implantacao', nome: 'Implantação' + (migr ? ' e migração de dados' : ''), horas: Math.max(4, Math.round(dev * 0.08)) + migr },
    { id: 'treinamento', nome: 'Treinamento', horas: Math.ceil(usuarios / 3) * 2 + (q.treinamento === 'presencial' ? 6 : 0) },
  ];
  const suporte = q.suporte === 'prioritario' ? 8 : 3;
  return {
    modulos: mods, etapas, valorHora: p.horaInterna,
    servicosUnicos: [],
    recorrentes: [{ id: 'infra', nome: 'Hospedagem e banco de dados', valor: n(q.usuarios) > 10 ? 25000 : 12000 }],
    suporteHorasMes: suporte, margemPct: p.margemAlvo, meses: 12, entradaFinal: null, mensalFinal: null,
  };
}

export type EstimateResult = {
  horas: number; custoMaoObra: number; custoUnico: number; entradaSugerida: number;
  custoMensal: number; mensalSugerida: number; entrada: number; mensal: number;
  margemEntradaPct: number; margemMensalPct: number; margemTotalPct: number;
  total: number; custoTotal: number; semanas: [number, number];
};
const precoComMargem = (custo: number, margem: number) => (custo <= 0 ? 0 : round10(custo / (1 - Math.min(90, Math.max(0, margem)) / 100)));
const margemDe = (preco: number, custo: number) => (preco > 0 ? ((preco - custo) / preco) * 100 : 0);

export function calcEstimate(e: Estimate, p: Prices): EstimateResult {
  // As horas vêm das ETAPAS (o desenvolvimento já é a soma dos módulos). Não somar módulos de novo.
  const horas = sum(e.etapas.map((x) => x.horas));
  const custoMaoObra = horas * e.valorHora;
  const custoUnico = custoMaoObra + sum(e.servicosUnicos.map((s) => s.valor));
  const custoMensal = sum(e.recorrentes.map((r) => r.valor)) + e.suporteHorasMes * e.valorHora;
  const entradaSugerida = precoComMargem(custoUnico, e.margemPct);
  const mensalSugerida = precoComMargem(custoMensal, e.margemPct);
  const entrada = e.entradaFinal ?? entradaSugerida;
  const mensal = e.mensalFinal ?? mensalSugerida;
  const total = entrada + mensal * e.meses;
  const custoTotal = custoUnico + custoMensal * e.meses;
  const semanas = horas / Math.max(1, p.horasSemana);
  return {
    horas, custoMaoObra, custoUnico, entradaSugerida, custoMensal, mensalSugerida, entrada, mensal,
    margemEntradaPct: margemDe(entrada, custoUnico), margemMensalPct: margemDe(mensal, custoMensal), margemTotalPct: margemDe(total, custoTotal),
    total, custoTotal, semanas: [Math.max(1, Math.round(semanas * 0.85)), Math.max(1, Math.ceil(semanas * 1.25))],
  };
}

/** Diz se um plano padrão resolve e por quê (em português). */
export function recommend(q: Questionario): { padrao: boolean; plano?: PlanId; motivo: string } {
  const custom = MODULOS.filter((m) => q.modulos.includes(m.id) && !m.padrao).map((m) => m.nome);
  const intExtra = INTEGRACOES.filter((x) => q.integracoes.includes(x.id) && !x.padrao).map((x) => x.nome);
  const usuarios = n(q.usuarios);
  const unidades = n(q.unidades);
  const auto = n(q.automacoes);
  const motivos: string[] = [];
  if (custom.length) motivos.push(`precisa de ${custom.join(', ').toLowerCase()}, que não estão nos planos padrão`);
  if (intExtra.length) motivos.push(`pede integração com ${intExtra.join(', ')}`);
  if (usuarios > 10) motivos.push(`são ${usuarios} usuários (o Completo vai até 10)`);
  if (unidades > 1) motivos.push(`tem ${unidades} unidades`);
  if (auto > 1) motivos.push(`pede ${auto} automações (o Completo inclui 1)`);
  if (motivos.length) return { padrao: false, motivo: `Projeto sob medida: ${motivos.join('; ')}.` };
  const precisaSite = q.integracoes.includes('site') || q.modulos.includes('form_site');
  const precisaPerm = q.modulos.includes('permissoes') || q.modulos.includes('rel_vendedor') || auto === 1;
  const plano: PlanId = precisaPerm || usuarios > 5 ? 'completo' : precisaSite || usuarios > 2 || q.modulos.includes('rel_comercial') || q.modulos.includes('lembretes') ? 'profissional' : 'basico';
  const nome = DEFAULT_PRICES.planos[plano].nome;
  const porque = plano === 'completo' ? 'precisa de permissões por função, relatório por vendedor ou uma automação' : plano === 'profissional' ? 'quer receber os leads do site, lembretes ou relatórios, com até 5 pessoas' : 'só precisa organizar clientes e funil com até 2 pessoas';
  return { padrao: true, plano, motivo: `O ${nome} resolve: ${porque}${usuarios ? ` (${usuarios} usuário${usuarios > 1 ? 's' : ''})` : ''}.` };
}

/** perguntas sem resposta (ou "Ainda não definido") viram pendências */
export function pendencias(q: Questionario): string[] {
  const L: Record<keyof Questionario, string> = { segmento: 'Segmento', processo: 'Como funciona hoje', problema: 'Principal problema', equipe: 'Tamanho da equipe', usuarios: 'Quantos usuários', unidades: 'Quantas unidades', modulos: 'Módulos', permissoes: 'Permissões', relatorios: 'Relatórios', migracao: 'Migração de dados', integracoes: 'Integrações', automacoes: 'Automações', uso: 'Uso esperado', treinamento: 'Treinamento', suporte: 'Suporte', prazo: 'Prazo desejado' };
  return (Object.keys(L) as (keyof Questionario)[]).filter((k) => { const v = q[k]; return Array.isArray(v) ? v.includes(ND) : !v || v === ND; }).map((k) => L[k]);
}
