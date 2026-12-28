import {z} from 'zod';

export const sicifEstadosExecucao = [
  'Não Iniciado',
  'Iniciado',
  'Em Andamento',
  'Concluído',
  'Suspenso',
  'Cancelado',
] as const;
export type SicifEstadoExecucao = typeof sicifEstadosExecucao[number];

export const sicifEstadosProduto = [
  'Planeado',
  'Em Elaboração',
  'Submetido',
  'Em Revisão',
  'Publicado/Entregue',
] as const;
export type SicifEstadoProduto = typeof sicifEstadosProduto[number];

export const sicifTiposResultado = [
  'Artigo Científico (Indexado)',
  'Artigo Científico (Não Indexado)',
  'Relatório Técnico',
  'Guia/Manual',
  'Trabalho Final de Curso',
  'Dissertação de Mestrado',
  'Tese de Doutoramento',
  'Boletim Oficial',
  'Base de dados',
  'Policy Brief',
  'Poster/Comunicação Oral',
  'Protocolo de Investigação',
] as const;

export const sicifPilares = [
  {
    id: 'p1',
    nome: 'Pilar 1 — Investigação para Políticas de Saúde',
    linhas: ['Sistemas e Serviços de Saúde', 'Políticas e Governança em Saúde', 'Economia da Saúde e Financiamento'],
  },
  {
    id: 'p2',
    nome: 'Pilar 2 — Investigação em Saúde Pública',
    linhas: ['Epidemiologia e Vigilância', 'Saúde Ambiental e Ocupacional'],
  },
  {
    id: 'p3',
    nome: 'Pilar 3 — Investigação Biomédica e Clínica',
    linhas: ['Investigação Biomédica Laboratorial', 'Investigação Clínica e Translacional'],
  },
] as const;

export const sicifEixosANIS = [
  {
    id: 'e1',
    nome: 'Eixo 1 — Doenças Transmissíveis',
    linhas: ['Tuberculose', 'VIH/SIDA', 'Malária', 'Hepatites Virais', 'Doenças Tropicais Negligenciadas', 'Infeções Respiratórias Agudas', 'Doenças Diarreicas', 'Resistência Antimicrobiana'],
  },
  {
    id: 'e2',
    nome: 'Eixo 2 — Doenças Não Transmissíveis',
    linhas: ['Doenças Cardiovasculares', 'Diabetes', 'Cancro', 'Doenças Respiratórias Crónicas', 'Saúde Mental', 'Doenças Renais', 'Drepanocitose'],
  },
  {
    id: 'e3',
    nome: 'Eixo 3 — Saúde Materna, Neonatal e Infantil',
    linhas: ['Saúde Materna', 'Saúde Neonatal', 'Saúde Infantil', 'Saúde Reprodutiva', 'Nutrição Materno-Infantil'],
  },
  {
    id: 'e4',
    nome: 'Eixo 4 — Nutrição e Segurança Alimentar',
    linhas: ['Segurança Alimentar', 'Nutrição Comunitária', 'Qualidade dos Alimentos', 'Contaminantes Alimentares'],
  },
  {
    id: 'e5',
    nome: 'Eixo 5 — Saúde Ambiental',
    linhas: ['Qualidade da Água', 'Saneamento Básico', 'Poluição e Saúde', 'Mudanças Climáticas e Saúde', 'Saúde Ocupacional'],
  },
  {
    id: 'e6',
    nome: 'Eixo 6 — Sistemas e Serviços de Saúde',
    linhas: ['Acesso e Cobertura', 'Qualidade dos Cuidados', 'Recursos Humanos para Saúde', 'Financiamento da Saúde', 'Governança e Liderança', 'Tecnologias e Inovação em Saúde'],
  },
  {
    id: 'e7',
    nome: 'Eixo 7 — Determinantes Sociais da Saúde',
    linhas: ['Pobreza e Saúde', 'Educação e Literacia em Saúde', 'Género e Saúde', 'Equidade em Saúde', 'Migração e Saúde'],
  },
] as const;

