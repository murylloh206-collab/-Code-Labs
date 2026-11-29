/**
 * Monta o rascunho da apresentação a partir do lead, da reunião e da simulação escolhida.
 * Funciona sem IA: é um modelo estruturado. Tudo aqui é texto para o CLIENTE
 * (custos, horas e margem nunca entram; o banco também bloqueia).
 */
import type { Lead } from '../types';
import { reaisCurto } from './money';

export type Opcao = { nome: string; resumo?: string; itens?: string[]; entrada: number; mensal: number; meses: number; total: number; condicao?: string; destaque?: boolean };
export type Etapa = { nome: string; prazo: string; texto?: string };
export type Demo = 'site_catalogo' | 'site_painel' | 'crm_fluxo' | 'whatsapp_crm' | 'sob_medida';
export type Secao = {
  id: string; tipo: 'abertura' | 'necessidade' | 'demo' | 'incluso' | 'comparacao' | 'precos' | 'etapas' | 'proximo';
  ordem: number; visivel: boolean;
  titulo?: string; subtitulo?: string; texto?: string; itens?: string[];
  demo?: Demo; passos?: string[]; prototipo?: boolean;
  opcoes?: Opcao[]; etapas?: Etapa[];
};
export type Conteudo = { secoes: Secao[] };

/** O que a simulação manda para a apresentação (só termos comerciais). */
export type OfertaPublica = { opcoes: Opcao[]; etapas: Etapa[]; integracoes: string[]; modulos: string[]; tipo: 'site' | 'site_crm' | 'crm' | 'custom' };

export type MeetingLike = { title: string; objective: string; needs: string[] };

const id = () => Math.random().toString(36).slice(2, 9);

export function draft(lead: Lead | undefined, m: MeetingLike, oferta: OfertaPublica | null, empresaNome: string): Conteudo {
  const cliente = lead?.empresa || 'Cliente';
  const tipo = oferta?.tipo || (/crm/i.test(lead?.interesse || '') ? 'site_crm' : 'site');
  const secs: Omit<Secao, 'ordem'>[] = [];
  secs.push({ id: id(), tipo: 'abertura', visivel: true, titulo: cliente, subtitulo: m.objective || m.title, texto: `${empresaNome} · proposta preparada para ${cliente}` });
  const needs = m.needs.filter(Boolean);
  secs.push({ id: id(), tipo: 'necessidade', visivel: true, titulo: 'O que vocês querem resolver', itens: needs.length ? needs : [lead?.resumo || ''].filter(Boolean) });

  const temSite = tipo === 'site' || tipo === 'site_crm';
  const temCrm = tipo === 'site_crm' || tipo === 'crm';
  if (temSite) {
    secs.push({ id: id(), tipo: 'demo', visivel: true, demo: 'site_catalogo', prototipo: true, titulo: 'O cliente encontra o carro no site',
      texto: 'Busca por marca e modelo, fotos grandes e o botão de WhatsApp em cada anúncio.',
      passos: ['Busca pelo modelo', 'Abre o anúncio com fotos', 'Chama a loja no WhatsApp'] });
    secs.push({ id: id(), tipo: 'demo', visivel: true, demo: 'site_painel', prototipo: true, titulo: 'A loja cuida do estoque sozinha',
      texto: 'Com o login da loja, a equipe cadastra o veículo, muda o preço e tira do site o que foi vendido.',
      passos: ['Cadastra o veículo', 'Ajusta o preço', 'Marca como vendido e o anúncio sai do site'] });
  }
  if (temCrm) {
    secs.push({ id: id(), tipo: 'demo', visivel: true, demo: 'crm_fluxo', prototipo: true, titulo: 'Nenhum interessado fica sem resposta',
      texto: 'O pedido do site vira um lead no CRM, um vendedor assume e o retorno já fica marcado.',
      passos: ['Visitante pede informação de um veículo', 'O lead aparece no CRM', 'Um vendedor assume o atendimento', 'O retorno fica agendado'] });
    if (oferta?.integracoes?.some((x) => /whats|insta/i.test(x))) {
      secs.push({ id: id(), tipo: 'demo', visivel: true, demo: 'whatsapp_crm', prototipo: true, titulo: 'Conversas direto no CRM',
        texto: 'As mensagens entram no histórico do cliente, sem perder nada no celular de ninguém.', passos: ['Cliente manda mensagem', 'Aparece no histórico do lead', 'Vendedor responde pelo CRM'] });
    }
  }
  if (tipo === 'custom') {
    secs.push({ id: id(), tipo: 'demo', visivel: true, demo: 'sob_medida', prototipo: true, titulo: 'Como vai funcionar no dia a dia',
      texto: 'Os fluxos que combinamos na conversa, do jeito que a equipe trabalha.', passos: (oferta?.modulos || []).slice(0, 6) });
  }
  const itens = (oferta?.opcoes || []).flatMap((o) => o.itens || []);
  secs.push({ id: id(), tipo: 'incluso', visivel: true, titulo: 'O que está incluso', itens: Array.from(new Set(itens)).slice(0, 12) });
  const opcoes = oferta?.opcoes || [];
  if (opcoes.length > 1) secs.push({ id: id(), tipo: 'comparacao', visivel: true, titulo: 'Compare as opções', opcoes });
  secs.push({ id: id(), tipo: 'precos', visivel: true, titulo: opcoes.length > 1 ? 'Valores' : 'Investimento', opcoes: opcoes.length ? opcoes : [] });
  secs.push({ id: id(), tipo: 'etapas', visivel: true, titulo: 'Como vamos entregar', etapas: oferta?.etapas?.length ? oferta.etapas : defaultEtapas(tipo) });
  secs.push({ id: id(), tipo: 'proximo', visivel: true, titulo: 'Próximo passo', texto: 'Aprovando a proposta, marcamos a conversa de início e começamos pela primeira etapa.' });
  return { secoes: secs.map((s, i) => ({ ...s, ordem: i + 1 })) };
}

