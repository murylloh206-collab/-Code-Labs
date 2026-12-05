// Temperatura do lead lida na conversa (regras explicáveis, sem IA).
// Lógica pura: roda no servidor (Deno) e no app (Vite), e é testada no Node.
// O texto das mensagens é tratado só como dado: procuramos expressões, nunca seguimos instruções.
//
// Regras:
//   · Quente  = pediu a proposta formal, falou de pagamento, confirmou reunião ou quer fechar.
//   · Morno   = interesse exploratório: perguntou dos serviços, de valores ou de prazo.
//   · Frio    = sinal negativo explícito: recusou, achou caro, adiou ou já fechou com outro.
//   · Sem dados suficientes = só cumprimento ou pouco contexto.
//   · Silêncio sozinho NÃO esfria o lead: o tempo sem resposta não entra na conta.
//   · Vale o sinal mais recente: um "não tenho interesse" depois de pedir orçamento esfria;
//     um pedido de proposta depois de um "agora não" volta a esquentar.

export type Temp = 'quente' | 'morno' | 'frio' | 'sem_dados';
export type TMsg = { direction: 'in' | 'out'; body: string; created_at: string; is_auto?: boolean | null };
export type TempResult = { temp: Temp; motivo: string; sinais: string[]; em: string | null; recusou: boolean };

export const TEMP: Record<Temp, { rotulo: string; cor: string }> = {
  quente: { rotulo: 'Quente', cor: '#e5484d' },
  morno: { rotulo: 'Morno', cor: '#e0a100' },
  frio: { rotulo: 'Frio', cor: '#5b8def' },
  sem_dados: { rotulo: 'Sem dados suficientes', cor: '#8a8794' },
};
/** valores antigos guardados no banco (antes de 12/2026) */
export const TEMP_LEGADO: Record<string, Temp> = { alto: 'quente', medio: 'morno', baixo: 'frio', recusou: 'frio', reuniao: 'quente', aguardando: 'morno', sem_retorno: 'sem_dados' };
export const asTemp = (v: string | null | undefined): Temp | null => (!v ? null : v in TEMP ? (v as Temp) : TEMP_LEGADO[v] || null);

export const normTxt = (t: string) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

