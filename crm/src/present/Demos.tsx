/**
 * Demonstrações animadas da apresentação (dados de exemplo, sempre rotulados).
 * Cada demo recebe o passo atual e desenha aquele momento do fluxo.
 */
import React from 'react';

const CARS = [
  { m: 'Fiat Toro Freedom', a: '2022', km: '38.500 km', p: 129900, c: ['#2b2f3a', '#5b6475'] },
  { m: 'VW T-Cross Comfortline', a: '2021', km: '41.200 km', p: 112900, c: ['#6d1f2b', '#b84a55'] },
  { m: 'Jeep Renegade Sport', a: '2020', km: '55.000 km', p: 94900, c: ['#1f3d2b', '#4f8a62'] },
  { m: 'Toyota Corolla XEi', a: '2019', km: '62.300 km', p: 109900, c: ['#c9ccd3', '#8d929c'] },
  { m: 'Honda HR-V EXL', a: '2021', km: '33.800 km', p: 124500, c: ['#1d2b4f', '#4a6bb0'] },
  { m: 'Chevrolet Onix LT', a: '2022', km: '24.100 km', p: 79900, c: ['#e9e9ec', '#b9bcc4'] },
];
const fmt = (n: number) => 'R$ ' + n.toLocaleString('pt-BR');

function Car({ c, big }: { c: string[]; big?: boolean }) {
  return (
    <svg viewBox="0 0 220 110" className={'car' + (big ? ' big' : '')} aria-hidden="true">
      <defs><linearGradient id={'g' + c[0]} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={c[1]} /><stop offset="1" stopColor={c[0]} /></linearGradient></defs>
      <path d="M18 74 C20 58 34 52 52 50 L78 34 C86 28 96 26 108 26 L146 26 C160 26 170 32 180 42 L192 52 C204 54 210 60 210 72 L210 80 L18 80 Z" fill={`url(#g${c[0]})`} />
      <path d="M84 36 L104 32 L142 32 C152 32 160 36 168 46 L92 48 Z" fill="rgba(255,255,255,.55)" />
      <circle cx="62" cy="80" r="15" fill="#15151a" /><circle cx="62" cy="80" r="6" fill="#9a9ca4" />
      <circle cx="170" cy="80" r="15" fill="#15151a" /><circle cx="170" cy="80" r="6" fill="#9a9ca4" />
    </svg>
  );
}

function Browser({ url, children }: { url: string; children: React.ReactNode }) {
  return (
    <div className="dm-browser">
      <div className="dm-bar"><i /><i /><i /><span>{url}</span></div>
      <div className="dm-page">{children}</div>
    </div>
  );
}

export function SiteCatalogo({ step, loja }: { step: number; loja: string }) {
  const found = step >= 0;
  return (
    <Browser url={`${slug(loja)}.com.br`}>
      <div className="dm-site-h"><b>{loja}</b><span>Seminovos com procedência</span></div>
      <div className="dm-search"><span className="typing" data-on={found}>{found ? 'Toro' : ''}</span><em>Buscar</em></div>
      <div className={'dm-grid' + (step >= 1 ? ' dim' : '')}>
        {CARS.map((c, i) => (
          <div key={c.m} className={'dm-card' + (i === 0 ? ' hit' : found ? ' fade' : '')}>
            <Car c={c.c} /><b>{c.m}</b><small>{c.a} · {c.km}</small><strong>{fmt(c.p)}</strong>
          </div>
        ))}
      </div>
      <div className={'dm-detail' + (step >= 1 ? ' on' : '')}>
        <div className="dm-photos"><Car c={CARS[0].c} big /><div className="thumbs"><i /><i /><i /><i /></div></div>
        <div className="dm-info">
          <b>{CARS[0].m}</b><small>{CARS[0].a} · {CARS[0].km} · Automático · Flex</small>
          <strong>{fmt(CARS[0].p)}</strong>
          <span className={'dm-wa' + (step >= 2 ? ' pulse' : '')}>Chamar no WhatsApp</span>
          <div className={'dm-bubble' + (step >= 2 ? ' on' : '')}>Olá! Tenho interesse no {CARS[0].m} {CARS[0].a}. Ainda está disponível?</div>
        </div>
      </div>
    </Browser>
  );
}

