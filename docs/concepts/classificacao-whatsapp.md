---
type: Concept
title: Classificação de contatos do WhatsApp
description: Regras que classificam cada conversa por tipo (categoria) e interesse (temperatura) e decidem quem vira lead sozinho.
resource: crm/supabase/functions/_shared/classify.ts, crm/supabase/functions/_shared/temperature.ts, crm/supabase/functions/_shared/wadb.ts
tags: [whatsapp, crm, classificação, leads]
timestamp: 2026-12-01
---

# Categorias (`channel_identities.category`)

| Valor | Rótulo | Cor |
|---|---|---|
| `novo_cliente` | Novo cliente | `#1f9d6b` |
| `orcamento` | Orçamento | `#ff7a1a` |
| `cliente` | Cliente ativo | `#7e3bed` |
| `suporte` | Suporte | `#5b8def` |
| `fornecedor` | Fornecedor/parceiro | `#b08900` |
| `outros` | Outros | `#8a8794` |

# Temperatura (v5 · `temperature.ts`, a mesma no servidor e no app)

| Valor | Rótulo | Cor | Quando |
|---|---|---|---|
| `quente` | Quente | `#e5484d` | pediu a proposta, falou de pagamento/parcelamento, confirmou reunião ("sim/pode ser" logo depois de a equipe propor horário, ou reunião agendada no CRM), disse que quer fechar |
| `morno` | Morno | `#e0a100` | exploratório: perguntou dos serviços, do valor, de orçamento, do prazo |
| `frio` | Frio | `#5b8def` | sinal negativo explícito: recusou, achou caro, adiou, já fechou com outro |
| `sem_dados` | Sem dados suficientes | `#8a8794` | só cumprimento, ou conversa sem sinal de compra |

- Lê as últimas 20 mensagens (cliente **e** equipe); ignora `is_auto` e envios que não saíram.
- **Silêncio sozinho não esfria**: o tempo sem resposta não entra na conta.
- Vale o sinal mais recente (posição na conversa). Positivo dentro de um negativo ("não tenho interesse") é descartado; "achei caro, dá pra parcelar?" conta como negociação.
- Motivo: o sinal mais forte de cada assunto, no máximo 2, na ordem da conversa — ex.: "Pediu orçamento e perguntou sobre parcelamento".
- No app: correção manual em `leads.crm.interesseManual` ("Corrigir" / "Voltar ao automático"). Não há integração de IA: é tudo por regras.
- A etapa é separada: a conversa só **sugere** etapa (Perdido, Fechado, Negociando, Proposta enviada, Conversando). Quem muda a etapa sozinho é ação registrada no CRM (proposta registrada em Documentos, primeira resposta enviada pelo CRM), e nunca uma etapa escolhida à mão.

# Quem vira lead sozinho

- Só `INTERESSADO = ['novo_cliente','orcamento']` e sem recusa (`recusou`). No histórico importado ([whatsapp-sync](../apis/whatsapp-sync.md)), só quem falou nos últimos 30 dias.
- Os outros viram lead pelo botão **Marcar como lead** (`wa_to_lead`).
- Se o número já está em um lead (com ou sem o 9), a conversa entra nele.
- `category_manual = true` → a categoria trocada à mão fica fixa.

Ver [channel_identities](../tables/channel-identities.md).