export function defaultEtapas(tipo: OfertaPublica['tipo']): Etapa[] {
  if (tipo === 'site') return [{ nome: 'Conteúdo e fotos', prazo: 'semana 1' }, { nome: 'Site no ar para aprovação', prazo: 'semana 2' }, { nome: 'Treinamento do painel e publicação', prazo: 'semana 3' }];
  if (tipo === 'custom') return [{ nome: 'Descoberta', prazo: 'semana 1' }, { nome: 'Desenho das telas', prazo: 'semanas 2 e 3' }, { nome: 'Desenvolvimento e testes', prazo: 'a combinar' }, { nome: 'Implantação e treinamento', prazo: 'última semana' }];
  return [{ nome: 'Configuração do CRM e do site', prazo: 'semana 1' }, { nome: 'Importação dos contatos', prazo: 'semana 2' }, { nome: 'Treinamento da equipe', prazo: 'semana 2' }, { nome: 'Acompanhamento do primeiro mês', prazo: 'mês 1' }];
}

/** O que falta preencher antes de apresentar. */
export function faltando(lead: Lead | undefined, m: MeetingLike, c: Conteudo): string[] {
  const out: string[] = [];
  if (!lead) out.push('Ligue a reunião a um lead (cliente).');
  if (!m.objective.trim()) out.push('Escreva o objetivo da reunião.');
  if (!m.needs.filter(Boolean).length) out.push('Anote o que o cliente quer resolver (necessidades confirmadas).');
  const precos = c.secoes.find((s) => s.tipo === 'precos' && s.visivel);
  if (!precos?.opcoes?.length) out.push('Escolha uma simulação com valores para a parte de investimento.');
  else if (precos.opcoes.some((o) => !o.total)) out.push('Uma das opções está sem valor.');
  c.secoes.filter((s) => s.visivel && s.tipo === 'necessidade' && !(s.itens || []).filter(Boolean).length).forEach(() => out.push('A tela "O que vocês querem resolver" está vazia.'));
  return out;
}

export const valorOpcao = (o: Opcao) => (o.mensal ? `${reaisCurto(o.entrada)} + ${o.meses}× ${reaisCurto(o.mensal)}` : reaisCurto(o.entrada));

/** Mesmo filtro do banco (apresentacao_publica), para a prévia antes de salvar. */
export function toPublic(c: Conteudo, extra: { titulo: string; cliente: string; empresa: { nome: string; site?: string; whatsapp?: string; instagram?: string } }) {
  const pick = (s: Secao): Secao => ({
    id: s.id, tipo: s.tipo, ordem: s.ordem, visivel: true, titulo: s.titulo, subtitulo: s.subtitulo, texto: s.texto, itens: s.itens, demo: s.demo, passos: s.passos, etapas: s.etapas, prototipo: s.prototipo,
    opcoes: s.opcoes?.map((o) => ({ nome: o.nome, resumo: o.resumo, itens: o.itens, entrada: o.entrada, mensal: o.mensal, meses: o.meses, total: o.total, condicao: o.condicao, destaque: o.destaque })),
  });
  return { id: 'previa', versao: 0, titulo: extra.titulo, cliente: extra.cliente, empresa: extra.empresa, secoes: [...c.secoes].filter((s) => s.visivel).sort((a, b) => a.ordem - b.ordem).map(pick) };
}