export function SitePainel({ step, loja }: { step: number; loja: string }) {
  const preco = step >= 1 ? 124900 : 129900;
  const vendido = step >= 2;
  return (
    <div className="dm-split">
      <div className="dm-panel">
        <div className="dm-panel-h"><b>Painel da loja</b><span className="dm-btn">+ Adicionar veículo</span></div>
        <div className={'dm-form' + (step === 0 ? ' on' : '')}>
          <label>Modelo<span className="typing" data-on={step === 0}>Fiat Toro Freedom 2022</span></label>
          <label>Preço<span>R$ 129.900</span></label>
          <label>Fotos<span>4 fotos enviadas</span></label>
        </div>
        <table className="dm-table"><tbody>
          <tr className="new"><td>Fiat Toro Freedom 2022</td><td className={step === 1 ? 'flash' : ''}>{fmt(preco)}</td><td><span className={'dm-st ' + (vendido ? 'sold' : 'ok')}>{vendido ? 'Vendido' : 'No site'}</span></td></tr>
          <tr><td>VW T-Cross 2021</td><td>{fmt(112900)}</td><td><span className="dm-st ok">No site</span></td></tr>
          <tr><td>Jeep Renegade 2020</td><td>{fmt(94900)}</td><td><span className="dm-st ok">No site</span></td></tr>
        </tbody></table>
      </div>
      <div className="dm-arrow">→</div>
      <Browser url={`${slug(loja)}.com.br`}>
        <div className="dm-site-h"><b>{loja}</b><span>Estoque atualizado na hora</span></div>
        <div className="dm-grid g2">
          <div className={'dm-card hit' + (vendido ? ' gone' : '')}><Car c={CARS[0].c} /><b>{CARS[0].m}</b><small>2022</small><strong className={step === 1 ? 'flash' : ''}>{fmt(preco)}</strong></div>
          {CARS.slice(1, 4).map((c) => <div key={c.m} className="dm-card"><Car c={c.c} /><b>{c.m}</b><small>{c.a}</small><strong>{fmt(c.p)}</strong></div>)}
        </div>
      </Browser>
    </div>
  );
}

export function CrmFluxo({ step }: { step: number }) {
  return (
    <div className="dm-flow">
      <div className={'dm-node' + (step >= 0 ? ' on' : '')}>
        <small>Site</small>
        <div className="dm-mini-form"><b>Tenho interesse</b><span>Marcos Silva</span><span>(35) 9 9999-0000</span><span>Fiat Toro 2022</span><em>Enviar</em></div>
      </div>
      <div className={'dm-link' + (step >= 1 ? ' on' : '')} />
      <div className={'dm-node' + (step >= 1 ? ' on' : '')}>
        <small>CRM · Novos</small>
        <div className={'dm-lead' + (step >= 1 ? ' in' : '')}><b>Marcos Silva</b><span>Fiat Toro 2022 · pelo site</span><em className="tag">Novo</em>
          <div className={'dm-owner' + (step >= 2 ? ' on' : '')}><i>C</i>Carlos assumiu</div>
        </div>
      </div>
      <div className={'dm-link' + (step >= 3 ? ' on' : '')} />
      <div className={'dm-node' + (step >= 3 ? ' on' : '')}>
        <small>Agenda do vendedor</small>
        <div className={'dm-cal' + (step >= 3 ? ' in' : '')}><b>Amanhã · 10:00</b><span>Retornar Marcos sobre o Toro</span><em>Lembrete 30 min antes</em></div>
      </div>
    </div>
  );
}

export function WhatsCrm({ step }: { step: number }) {
  return (
    <div className="dm-flow">
      <div className="dm-node on"><small>WhatsApp do cliente</small>
        <div className="dm-chat"><p className="in">Boa tarde! O Toro ainda está aí?</p>{step >= 2 && <p className="out">Está sim! Posso te mandar mais fotos?</p>}</div></div>
      <div className={'dm-link' + (step >= 1 ? ' on' : '')} />
      <div className={'dm-node' + (step >= 1 ? ' on' : '')}><small>Histórico no CRM</small>
        <div className="dm-chat crm"><p className="in">Boa tarde! O Toro ainda está aí?</p>{step >= 2 && <p className="out">Está sim! Posso te mandar mais fotos? <em>enviado pelo CRM</em></p>}</div></div>
    </div>
  );
}

export function SobMedida({ step, modulos }: { step: number; modulos: string[] }) {
  const mods = modulos.length ? modulos : ['Estoque', 'Comissões', 'Relatórios por vendedor'];
  return (
    <div className="dm-mods">
      {mods.map((m, i) => (
        <div key={m} className={'dm-mod' + (i <= step ? ' on' : '')} style={{ transitionDelay: `${i * 60}ms` }}>
          <span>{i + 1}</span><b>{m}</b>
          <div className="dm-mod-bars"><i style={{ width: `${40 + ((i * 23) % 50)}%` }} /><i style={{ width: `${30 + ((i * 37) % 60)}%` }} /><i style={{ width: `${55 + ((i * 11) % 40)}%` }} /></div>
        </div>
      ))}
    </div>
  );
}

function slug(s: string) { return (s || 'sualoja').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 24) || 'sualoja'; }