type Regra = { re: RegExp; forca: 3 | 2 | -1; frase: string; tema: string };
// força 3 = quente · 2 = morno · -1 = frio. A ordem dentro de cada grupo define a frase mostrada.
const CLIENTE: Regra[] = [
  { re: /\b(manda|mande|me (manda|envia|passa)|envia|enviar|quero|queria|gostaria de receber|aguardo|pode mandar)\b.{0,25}\bproposta\b|\bproposta (formal|por escrito|detalhada|completa)\b/, forca: 3, frase: 'pediu a proposta', tema: 'proposta' },
  { re: /\b(parcel\w*|em quantas vezes|quantas vezes)\b/, forca: 3, frase: 'perguntou sobre parcelamento', tema: 'pagamento' },
  { re: /\b(forma(s)? de pagamento|como (eu )?(pago|faco o pagamento|funciona o pagamento)|pix|boleto|cartao de credito|no cartao|entrada de|valor da entrada|nota fiscal)\b/, forca: 3, frase: 'falou sobre a forma de pagamento', tema: 'pagamento' },
  { re: /\b(vamos fechar|quero fechar|pode(mos)? fechar|fechado entao|bora fechar|quero contratar|vamos contratar|pode comecar|podemos comecar|manda o contrato|envia o contrato|pode mandar o contrato)\b/, forca: 3, frase: 'disse que quer fechar', tema: 'fechar' },
  { re: /\b(confirmad[oa]|confirmo|combinado|marcado|pode ser|perfeito)\b.{0,40}(\breuniao\b|\bhorario\b|\bas \d{1,2}\b|\b\d{1,2} ?h\b|\b\d{1,2}:\d{2}\b)|\b(reuniao|call|demonstracao) (esta |ta )?(confirmad|marcad|agendad)\w*/, forca: 3, frase: 'confirmou a reunião', tema: 'reuniao' },
  { re: /\b(or[cç]amento|orcamentos)\b/, forca: 2, frase: 'pediu orçamento', tema: 'preco' },
  { re: /\b(quanto (custa|fica|sai|e|cobra\w*)|qual (o |e o )?(valor|preco)|valores|precos?|tabela de precos)\b/, forca: 2, frase: 'perguntou o valor', tema: 'preco' },
  { re: /\b(prazo|quanto tempo|em quantos dias|pra quando|para quando)\b/, forca: 2, frase: 'perguntou sobre o prazo', tema: 'prazo' },
  { re: /\b(reuniao|agendar|marcar uma|demonstracao|apresentacao|chamada de video|uma call)\b/, forca: 2, frase: 'quer conversar sobre o projeto', tema: 'reuniao' },
  { re: /\b(voces fazem|vcs fazem|voces trabalham com|tenho interesse|me interessei|gostaria de (saber|um|uma|fazer|ter)|queria (saber|um|uma|fazer|ter)|preciso de (um|uma)|quero (um|uma) (site|sistema|app|aplicativo|loja|crm|landing)|como funciona|vi o (anuncio|instagram|site|post)|vi voces|mais informac\w*)\b/, forca: 2, frase: 'perguntou sobre os serviços', tema: 'servicos' },
  { re: /\b(nao tenho interesse|sem interesse|nao quero mais|nao vamos (seguir|fechar|fazer)|desisti|ja fechei com|fechei com outr\w*|vou ficar com outr\w*|pode me tirar|para de mandar|nao precisa mais)\b/, forca: -1, frase: 'disse que não tem interesse', tema: 'recusa' },
  { re: /\b(muito caro|ta caro|esta caro|achei caro|fora do (meu )?orcamento|nao cabe no (meu )?orcamento)\b/, forca: -1, frase: 'achou caro', tema: 'caro' },
  { re: /\b(nao e o momento|nao e pra agora|mais pra frente|ano que vem|deixa pra depois|vou deixar pra depois|agora nao da|so (estou |to )?pesquisando)\b/, forca: -1, frase: 'adiou a decisão', tema: 'adiou' },
];
// o que a equipe já fez na conversa dá contexto (não é sinal de interesse do cliente sozinho)
const EQUIPE_PROPOSTA = /\b(segue (a |nossa )?proposta|enviei (a |nossa )?proposta|mandei (a |nossa )?proposta|te (enviei|mandei) a proposta|proposta (em anexo|segue))\b/;
const EQUIPE_HORARIO = /\b(reuniao|horario|agendar|marcar|demonstracao|call|apresentacao)\b/;
const SIM = /^\s*(sim|pode ser|pode|combinado|fechado|confirmado|confirmo|perfeito|otimo|beleza|blz|ok|okay|claro|com certeza|bora|vamos|esta otimo|ta otimo|ta bom|esta bom|show)\b/;
const CUMPRIMENTO = /\b(oi+|ola|opa|e ai|bom dia|boa tarde|boa noite|tudo bem|tudo bom|td bem|como vai|obrigad[oa]|valeu|vlw|ok|okay|blz|beleza|show|top|kk+|rs+|hum+|ah+)\b/g;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "perguntou sobre os serviços" + "perguntou sobre o prazo" → "perguntou sobre os serviços e o prazo" */
function juntar(fs: string[]): string {
  if (fs.length <= 1) return fs[0] || '';
  const [a, b] = fs.map((f) => f.split(' '));
  let k = 0; while (k < a.length - 1 && k < b.length - 1 && a[k] === b[k]) k++;
  return `${fs[0]} e ${b.slice(k).join(' ')}`;
}