export const sicifProjectSchema = z.object({
  nome: z.string().trim().min(2).max(500),
  departamento: z.string().trim().max(255).default('Investigação, Ciência, Inovação e Formação'),
  pilar_estrategico: z.string().trim().max(255).default(''),
  linha_pesquisa_insp: z.string().trim().max(255).default(''),
  eixo_anis: z.string().trim().max(255).default(''),
  linha_investigacao_anis: z.string().trim().max(255).default(''),
  investigadores_principais: z.array(z.string().trim().min(1).max(160)).default([]),
  localidade_implementacao: z.string().trim().max(255).default(''),
  duracao_projeto: z.string().trim().max(100).default(''),
  data_inicio: z.string().date().nullable().default(null),
  data_termino: z.string().date().nullable().default(null),
  parceiros: z.array(z.string().trim().min(1).max(160)).default([]),
  fontes_financiamento: z.array(z.string().trim().min(1).max(160)).default([]),
  orcamento: z.number().finite().min(0).default(0),
  orcamento_por_fonte: z.record(z.string(), z.number().finite().min(0)).default({}),
  estado_execucao: z.enum(sicifEstadosExecucao).default('Não Iniciado'),
  percentagem_execucao_fisica: z.number().int().min(0).max(100).default(0),
  percentagem_execucao_financeira: z.number().int().min(0).max(100).default(0),
  observacoes: z.string().trim().max(4000).default(''),
});

export const sicifProductSchema = z.object({
  tipo_resultado: z.string().trim().min(2).max(255),
  nome_produto: z.string().trim().min(2).max(500),
  data_entrega: z.string().date().nullable().default(null),
  estado_produto: z.enum(sicifEstadosProduto).default('Planeado'),
});

export const sicifGrantRoles = {
  admin: 'Admin (todos os departamentos)',
  coordinator: 'Coordenador (só o seu departamento)',
  viewer: 'Colaborador (só consulta)',
} as const;
export type SicifGrantRole = keyof typeof sicifGrantRoles;

export const sicifDepartamentos = [
  'Investigação, Ciência, Inovação e Formação',
  'Observatório Nacional de Saúde',
  'LCQAA e LAM',
  'Laboratório de Virologia',
  'Promoção da Saúde',
  'Serviços de Vigilância em Saúde',
  'Administração e Recursos Humanos',
] as const;

export const sicifProjectGrantSchema = z.object({
  user_id: z.number().int().positive(),
  role: z.enum(['admin', 'coordinator', 'viewer']),
  department: z.string().trim().max(255).nullable().default(null),
  justification: z.string().trim().min(5).max(1000),
}).refine(v => v.role !== 'coordinator' || Boolean(v.department && v.department.trim().length > 0), {
  message: 'Indique o departamento para o perfil Coordenador.',
  path: ['department'],
});

export interface SicifAccessInfo {
  can_read: boolean;
  can_manage_grants: boolean;
  is_admin: boolean;
  can_write: boolean;
  departments: string[]; // vazio = todos (para admin/viewer)
}

export interface SicifProjectRecord {
  id: string;
  nome: string;
  departamento: string;
  pilar_estrategico: string;
  linha_pesquisa_insp: string;
  eixo_anis: string;
  linha_investigacao_anis: string;
  investigadores_principais: string[];
  localidade_implementacao: string;
  duracao_projeto: string;
  data_inicio: string | null;
  data_termino: string | null;
  parceiros: string[];
  fontes_financiamento: string[];
  orcamento: number;
  orcamento_por_fonte: Record<string, number>;
  estado_execucao: SicifEstadoExecucao;
  percentagem_execucao_fisica: number;
  percentagem_execucao_financeira: number;
  observacoes: string;
  produtos_count: number;
  created_at: string;
  updated_at: string;
}

export interface SicifProductRecord {
  id: number;
  project_id: string;
  project_nome?: string;
  tipo_resultado: string;
  nome_produto: string;
  data_entrega: string | null;
  estado_produto: SicifEstadoProduto;
  created_at: string;
}
