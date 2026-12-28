/** Referência de configuração; os acessos efetivos continuam em task_grants. */
export const inspOrganizationSource='Deliberação n.º 18/CD-INSP/2026, de 23/10/2026 (responsáveis); organograma institucional completo e Decreto-Regulamentar n.º 12/2024';

export const inspOrgans=[
 {code:'conselho',name:'Conselho Diretivo',kind:'board' as const},
 {code:'consultivo',name:'Conselho Consultivo',kind:'board' as const},
 {code:'cientifico',name:'Conselho Científico',kind:'board' as const},
 {code:'fiscal',name:'Fiscal Único',kind:'board' as const},
] as const;

export const inspServices=[
 {code:'SICIF',name:'Serviço de Investigação, Ciência, Inovação e Formação',head:'Wilson Silvestre de Carvalho Correia',children:[
  'Departamento de Desenvolvimento da Investigação, Ciência e Inovação',
  'Departamento de Desenvolvimento e Formação e Capacitação em Saúde Pública']},
 {code:'SPSCR',name:'Serviço de Promoção da Saúde e Comunicação de Risco',head:'Catarina Varela Monteiro da Veiga',children:[
  'Departamento Governação, Literacia em Saúde e Promoção da Saúde',
  'Departamento Prevenção e Comunicação de Risco']},
 {code:'SVS',name:'Serviço de Vigilância em Saúde',head:'Ngibo Mubeta Fernandes',children:[
  'Departamento de Vigilância e Saúde dos Determinantes e Riscos da Saúde',
  'Centro de Operações de Emergências em Saúde Pública',
  'Gestão dos Resíduos Hospitalares e Segurança Ambiental',
  'Observatório Nacional de Saúde'],note:'Enquadra o Departamento de Vigilância, COESP, GRH e o Observatório Nacional de Saúde.'},
 {code:'SLSP',name:'Serviço de Laboratórios de Saúde Pública',head:'Silvânia da Veiga Leal',children:[
  'Laboratório de Entomologia Médica e Ambiental',
  'Laboratório de Controlo de Qualidade de Água e de Alimentos',
  'Laboratório de Virologia',
  'Laboratório de Parasitologia',
  'Laboratório de Microbiologia',
  'Laboratório de Sequenciação Genómica e Bioinformática']},
 {code:'SAF',name:'Serviço de Administração e Finanças',head:'Sandra Brito',children:[
  'Departamento de Gestão dos Recursos Humanos',
  'Departamento de Gestão Administrativa, Financeira e Patrimonial'],note:'Responsabilidade provisória, até designação de diretor, conforme o documento.'},
 {code:'GCDI',name:'Gabinete de Cooperação e Desenvolvimento Institucional',head:'Regina Marise Fernandes Rodrigues',children:[]},
 {code:'Secretariado',name:'Gabinete de Secretariado e Assessoria',head:null,children:[]}
] as const;

/** Membros identificados nas assinaturas da deliberação, página 3. */
export const inspBoard=[
 {name:'Sandra Brito',position:'Presidente'},
 {name:'Elisabete Lima',position:'Vogal'},
 {name:'Jailson Lopes',position:'Vogal'}
] as const;

export const organizationNameKey=(name:string)=>name.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt').trim().replace(/\s+/g,' ');
export const organizationMatchKey=(name:string)=>organizationNameKey(name).replace(/[,.;:]/g,' ').replace(/\b(de|da|do|dos|das|e)\b/g,' ').replace(/\s+/g,' ').trim();
