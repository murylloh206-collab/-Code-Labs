// Classificação das conversas do WhatsApp por regras explicáveis (sem IA).
// Usado no servidor (webhook e sincronização) e na tela. Roda no Deno, no Node e no navegador.
// O texto das mensagens é só dado: procuramos palavras, nunca seguimos instruções escritas nele.
// Categoria = de que se trata a conversa. Temperatura = quanto o contato quer comprar (temperature.ts).
import { classifyTemperature, normTxt, TEMP, type Temp, type TMsg } from './temperature.ts';

export type Categoria = 'novo_cliente' | 'orcamento' | 'cliente' | 'suporte' | 'fornecedor' | 'outros';
export type Temperatura = Temp;
export type CMsg = TMsg;
export type Classificacao = { categoria: Categoria; interesse: Temperatura; motivo: string; recusou: boolean };

export const CATEGORIA: Record<Categoria, { rotulo: string; cor: string }> = {
  novo_cliente: { rotulo: 'Novo cliente', cor: '#1f9d6b' },
  orcamento: { rotulo: 'Orçamento', cor: '#ff7a1a' },
  cliente: { rotulo: 'Cliente ativo', cor: '#7e3bed' },
  suporte: { rotulo: 'Suporte', cor: '#5b8def' },
  fornecedor: { rotulo: 'Fornecedor/parceiro', cor: '#b08900' },
  outros: { rotulo: 'Outros', cor: '#8a8794' },
};
export const TEMPERATURA = TEMP;
/** categorias que contam como "interessado": viram lead sozinhas */
export const INTERESSADO: Categoria[] = ['novo_cliente', 'orcamento'];

const FORNECEDOR = /\b(sou representante|representante comercial|fornecedor|fornecemos|parceria|proposta de parceria|patrocinio|divulgacao paga|trabalho com (trafego|marketing|seo)|ofere[cs]o (meus|nossos) servicos|minha agencia|nossa agencia|curriculo|vaga de emprego|vagas?\b.*\b(dev|programador)|cobranca|boleto em aberto da sua)\b/;
const SUPORTE = /\b(erro|bug|nao (esta |ta )?funciona\w*|parou de funcionar|travou|travando|caiu|fora do ar|nao (consigo|to conseguindo|estou conseguindo) (entrar|acessar|logar)|esqueci (a|minha) senha|suporte|problema no (site|sistema|app)|deu problema|ajuda com o (site|sistema|app))\b/;
const ORCAMENTO = /\b(or[cç]amentos?|quanto (custa|fica|sai|e|cobra\w*)|valor(es)?|pre[cç]os?|proposta|parcel\w*|pix|boleto|forma de pagamento|pagamento|mensalidade|investimento)\b/;
const NOVO = /\b(site|sistema|aplicativo|app|crm|loja virtual|e-?commerce|landing( page)?|cardapio digital|catalogo|automacao|chatbot|software|voces fazem|vcs fazem|tenho interesse|gostaria de (saber|um|uma|fazer)|queria (um|uma|saber|fazer)|preciso de (um|uma)|vi o (anuncio|instagram|site)|vi voces)\b/;

/**
 * Classifica a conversa: tipo (categoria) e temperatura do interesse.
 * leadFechado: o contato já é cliente (lead em "fechado"); vira "Cliente ativo" ou "Suporte".
 */
export function classifyChat(msgs: CMsg[], opts: { leadFechado?: boolean } = {}): Classificacao {
  const ins = msgs.filter((m) => m.direction === 'in' && !m.is_auto).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const recente = normTxt(ins.slice(0, 8).map((m) => m.body).join(' \n '));

  let categoria: Categoria;
  if (opts.leadFechado) categoria = SUPORTE.test(recente) ? 'suporte' : 'cliente';
  else if (!ins.length) categoria = 'outros';
  else if (FORNECEDOR.test(recente)) categoria = 'fornecedor';
  else if (SUPORTE.test(recente)) categoria = 'suporte';
  else if (ORCAMENTO.test(recente)) categoria = 'orcamento';
  else if (NOVO.test(recente)) categoria = 'novo_cliente';
  else categoria = 'outros';

  const t = classifyTemperature(msgs);
  return { categoria, interesse: t.temp, motivo: t.motivo, recusou: t.recusou };
}
