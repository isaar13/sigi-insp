import {z} from 'zod';

export const spscrCategories = {
  graficos: 'Gráficos',
  sonoros: 'Sonoros',
  videos: 'Vídeos',
  digital: 'Digital',
} as const;
export type SpscrCategory = keyof typeof spscrCategories;

export const spscrSubtypes: Record<SpscrCategory, readonly string[]> = {
  graficos: ['Cartaz', 'Panfleto', 'Desdobrável', 'Flyer', 'Roll-up', 'Outdoor', 'Banner', 'T-shirt', 'Guia'],
  sonoros: ['Spot', 'Micro programa', 'Programa'],
  videos: ['Spot', 'Micro programa', 'Programa'],
  digital: ['Poster', 'Banner', 'Carrossel'],
};

export const spscrSuggestedThemes = [
  'Diabetes',
  'Cancro',
  'Paludismo',
  'Dengue',
  'Hipertensão',
  'Tuberculose',
  'Saúde Materno-Infantil',
  'Vacinação',
  'Alimentação Saudável',
  'Higiene / WASH',
  'Saúde Mental',
];

export const spscrMaterialSchema = z.object({
  title: z.string().trim().min(2).max(180),
  category: z.enum(['graficos', 'sonoros', 'videos', 'digital']),
  subtype: z.string().trim().min(2).max(80),
  theme: z.string().trim().max(120).default(''),
  production_year: z.number().int().min(1990).max(2200).nullable().default(null),
  edition: z.string().trim().max(60).default(''),
  producer: z.string().trim().max(160).default(''),
  notes: z.string().trim().max(1000).default(''),
});

export const spscrMovementSchema = z.object({
  kind: z.enum(['entry', 'exit']),
  quantity: z.number().int().positive().max(10000000),
  movement_date: z.string().date(),
  recipient: z.string().trim().max(180).default(''),
  note: z.string().trim().max(500).default(''),
});

export interface SpscrMaterialRecord {
  id: number;
  title: string;
  category: SpscrCategory;
  subtype: string;
  theme: string;
  production_year: number | null;
  edition: string;
  producer: string;
  notes: string;
  mockup_original_name: string | null;
  mockup_size: number | null;
  total_in: number;
  total_out: number;
  remaining: number;
  created_at: string;
  updated_at: string;
}

export interface SpscrMovementRecord {
  id: number;
  material_id: number;
  kind: 'entry' | 'exit';
  quantity: number;
  movement_date: string;
  recipient: string;
  note: string;
  actor_name: string;
  created_at: string;
}
