/**
 * Interesse do lead, por regras explicáveis (sem IA).
 * O interesse é separado da etapa de venda. Cada classificação mostra os sinais e a data.
 * O texto das mensagens é tratado só como dado: procuramos palavras, não seguimos instruções.
 */
import type { Lead } from '../types';
import { addDaysYmd, dataBR, spYmd } from './tz';

export type Nivel = 'alto' | 'medio' | 'baixo' | 'reuniao' | 'aguardando' | 'sem_retorno' | 'recusou';
export type Sinal = { texto: string; em: string };
export type Interesse = { nivel: Nivel; rotulo: string; motivo: string; proximo: string; sinais: Sinal[]; em: string; manual?: boolean; travado?: boolean };
export type Msg = { direction: 'in' | 'out'; body: string; created_at: string };
export type Reuniao = { starts_at: string; status: string; outcome: string | null; follow_up_at: string | null; next_step?: string };

export const NIVEL: Record<Nivel, { rotulo: string; cor: string; icone: string }> = {
  alto: { rotulo: 'Interesse alto', cor: '#1f9d6b', icone: 'flame' },
  medio: { rotulo: 'Interesse médio', cor: '#e0a100', icone: 'spark' },
  baixo: { rotulo: 'Interesse baixo', cor: '#5b8def', icone: 'clock' },
  reuniao: { rotulo: 'Reunião a marcar', cor: '#7e3bed', icone: 'cal' },
  aguardando: { rotulo: 'Aguardando decisão', cor: '#ff7a1a', icone: 'clock' },
  sem_retorno: { rotulo: 'Sem retorno', cor: '#8a8794', icone: 'alert' },
  recusou: { rotulo: 'Recusou', cor: '#e5484d', icone: 'x' },
};

const has = (t: string, re: RegExp) => re.test(t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase());
const PAGAMENTO = /\b(prazos?|pagamentos?|pagar|parcel\w*|pix|boleto|cart[aoõ]o|quanto (custa|fica|sai|e)|valor(es)?|pre[cç]os?|or[cç]amentos?|descontos?|entrada|mensalidade)\b/;
const REUNIAO = /\b(reuniao|marcar|agendar|demonstracao|apresentacao|conversar pessoalmente|chamada|call|video)\b/;
const AGUARDA = /\b(socio|pensar|vou ver|vou avaliar|decidir|conversar com|te retorno|retorno depois|semana que vem|mes que vem)\b/;
const RECUSA = /\b(nao tenho interesse|sem interesse|nao quero|nao vamos|desisti|ja fechei com|muito caro pra nos|nao e o momento|nao e pra agora)\b/;

