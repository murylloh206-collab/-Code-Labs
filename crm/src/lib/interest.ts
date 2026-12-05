/**
 * Temperatura e sugestão de etapa do lead, lidas na conversa (regras explicáveis, sem IA).
 * A temperatura é separada da etapa de venda: um lead pode estar "Quente" ainda em "Novo",
 * ou "Morno" depois de receber a proposta.
 * O texto das mensagens é tratado só como dado: procuramos expressões, não seguimos instruções.
 */
import { STAGES, type Lead, type Stage } from '../types';
import { asTemp, classifyTemperature, normTxt, TEMP, type Temp, type TMsg } from '../../supabase/functions/_shared/temperature';
import { dataBR, dataHoraBR } from './tz';

export { TEMP };
export type { Temp };
export type Msg = TMsg & { status?: string; channel?: string };
export type Reuniao = { starts_at: string; status: string; outcome: string | null; follow_up_at: string | null; next_step?: string };
export type Interesse = { temp: Temp; rotulo: string; cor: string; motivo: string; proximo: string; em: string | null; manual: boolean; auto: { temp: Temp; motivo: string } };
export type Sugestao = { estagio: Stage; motivo: string; chave: string };

const ix = (s: Stage) => STAGES.findIndex((x) => x.id === s);
/** Só o que foi dito de verdade: mensagem da equipe que não saiu (pendente/falhou) não conta. */
export const ditas = (msgs: Msg[]) => msgs.filter((m) => m.direction === 'in' || m.channel === 'manual' || !m.status || ['enviada', 'entregue', 'lida'].includes(m.status));

function proximoPasso(estagio: Stage, temp: Temp): string {
  switch (estagio) {
    case 'novo': return temp === 'quente' ? 'enviar a proposta' : temp === 'morno' ? 'tirar as dúvidas e propor uma reunião' : temp === 'frio' ? 'registrar o motivo e combinar um retorno futuro' : 'fazer o primeiro contato e entender a necessidade';
    case 'conversando': return temp === 'quente' ? 'enviar a proposta' : 'entender a necessidade e propor uma reunião';
    case 'proposta': return temp === 'quente' ? 'fechar as condições' : 'confirmar se recebeu a proposta e tirar dúvidas';
    case 'negociacao': return 'ajustar valor e prazo e fechar';
    case 'fechado': return 'acompanhar a implantação';
    case 'perdido': return 'registrar o motivo e combinar um retorno futuro';
  }
}

/** Temperatura automática (conversa + reunião marcada no CRM) e a correção manual, se houver. */
export function classify(l: Lead, msgs: Msg[], reunioes: Reuniao[], agora = new Date().toISOString()): Interesse {
  const t = classifyTemperature(ditas(msgs));
  let temp = t.temp, motivo = t.motivo, em = t.em;
  // reunião marcada no CRM confirma o interesse (a não ser que o cliente tenha recusado depois)
  const prox = reunioes.filter((r) => r.status === 'agendada' && r.starts_at >= agora).sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];
  if (prox && !t.recusou) {
    const r = `reunião marcada para ${dataBR(prox.starts_at)}`;
    motivo = temp === 'quente' || temp === 'morno' ? `${motivo} e tem ${r}` : r.charAt(0).toUpperCase() + r.slice(1);
    temp = 'quente'; em = em || prox.starts_at;
  }
  const auto = { temp, motivo };
  const man = l.interesseManual && l.interesseManual.travado ? asTemp(l.interesseManual.nivel) : null;
  if (man) {
    const m = l.interesseManual!;
    return { temp: man, rotulo: TEMP[man].rotulo, cor: TEMP[man].cor, motivo: m.motivo || 'Definido pela equipe', proximo: proximoPasso(l.estagio, man), em: m.em, manual: true, auto };
  }
  return { temp, rotulo: TEMP[temp].rotulo, cor: TEMP[temp].cor, motivo, proximo: proximoPasso(l.estagio, temp), em, manual: false, auto };
}

const RECUSA = /\b(nao tenho (mais )?interesse|sem interesse|desisti|ja fechei com|fechei com outr\w*|vou ficar com outr\w*|nao vamos (seguir|fechar|fazer)|nao quero mais)\b/;
const FECHAR = /\b(vamos fechar|quero fechar|pode(mos)? fechar|fechado entao|bora fechar|quero contratar|vamos contratar|pode comecar|podemos comecar|manda o contrato|envia o contrato|pode mandar o contrato|ja fiz o pix|segue o comprovante|paguei a entrada)\b/;
const NEGOCIA = /\b(desconto|parcel\w*|condic(ao|oes)|consegue (fazer|baixar|melhorar)|abaixar o valor|valor menor|melhorar o preco|em quantas vezes|negociar)\b/;
const COMENTOU = /\b(recebi a proposta|vi a proposta|li a proposta|sobre a proposta|analisei a proposta|olhei a proposta|na proposta)\b/;

/**
 * Sugestão de etapa. A conversa só SUGERE (a equipe aceita ou ignora).
 * Também vira sugestão uma ação registrada que não pôde mudar a etapa porque ela foi escolhida à mão.
 */
export function sugerirEtapa(l: Lead, msgs: Msg[]): Sugestao | null {
  if (l.removido) return null;
  const real = ditas(msgs).filter((m) => !m.is_auto && (m.body || '').trim()).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const ins = real.filter((m) => m.direction === 'in').slice(-6);
  const cands: (Sugestao & { em: string })[] = [];
  const ach = (re: RegExp) => [...ins].reverse().find((m) => re.test(normTxt(m.body)));
  const add = (estagio: Stage, motivo: string, em: string) => cands.push({ estagio, motivo, em, chave: `${estagio}:${em}` });
  const fim = ['fechado', 'perdido'].includes(l.estagio);
  let h = ach(RECUSA); if (h && !fim) add('perdido', 'O cliente disse que não tem interesse', h.created_at);
  h = ach(FECHAR); if (h && !fim) add('fechado', 'O cliente disse que quer fechar', h.created_at);
  h = ach(NEGOCIA); if (h && l.estagio === 'proposta') add('negociacao', 'O cliente está negociando valor ou condição', h.created_at);
  h = ach(COMENTOU); if (h && ix(l.estagio) < ix('proposta')) add('proposta', 'O cliente comentou a proposta', h.created_at);
  cands.sort((a, b) => b.em.localeCompare(a.em));
  if (l.propostaEnviadaEm && ix(l.estagio) < ix('proposta')) cands.push({ estagio: 'proposta', motivo: `Proposta enviada pelo CRM em ${dataHoraBR(l.propostaEnviadaEm)}`, em: l.propostaEnviadaEm, chave: `proposta:${l.propostaEnviadaEm}` });
  const resp = real.filter((m) => m.direction === 'out' && m.channel !== 'manual').pop();
  if (resp && l.estagio === 'novo' && ins.length) cands.push({ estagio: 'conversando', motivo: 'A equipe já respondeu o cliente', em: resp.created_at, chave: `conversando:${l.id}` });
  const s = cands.find((c) => c.chave !== l.sugIgnorada && c.estagio !== l.estagio);
  return s ? { estagio: s.estagio, motivo: s.motivo, chave: s.chave } : null;
}
