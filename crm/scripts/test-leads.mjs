// Testes das regras de leads (sem banco): node --test scripts/test-leads.mjs  (Node 23.6+ lê .ts direto)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyTemperature } from '../supabase/functions/_shared/temperature.ts';
import { classifyChat } from '../supabase/functions/_shared/classify.ts';
import { isAutoReply } from '../supabase/functions/_shared/wadb.ts';
import { phoneKey, phoneVariants } from '../supabase/functions/_shared/whatsapp.ts';

let t0 = Date.parse('2026-11-20T12:00:00Z');
const conv = (...pares) => pares.map(([direction, body], i) => ({ direction, body, created_at: new Date(t0 + i * 60000).toISOString() }));

test('só cumprimento → Sem dados suficientes', () => {
  const r = classifyTemperature(conv(['in', 'Oi, bom dia! Tudo bem?']));
  assert.equal(r.temp, 'sem_dados');
  assert.equal(r.motivo, 'Só cumprimentou, ainda sem contexto');
});

test('pergunta inicial sobre os serviços → Morno (exploratório)', () => {
  const r = classifyTemperature(conv(['in', 'Boa tarde, vocês fazem site para loja de roupas?']));
  assert.equal(r.temp, 'morno');
  assert.equal(r.motivo, 'Perguntou sobre os serviços');
});

test('orçamento + parcelamento → Quente com o motivo do exemplo', () => {
  const r = classifyTemperature(conv(['in', 'Queria um orçamento do site. Dá pra parcelar no cartão?']));
  assert.equal(r.temp, 'quente');
  assert.equal(r.motivo, 'Pediu orçamento e perguntou sobre parcelamento');
});

test('pedido de proposta formal e pagamento → Quente', () => {
  const r = classifyTemperature(conv(['in', 'Gostei! Me manda a proposta por escrito?'], ['out', 'Claro, envio hoje.'], ['in', 'Qual a forma de pagamento? Aceita pix?']));
  assert.equal(r.temp, 'quente');
  assert.equal(r.motivo, 'Pediu a proposta e falou sobre a forma de pagamento');
});

test('"sim" depois de a equipe propor horário = reunião confirmada', () => {
  const r = classifyTemperature(conv(['in', 'Tenho interesse no sistema'], ['out', 'Podemos marcar uma reunião amanhã às 10h?'], ['in', 'Pode ser, combinado']));
  assert.equal(r.temp, 'quente');
  assert.match(r.motivo, /confirmou a reunião/);
});

test('silêncio sozinho não esfria: conversa antiga continua Quente', () => {
  t0 = Date.parse('2025-01-10T12:00:00Z');
  const r = classifyTemperature(conv(['in', 'Quanto custa? Dá pra parcelar em 6x?']));
  t0 = Date.parse('2026-11-20T12:00:00Z');
  assert.equal(r.temp, 'quente');
});

test('recusa depois do interesse → Frio; interesse depois da recusa → volta a esquentar', () => {
  const frio = classifyTemperature(conv(['in', 'Quanto fica o site?'], ['out', 'Fica R$ 1.200'], ['in', 'Achei caro, não tenho interesse agora']));
  assert.equal(frio.temp, 'frio');
  assert.equal(frio.recusou, true);
  const volta = classifyTemperature(conv(['in', 'Não é o momento'], ['in', 'Mudei de ideia, me manda a proposta']));
  assert.equal(volta.temp, 'quente');
});

test('"achei caro, dá pra parcelar?" é negociação, não recusa', () => {
  const r = classifyTemperature(conv(['in', 'Achei caro, dá pra parcelar em 10x?']));
  assert.equal(r.temp, 'quente');
});

test('mensagem automática não conta como conversa', () => {
  const r = classifyTemperature([{ direction: 'out', body: 'Olá! Recebemos sua mensagem e já respondemos.', created_at: '2026-11-20T12:00:01Z', is_auto: true }, { direction: 'in', body: 'Oi', created_at: '2026-11-20T12:00:00Z' }]);
  assert.equal(r.temp, 'sem_dados');
});

test('conversa com conteúdo mas sem sinal de compra → Sem dados suficientes', () => {
  const r = classifyTemperature(conv(['in', 'Vi que vocês mudaram de endereço, onde fica agora a sala nova de vocês?']));
  assert.equal(r.temp, 'sem_dados');
});

test('categoria continua funcionando e usa a temperatura nova', () => {
  const c = classifyChat(conv(['in', 'Quanto custa um site? Aceita boleto?']));
  assert.equal(c.categoria, 'orcamento');
  assert.equal(c.interesse, 'quente');
  assert.equal(c.recusou, false);
});

test('resposta automática: texto cadastrado ou instantânea; resposta humana não', () => {
  const autos = ['Olá! Obrigado pelo contato. Em breve retornamos.'];
  assert.equal(isAutoReply('Olá! Obrigado pelo contato. Em breve retornamos.', autos, 120), true);
  assert.equal(isAutoReply('Oi! Tudo certo, já te mando os valores', autos, 2), true);
  assert.equal(isAutoReply('Oi! Tudo certo, já te mando os valores', autos, 95), false);
  assert.equal(isAutoReply('Oi! Tudo certo', [], null), false);
});

test('mesmo número com ou sem o 9 tem a mesma chave', () => {
  assert.equal(phoneKey('5519995952224'), phoneKey('(19) 9595-2224'));
  assert.equal(phoneKey('19995952224'), '1995952224');
});

test('variações do mesmo celular (com e sem o 9) para reaproveitar o contato', () => {
  assert.deepEqual(phoneVariants('5519988887777'), ['5519988887777', '551988887777']);
  assert.deepEqual(phoneVariants('551988887777'), ['551988887777', '5519988887777']);
  assert.deepEqual(phoneVariants('551932221111'), ['551932221111']); // fixo: sem variação
});