/** Classifica a partir de mensagens, reuniões e do próprio lead. */
export function classify(l: Lead, msgs: Msg[], reunioes: Reuniao[], hoje = spYmd()): Interesse {
  const sinais: Sinal[] = [];
  const ins = msgs.filter((m) => m.direction === 'in').sort((a, b) => b.created_at.localeCompare(a.created_at));
  const ultimaIn = ins[0];
  const textoRecente = ins.slice(0, 5).map((m) => m.body).join(' \n ');
  const notas = l.notas.filter((n) => n.kind === 'nota').slice(-5).map((n) => n.text).join(' \n ');
  const tudo = `${textoRecente} \n ${notas} \n ${l.resumo}`;
  const proxReuniao = reunioes.filter((r) => r.status === 'agendada').sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];
  const ultimaReal = reunioes.filter((r) => r.status === 'realizada').sort((a, b) => b.starts_at.localeCompare(a.starts_at))[0];
  const followAtrasado = (l.proximoContato && l.proximoContato < hoje) || reunioes.some((r) => r.follow_up_at && r.follow_up_at.slice(0, 10) < hoje && r.status !== 'cancelada' && r.outcome !== 'ganho' && r.outcome !== 'perdido');
  const em = ultimaIn?.created_at || l.updatedAt;
  const res = (nivel: Nivel, motivo: string, proximo: string): Interesse => ({ nivel, rotulo: NIVEL[nivel].rotulo, motivo, proximo, sinais, em });

  if (l.estagio === 'perdido' || has(textoRecente, RECUSA)) {
    sinais.push({ texto: l.estagio === 'perdido' ? 'Marcado como perdido' : 'Recusou na conversa', em });
    return res('recusou', l.estagio === 'perdido' ? 'negócio marcado como perdido' : 'disse que não tem interesse agora', 'registrar o motivo e combinar um retorno futuro, se fizer sentido');
  }
  if (l.estagio === 'fechado') { sinais.push({ texto: 'Negócio fechado', em: l.updatedAt }); return res('alto', 'virou cliente', 'acompanhar a implantação'); }
  if (proxReuniao) {
    sinais.push({ texto: `Reunião marcada para ${dataBR(proxReuniao.starts_at)}`, em: proxReuniao.starts_at });
    return res('alto', 'reunião marcada', 'preparar a apresentação');
  }
  if (ultimaReal && ultimaReal.outcome === 'sem_decisao') {
    sinais.push({ texto: 'Reunião feita sem decisão', em: ultimaReal.starts_at });
    if (followAtrasado) return res('sem_retorno', 'passou da data de acompanhamento', 'revisar o contato');
    return res('aguardando', has(tudo, AGUARDA) ? 'vai conversar antes de decidir' : 'ainda está decidindo', 'retornar na data combinada');
  }
  if (followAtrasado && (!ultimaIn || ultimaIn.created_at.slice(0, 10) < (l.proximoContato || hoje))) {
    sinais.push({ texto: 'Data de acompanhamento passou', em: l.proximoContato || hoje });
    return res('sem_retorno', 'passou da data de acompanhamento', 'revisar o contato');
  }
  if (has(tudo, AGUARDA)) { sinais.push({ texto: 'Disse que vai pensar ou falar com outra pessoa', em }); return res('aguardando', has(tudo, /socio/) ? 'vai conversar com o sócio' : 'vai avaliar antes de decidir', 'retornar na data combinada'); }
  if (has(textoRecente, PAGAMENTO) || l.estagio === 'negociacao') {
    sinais.push({ texto: has(textoRecente, /prazo/) && has(textoRecente, /(pagamento|parcel|pix|boleto|valor|preco|quanto)/) ? 'Perguntou sobre prazo e pagamento' : 'Perguntou sobre valores ou pagamento', em });
    return res('alto', has(textoRecente, /prazo/) && has(textoRecente, /(pagamento|parcel|pix|boleto)/) ? 'perguntou sobre prazo e pagamento' : 'perguntou sobre valores', l.estagio === 'proposta' || l.estagio === 'negociacao' ? 'tirar as dúvidas e fechar as condições' : 'enviar a proposta');
  }
  if (has(textoRecente, REUNIAO)) { sinais.push({ texto: 'Aceitou ou pediu demonstração', em }); return res('reuniao', 'aceitou ver a demonstração', 'combinar horário'); }
  if (l.estagio === 'proposta') { sinais.push({ texto: 'Proposta enviada', em: l.updatedAt }); return res('medio', 'proposta enviada', 'confirmar se recebeu e tirar dúvidas'); }
  if (ultimaIn && ultimaIn.created_at.slice(0, 10) >= addDaysYmd(hoje, -3)) { sinais.push({ texto: 'Respondeu nos últimos 3 dias', em: ultimaIn.created_at }); return res('medio', 'respondeu recentemente', 'entender a necessidade e propor uma reunião'); }
  if (l.estagio === 'novo') { sinais.push({ texto: 'Lead novo, ainda sem conversa', em: l.createdAt }); return res('medio', 'acabou de chegar', 'fazer o primeiro contato'); }
  sinais.push({ texto: 'Sem resposta recente', em });
  return res('baixo', 'sem conversa recente', 'mandar uma mensagem de acompanhamento');
}

/** frase curta do jeito pedido: "Interesse alto · perguntou ... · próximo passo: ..." */
export const frase = (i: Interesse) => `${i.rotulo} · ${i.motivo} · próximo passo: ${i.proximo}.`;
