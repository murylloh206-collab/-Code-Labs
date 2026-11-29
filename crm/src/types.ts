export type Stage = 'novo' | 'conversando' | 'proposta' | 'negociacao' | 'fechado' | 'perdido';
export const STAGES: { id: Stage; label: string; hint: string }[] = [
  { id: 'novo', label: 'Novo', hint: 'Acabou de chegar' },
  { id: 'conversando', label: 'Conversando', hint: 'Já falamos com a pessoa' },
  { id: 'proposta', label: 'Proposta enviada', hint: 'Aguardando resposta' },
  { id: 'negociacao', label: 'Negociando', hint: 'Ajustando valor e prazo' },
  { id: 'fechado', label: 'Fechado', hint: 'Virou cliente' },
  { id: 'perdido', label: 'Perdido', hint: 'Não deu certo agora' },
];

export type Origin = 'estudio' | 'orcamento' | 'quiz' | 'whatsapp' | 'instagram' | 'indicacao' | 'manual';
export const ORIGINS: Record<Origin, string> = {
  estudio: 'Estúdio do site', orcamento: 'Orçamento do site', quiz: 'Teste do site', whatsapp: 'WhatsApp', instagram: 'Instagram', indicacao: 'Indicação', manual: 'Cadastro manual',
};

export type Note = { id: string; at: string; text: string; kind: 'nota' | 'sistema' };

export type Lead = {
  id: string;
  remoteId?: string;
  createdAt: string;
  updatedAt: string;
  empresa: string;
  contato: string;
  whatsapp: string;
  email: string;
  cidade: string;
  origem: Origin;
  interesse: string; // tipo de solução
  resumo: string; // o que o bot do site já levantou
  respostas: { k: string; v: string }[];
  estagio: Stage;
  valor: number;
  proximoContato: string; // yyyy-mm-dd
  notas: Note[];
  cores?: string[];
  modelo?: string;
  lido: boolean;
  /** interesse definido à mão (travado) e histórico das mudanças de classificação */
  interesseManual?: { nivel: string; motivo: string; proximo: string; travado: boolean; em: string; por: string } | null;
  interesseHist?: { nivel: string; motivo: string; sinais: string[]; em: string }[];
};

export type PostKind = 'feed' | 'reels' | 'stories' | 'carrossel';
export type PostStatus = 'ideia' | 'agendado' | 'publicado';
export type Post = {
  id: string;
  titulo: string;
  legenda: string;
  hashtags: string;
  data: string; // yyyy-mm-dd
  hora: string; // HH:MM
  tipo: PostKind;
  status: PostStatus;
  imagem?: string;
  lembrado?: boolean;
};

export type DocKind = 'proposta' | 'plano' | 'contrato' | 'escopo' | 'entrega' | 'relatorio';
export type Block =
  | { t: 'p'; text: string }
  | { t: 'h3'; text: string }
  | { t: 'ul'; items: string[] }
  | { t: 'table'; head: string[]; rows: string[][]; widths?: number[] }
  | { t: 'callout'; text: string; tone?: 'cinza' | 'lime' | 'amarelo' }
  | { t: 'figure'; src: string; caption: string }
  | { t: 'sign'; left: string; right: string };
export type Section = { id: string; eyebrow: string; title: string; blocks: Block[] };
export type DocData = {
  id: string;
  kind: DocKind;
  leadId?: string;
  titulo: string;
  subtitulo: string;
  cliente: string;
  cidadeData: string;
  rotulo: string; // texto do topo: "PROPOSTA COMERCIAL"
  sections: Section[];
  closing: boolean;
  criadoEm: string;
  atualizadoEm: string;
};

export type Empresa = { nome: string; razao: string; cnpj: string; cidade: string; whatsapp: string; email: string; instagram: string; responsavel: string; site: string };
export type Settings = {
  empresa: Empresa;
  theme: 'claro' | 'escuro';
  notify: boolean;
  intro: boolean;
};

export type Db = {
  leads: Lead[];
  posts: Post[];
  docs: DocData[];
  tasks: Task[];
  templates: TaskTemplate[];
  team: Profile[];
  settings: Settings;
  loaded: boolean;
};

export type Role = 'owner' | 'admin' | 'member';
export const ROLE_LABEL: Record<Role, string> = { owner: 'Admin geral', admin: 'Admin', member: 'Colaborador' };
export type Profile = { id: string; email: string; name: string; role: Role; hidden: boolean; active: boolean; created_at: string };

export type Difficulty = 1 | 2 | 3;
export const DIFF: Record<Difficulty, { label: string; color: string }> = {
  1: { label: 'Fácil', color: '#1f9d6b' },
  2: { label: 'Média', color: '#e0a100' },
  3: { label: 'Difícil', color: '#e5484d' },
};
export type Task = {
  id: string; title: string; description: string; assignee: string; created_by: string | null;
  difficulty: Difficulty; due_date: string; status: 'todo' | 'done'; done_at: string | null; note: string;
  template_id: string | null; created_at: string; updated_at: string;
};
export type TaskTemplate = { id: string; title: string; description: string; assignee: string; difficulty: Difficulty; repeat: 'daily' | 'weekdays'; active: boolean; created_at: string };

export type SiteEvent = { kind: string; created_at: string; session: string; page: string; meta: Record<string, unknown> | null };