/** Classifica a conversa olhando as últimas 20 mensagens (cliente e equipe). */
export function classifyTemperature(all: TMsg[]): TempResult {
  const msgs = all.filter((m) => m && !m.is_auto && (m.body || '').trim()).sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(-20);
  const ins = msgs.filter((m) => m.direction === 'in');
  const res = (temp: Temp, frases: string[], em: string | null, recusou = false, motivo?: string): TempResult =>
    ({ temp, motivo: motivo || cap(juntar(frases)), sinais: frases, em, recusou });
  if (!ins.length) return res('sem_dados', [], null, false, 'O cliente ainda não escreveu');

  // sinais do cliente, em ordem (pos = mensagem + lugar no texto, para "achei caro, dá pra parcelar?")
  type Hit = { forca: number; frase: string; tema: string; em: string; pos: number; ord: number };
  const hits: Hit[] = [];
  msgs.forEach((m, i) => {
    const t = normTxt(m.body);
    if (m.direction !== 'in') return;
    const aqui: (Hit & { fim: number })[] = [];
    CLIENTE.forEach((r, ord) => { const x = r.re.exec(t); if (x) aqui.push({ forca: r.forca, frase: r.frase, tema: r.tema, em: m.created_at, pos: i * 100000 + x.index, fim: i * 100000 + x.index + x[0].length, ord }); });
    // "não tenho interesse" não vale como "tenho interesse": positivo dentro de um negativo é descartado
    const negs = aqui.filter((h) => h.forca < 0);
    hits.push(...aqui.filter((h) => h.forca < 0 || !negs.some((n) => h.pos >= n.pos && h.pos < n.fim)));
    // "sim / pode ser" logo depois de a equipe propor um horário = reunião confirmada
    const antes = msgs.slice(0, i).reverse().find((x) => x.direction === 'out');
    if (antes && EQUIPE_HORARIO.test(normTxt(antes.body)) && SIM.test(t)) hits.push({ forca: 3, frase: 'confirmou a reunião', tema: 'reuniao', em: m.created_at, pos: i * 100000, ord: -1 });
  });
  const propostaEnviada = msgs.some((m) => m.direction === 'out' && EQUIPE_PROPOSTA.test(normTxt(m.body)));

  if (!hits.length) {
    const conteudo = normTxt(ins.map((m) => m.body).join(' ')).replace(CUMPRIMENTO, ' ').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2);
    return res('sem_dados', [], ins[ins.length - 1].created_at, false,
      conteudo.length < 4 ? 'Só cumprimentou, ainda sem contexto' : propostaEnviada ? 'Recebeu a proposta e ainda não comentou' : 'A conversa ainda não mostra interesse de compra');
  }
  // o sinal mais recente decide entre esquentar e esfriar
  const ultimoNeg = hits.filter((h) => h.forca < 0).sort((a, b) => a.pos - b.pos).pop();
  const positivos = hits.filter((h) => h.forca > 0 && (!ultimoNeg || h.pos > ultimoNeg.pos)).sort((a, b) => a.pos - b.pos);
  if (ultimoNeg && !positivos.length) {
    const negs = [...new Set(hits.filter((h) => h.forca < 0 && h.em >= ultimoNeg.em).sort((a, b) => a.pos - b.pos).map((h) => h.frase))];
    return res('frio', negs, ultimoNeg.em, negs.includes('disse que não tem interesse'));
  }
  const max = Math.max(...positivos.map((h) => h.forca));
  // motivo: o sinal mais forte de cada assunto, os 2 assuntos mais fortes, na ordem em que apareceram
  const porTema = new Map<string, Hit>();
  const msgIx = (h: Hit) => Math.floor(h.pos / 100000);
  // no mesmo assunto: o sinal mais forte; empate → a mensagem mais recente e, nela, a regra mais específica
  for (const h of positivos) { const c = porTema.get(h.tema); if (!c || h.forca > c.forca || (h.forca === c.forca && (msgIx(h) > msgIx(c) || (msgIx(h) === msgIx(c) && h.ord < c.ord)))) porTema.set(h.tema, h); }
  const frases = [...porTema.values()].sort((a, b) => b.forca - a.forca || b.pos - a.pos).slice(0, 2).sort((a, b) => a.pos - b.pos).map((h) => h.frase);
  const em = positivos[positivos.length - 1].em;
  return res(max >= 3 ? 'quente' : 'morno', frases, em);
}
