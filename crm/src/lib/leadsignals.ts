/** Sinais para o indicador de interesse: últimas mensagens e reuniões de cada lead. */
import { useEffect, useMemo, useState } from 'react';
import type { Lead } from '../types';
import { sb } from './supa';
import { useLive } from './live';
import { classify, NIVEL, type Interesse, type Msg, type Nivel, type Reuniao } from './interest';

type Row = Msg & { lead_id: string };
let cache: Row[] | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
export async function loadSignals(force = false) {
  if (loading && !force) return loading;
  loading = (async () => {
    const { data } = await sb().from('messages').select('lead_id,direction,body,created_at').order('created_at', { ascending: false }).limit(1500);
    cache = (data as Row[]) || [];
    listeners.forEach((f) => f());
  })();
  return loading;
}

export function useInterest(leads: Lead[]): Map<string, Interesse> {
  const [, setV] = useState(0);
  const meetings = useLive<Reuniao & { lead_id: string }>('meetings').rows;
  useEffect(() => { const f = () => setV((x) => x + 1); listeners.add(f); if (!cache) void loadSignals(); return () => { listeners.delete(f); }; }, []);
  return useMemo(() => {
    const byLead = new Map<string, Msg[]>();
    (cache || []).forEach((m) => { if (!byLead.has(m.lead_id)) byLead.set(m.lead_id, []); byLead.get(m.lead_id)!.push(m); });
    const out = new Map<string, Interesse>();
    leads.forEach((l) => {
      const auto = classify(l, byLead.get(l.id) || [], meetings.filter((m) => m.lead_id === l.id));
      const man = l.interesseManual;
      out.set(l.id, man && man.travado ? { ...auto, nivel: man.nivel as Nivel, rotulo: NIVEL[man.nivel as Nivel]?.rotulo || auto.rotulo, motivo: man.motivo, proximo: man.proximo, em: man.em, manual: true, travado: true } : auto);
    });
    return out;
  }, [leads, meetings, cache]); // eslint-disable-line
}
