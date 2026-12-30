import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';

const NAVY = '#123E55';
const BLUE_SOFT = '#E6F2FA';
const GREEN_SOFT = '#DDF5E8';
const YELLOW_SOFT = '#FFF3CD';
const ORANGE_SOFT = '#FFF0D8';
const GRAY_BG = '#EEF2F6';
const BORDER = '#D5DFE8';
const TEXT = '#1E293B';
const MUTED = '#475569';

const MARGIN = 48;
const PAGE_W = 595.28; // A4
const PAGE_H = 841.89;
const CONTENT_W = PAGE_W - MARGIN * 2;
const BOTTOM_LIMIT = PAGE_H - 64;

const LOGO_PATH = path.resolve(process.cwd(), 'static/logo-insp.png');
const OUT_PATH = path.resolve(process.cwd(), 'docs/MANUAL_TESTES_RH_SIGI_INSP.pdf');

const doc = new PDFDocument({
  size: 'A4',
  margin: MARGIN,
  bufferPages: true,
  info: {
    Title: 'Manual de Utilização e Roteiro de Testes — Recursos Humanos (DGRH)',
    Author: 'INSP — Instituto Nacional de Saúde Pública',
    Subject: 'SIGI-INSP · Módulo de Recursos Humanos',
  },
});

fs.mkdirSync(path.dirname(OUT_PATH), {recursive: true});
const stream = fs.createWriteStream(OUT_PATH);
doc.pipe(stream);

function drawHeader(isCover = false) {
  if (fs.existsSync(LOGO_PATH)) {
    doc.image(LOGO_PATH, MARGIN, 28, {width: 82});
  } else {
    doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(18).text('INSP', MARGIN, 34);
  }
  doc
    .font('Helvetica-Oblique')
    .fontSize(8)
    .fillColor(MUTED)
    .text('Departamento de Gestão dos Recursos Humanos (DGRH) · SIGI-INSP', MARGIN + 96, 36, {width: CONTENT_W - 96, align: 'right'});
  doc
    .font('Helvetica')
    .fontSize(7.5)
    .fillColor('#64748B')
    .text('Manual Oficial de Utilização e Testes · Versão 1.0', MARGIN + 96, 48, {width: CONTENT_W - 96, align: 'right'});
  doc.moveTo(MARGIN, isCover ? 82 : 76).lineTo(PAGE_W - MARGIN, isCover ? 82 : 76).lineWidth(1).strokeColor(NAVY).stroke();
}

function ensureSpace(needed = 50) {
  if (doc.y + needed > BOTTOM_LIMIT) {
    doc.addPage();
    drawHeader(false);
    doc.y = 92;
  }
}

function sectionTitle(num, title) {
  ensureSpace(44);
  doc.moveDown(0.6);
  const y = doc.y;
  doc.roundedRect(MARGIN, y, CONTENT_W, 24, 4).fill(BLUE_SOFT);
  doc.rect(MARGIN, y, 4, 24).fill(NAVY);
  doc.font('Helvetica-Bold').fontSize(11).fillColor(NAVY).text(`${num}. ${title}`, MARGIN + 12, y + 7, {width: CONTENT_W - 18});
  doc.y = y + 32;
}

function subTitle(title) {
  ensureSpace(26);
  doc.font('Helvetica-Bold').fontSize(9.5).fillColor(NAVY).text(title, MARGIN, doc.y + 4, {width: CONTENT_W});
  doc.moveDown(0.25);
}

function para(text, opts = {}) {
  ensureSpace(24);
  doc.font(opts.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.8).fillColor(opts.color || TEXT).text(text, MARGIN, doc.y, {
    width: CONTENT_W,
    lineGap: 2.2,
  });
  doc.moveDown(0.35);
}

function bullet(lead, text) {
  ensureSpace(20);
  const y = doc.y;
  doc.circle(MARGIN + 6, y + 4.5, 1.8).fill(NAVY);
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor(NAVY).text(lead, MARGIN + 14, y, {continued: Boolean(text), width: CONTENT_W - 14, lineGap: 2});
  if (text) {
    doc.font('Helvetica').fillColor(TEXT).text(` ${text}`, {width: CONTENT_W - 14, lineGap: 2});
  }
  doc.moveDown(0.2);
}

function callout(title, text, bg = ORANGE_SOFT, accent = '#8A4B00') {
  const h = doc.font('Helvetica').fontSize(8.3).heightOfString(text, {width: CONTENT_W - 28, lineGap: 2}) + 26;
  ensureSpace(h + 8);
  const y = doc.y;
  doc.roundedRect(MARGIN, y, CONTENT_W, h, 5).fill(bg);
  doc.rect(MARGIN, y, 4, h).fill(accent);
  doc.font('Helvetica-Bold').fontSize(8.6).fillColor(accent).text(title, MARGIN + 12, y + 7, {width: CONTENT_W - 24});
  doc.font('Helvetica').fontSize(8.3).fillColor(TEXT).text(text, MARGIN + 12, y + 19, {width: CONTENT_W - 24, lineGap: 2});
  doc.y = y + h + 8;
}

function drawTable(headers, rows, colWidths) {
  const drawHead = (y) => {
    doc.rect(MARGIN, y, CONTENT_W, 20).fill(BLUE_SOFT);
    doc.moveTo(MARGIN, y + 20).lineTo(MARGIN + CONTENT_W, y + 20).lineWidth(0.75).strokeColor(BORDER).stroke();
    let x = MARGIN;
    headers.forEach((h, i) => {
      doc.font('Helvetica-Bold').fontSize(7.6).fillColor(NAVY).text(h.toUpperCase(), x + 6, y + 6, {width: colWidths[i] - 12});
      x += colWidths[i];
    });
    return y + 20;
  };

  ensureSpace(46);
  let y = drawHead(doc.y);

  rows.forEach((row, idx) => {
    let rowH = 18;
    row.forEach((cell, i) => {
      const h = doc.font(i === 0 ? 'Helvetica-Bold' : 'Helvetica').fontSize(7.8).heightOfString(cell, {width: colWidths[i] - 12, lineGap: 1.4}) + 10;
      if (h > rowH) rowH = h;
    });
    if (y + rowH > BOTTOM_LIMIT) {
      doc.addPage();
      drawHeader(false);
      y = drawHead(92);
    }
    if (idx % 2 === 1) doc.rect(MARGIN, y, CONTENT_W, rowH).fill(GRAY_BG);
    doc.moveTo(MARGIN, y + rowH).lineTo(MARGIN + CONTENT_W, y + rowH).lineWidth(0.4).strokeColor(BORDER).stroke();
    let x = MARGIN;
    row.forEach((cell, i) => {
      doc.font(i === 0 ? 'Helvetica-Bold' : 'Helvetica').fontSize(7.8).fillColor(i === 0 ? NAVY : TEXT).text(cell, x + 6, y + 5, {
        width: colWidths[i] - 12,
        lineGap: 1.4,
      });
      x += colWidths[i];
    });
    y += rowH;
  });
  doc.y = y + 8;
}

// ── CAPA / TOPO INSTITUCIONAL ──
drawHeader(true);
doc.roundedRect(MARGIN, 102, CONTENT_W, 118, 8).fill(NAVY);
doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#BAE6FD').text('INSTITUTO NACIONAL DE SAÚDE PÚBLICA · CABO VERDE', MARGIN + 22, 122);
doc.font('Helvetica-Bold').fontSize(20).fillColor('#FFFFFF').text('Manual de Utilização e\nRoteiro de Testes — RH', MARGIN + 22, 138, {lineGap: 3});
doc.font('Helvetica').fontSize(9.5).fillColor('#E6F2FA').text('Módulo de Recursos Humanos (DGRH) · Plataforma SIGI-INSP', MARGIN + 22, 192);

doc.y = 236;
drawTable(
  ['Versão', 'Data', 'Âmbito', 'Público-alvo'],
  [['1.0', '30/12/2026', 'Efetividade, Férias, Ausências, Estágios, Candidaturas, Fichas e Tabelas Auxiliares', 'DGRH, Diretores, Conselho Diretivo, Admin e Colaboradores']],
  [54, 72, 215, CONTENT_W - 341],
);

// ── 1. PERFIS DE ACESSO ──
sectionTitle('1', 'Perfis de Acesso e Permissões');
drawTable(
  ['Perfil', 'Acesso e Responsabilidades Principais'],
  [
    ['Colaborador comum', 'Acede a «O meu espaço» no Início → As minhas férias, As minhas ausências e O meu trabalho. Não acede à área de gestão do DGRH (/processos/rh).'],
    ['Técnico de RH (hr)', 'Acede a /processos/rh (Efetividade, Férias, Ausências, Estagiários, Candidaturas e Colaboradores). Regista ocorrências e gere fichas não sensíveis.'],
    ['Direção de RH (hr_director)', 'Todas as funções de RH + aprovar/rejeitar ocorrências de efetividade, reabrir meses fechados e consultar documentos sensíveis (Saúde Ocupacional e Registo Criminal).'],
    ['Diretor de Serviço', 'Despacha a etapa 2 dos pedidos de férias dos colaboradores/coordenadores e consulta o mapa de férias autorizado.'],
    ['Conselho Diretivo', 'Decide (aprova ou rejeita) pedidos de férias na etapa 4 e consulta o mapa de férias autorizado.'],
    ['Administrador', 'Acesso global + separador Tabelas Auxiliares e gestão de contas/perfis.'],
  ],
  [145, CONTENT_W - 145],
);

callout(
  'Nota de segurança e acesso restrito',
  'Utilizadores sem permissão de RH que tentem abrir /processos/rh visualizam o cartão institucional «Acesso restrito» com indicação da unidade responsável e botão Voltar. Os documentos médicos e de saúde ocupacional têm proteção adicional.',
  BLUE_SOFT,
  NAVY,
);

// ── 2. COMO ACEDER ──
sectionTitle('2', 'Como Aceder ao Módulo');
bullet('Colaboradores:', 'no ecrã Início, utilize a faixa superior «O meu espaço» → As minhas férias, As minhas ausências ou O meu trabalho.');
bullet('Equipa de RH / Admin:', 'abra o menu de aplicações (canto superior esquerdo) → Recursos Humanos (DGRH), ou navegue por SAF · Adm. e Finanças → Dep. Gestão dos Recursos Humanos.');

// ── 3. GUIA POR SEPARADOR ──
sectionTitle('3', 'Guia Passo-a-Passo por Separador');

subTitle('3.1. Efetividade (Mapa de Efetividade Mensal)');
bullet('Indicadores reais:', '8 cartões no topo (Colaboradores, Dias previstos, Dias efetivos, Justificadas / Disp., Injustificadas, Férias, Licenças / Saúde e Assiduidade %).');
bullet('Nova ocorrência:', 'clique em «+ Nova ocorrência» ou no botão «+» na linha do colaborador. Ao selecionar o colaborador, N.º, Departamento, Cargo e Estabelecimento são preenchidos automaticamente.');
bullet('Cálculo automático:', 'escolha Categoria (7 grupos A–G), Tipo, Período (Dia inteiro, Meio-dia manhã/tarde ou Por horas) e datas; o sistema desconta fins de semana e feriados oficiais de Cabo Verde (Praia).');
bullet('Aprovações:', 'no sub-separador «Ocorrências e aprovações», aprove, rejeite ou anule registos. Apenas ocorrências aprovadas entram no mapa oficial; registos aprovados nunca são apagados.');
bullet('Consulta individual e fecho:', 'clique no nome de um colaborador para ver o resumo do mês. «Fechar mês» alerta sobre pendentes ou comprovativos em falta e bloqueia alterações até reabertura autorizada.');

subTitle('3.2. Férias');
bullet('Pedido de férias:', 'qualquer colaborador clica em «+ Pedir férias», seleciona datas no calendário (com ícone de calendário nos campos) e acompanha o saldo anual (22 dias base).');
bullet('Regra de 15 dias:', 'pedidos feitos com menos de 15 dias de antecedência exibem alerta âmbar («Fora do prazo») para o RH poder rejeitar ou devolver.');
bullet('Fluxo Colaborador / Coordenador (5 etapas):', 'RH (recebe) → Diretor de Serviço (despacho) → RH (verifica) → Conselho Diretivo (aprova/rejeita) → RH (registo final e desconto do saldo).');
bullet('Fluxo Diretor de Serviço (3 etapas):', 'RH (recebe) → Conselho Diretivo (aprova/rejeita) → RH (registo final). Salta automaticamente o próprio despacho.');
bullet('Mapa de férias:', 'alternância entre Calendário (Gantt mensal) e Tabela. Deteta automaticamente sobreposições (2+ colaboradores do mesmo serviço de férias no mesmo dia útil) e permite exportar CSV.');

subTitle('3.3. Ausências');
bullet('Comunicação e anexos:', 'clique em «+ Comunicar ausência», anexe comprovativo (PDF/JPG/PNG até 8 MB). Documentos médicos mantêm restrição clínica.');
bullet('Filtros, vistas e paginação:', 'pesquisa por protocolo/assunto/requerente, filtros avançados de datas, alternância entre Cartões compactos (3 colunas) e Lista ordenável, paginação 10/20/50/100.');

subTitle('3.4. Estagiários e 3.5. Candidaturas Voluntárias');
bullet('Estagiários:', 'registo único por estágio (curricular, profissional, IEFP) com filtro mensal e ações rápidas de edição/eliminação.');
bullet('Candidaturas:', 'triagem anual com upload privado de CV e botão «Ver CV» que abre o documento em pré-visualização no ecrã antes de imprimir ou descarregar.');

subTitle('3.6. Colaboradores (Ficha Individual Digital)');
bullet('Identificação:', '4 secções — Dados pessoais (n.º automático, NIF 9 dígitos, BI/CNI, nascimento, género, estado civil, nacionalidade e naturalidade em cascata), Informação profissional, Morada (cascata País → Ilha → Concelho → Freguesia) e Contactos/Emergência.');
bullet('Documentos (6 categorias A–F):', 'upload PDF/JPG/PNG, pré-visualização, substituição com versionamento, histórico de alterações e etiquetas automáticas (Válido, A expirar, Expirado, Em falta).');
bullet('Contratos, Carreira e Habilitações:', 'alerta de contratos a terminar nos próximos 60 dias, histórico completo de carreira, múltiplos graus académicos e pré-visualização de Declaração PDF.');

subTitle('3.7. Tabelas Auxiliares (Administrador)');
para('Permite adicionar, ativar e desativar listas institucionais (Profissões, Cargos, Categorias, Tipos de pessoal, Estabelecimentos, Regimes, Estados), Tipos de documento e Países/geografia (Cabo Verde: 9 ilhas, 22 concelhos e 32 freguesias).');

// ── 4. ROTEIRO DE TESTES ──
doc.addPage();
drawHeader(false);
doc.y = 92;
sectionTitle('4', 'Roteiro de Testes para a Equipa (Checklist T01–T16)');
para('Execute os cenários correspondentes ao seu perfil e assinale OK ou Erro. Envie o resultado com captura de ecrã caso detete algum problema.');

drawTable(
  ['ID', 'Perfil', 'Cenário de Teste', 'Resultado Esperado', 'OK / Erro'],
  [
    ['T01', 'Colaborador', 'Abrir /processos/rh', 'Mostra cartão «Acesso restrito» com botão Voltar.', '[ ] OK  [ ] Erro'],
    ['T02', 'Colaborador', 'Início → O meu espaço → As minhas férias', 'Exibe saldo pessoal (22 dias) e botão «+ Pedir férias».', '[ ] OK  [ ] Erro'],
    ['T03', 'Colaborador', 'Pedir férias com início < 15 dias', 'Exibe alerta «Fora do prazo» no formulário e no detalhe.', '[ ] OK  [ ] Erro'],
    ['T04', 'RH', 'Efetividade → + Nova ocorrência', 'Lista de colaboradores preenchida; ao escolher preenche dados automáticos.', '[ ] OK  [ ] Erro'],
    ['T05', 'RH', 'Criar ocorrência Pendente', 'Surge no histórico e não altera dias efetivos até aprovação.', '[ ] OK  [ ] Erro'],
    ['T06', 'Dir. RH / Admin', 'Aprovar ocorrência pendente', 'Passa a Aprovado e atualiza Mapa mensal e KPIs.', '[ ] OK  [ ] Erro'],
    ['T07', 'Dir. RH / Admin', 'Anular ocorrência aprovada', 'Passa a Anulado mantendo o registo no histórico.', '[ ] OK  [ ] Erro'],
    ['T08', 'RH', 'Efetividade → Fechar mês (com pendentes)', 'Modal alerta pendentes/comprovativos em falta antes de confirmar.', '[ ] OK  [ ] Erro'],
    ['T09', 'RH / Dir. / Cons.', 'Tramitar férias colaborador (5 etapas)', 'RH → Diretor → RH → Conselho → RH. Saldo desconta no fim.', '[ ] OK  [ ] Erro'],
    ['T10', 'RH / Cons.', 'Tramitar férias de Diretor de Serviço', 'Salta automaticamente despacho do próprio diretor (3 etapas).', '[ ] OK  [ ] Erro'],
    ['T11', 'RH / Cons.', 'Mapa de férias → filtrar departamento', 'Mostra apenas o departamento escolhido com dias disponíveis.', '[ ] OK  [ ] Erro'],
    ['T12', 'RH', 'Ausências → Cartões / Lista e ordenação', 'Cartões 3 colunas, lista ordenável e preferência guardada.', '[ ] OK  [ ] Erro'],
    ['T13', 'RH', 'Candidaturas → anexar CV e Ver CV', 'Pré-visualiza no modal sem descarregar diretamente.', '[ ] OK  [ ] Erro'],
    ['T14', 'RH', 'Ficha → Identificação (cascatas e NIF)', 'Cascatas funcionam; NIF inválido/nascimento futuro bloqueados.', '[ ] OK  [ ] Erro'],
    ['T15', 'RH', 'Ficha → Documentos (upload/substituir)', 'Anexa PDF/JPG/PNG, pré-visualiza, versiona (v2) e mostra histórico.', '[ ] OK  [ ] Erro'],
    ['T16', 'Admin', 'Tabelas Auxiliares → adicionar cargo', 'Novo item surge de imediato no seletor da ficha.', '[ ] OK  [ ] Erro'],
  ],
  [30, 74, 152, 169, 74],
);

callout(
  '5. Como reportar problemas ou sugestões durante os testes',
  'Indique sempre: (1) ID do teste (ex.: T04) ou separador; (2) utilizador/perfil utilizado; (3) passos executados; (4) resultado esperado vs obtido; (5) captura de ecrã (se ocorrer erro, incluir a consola F12 aberta).',
  GREEN_SOFT,
  '#14532D',
);

// Assinatura / rodapé institucional em todas as páginas (sem quebrar página!)
const range = doc.bufferedPageRange();
const totalPages = range.count;
for (let i = range.start; i < range.start + totalPages; i++) {
  doc.switchToPage(i);
  const savedBottom = doc.page.margins.bottom;
  doc.page.margins.bottom = 0;
  doc.moveTo(MARGIN, PAGE_H - 46).lineTo(PAGE_W - MARGIN, PAGE_H - 46).lineWidth(0.5).strokeColor(BORDER).stroke();
  doc
    .font('Helvetica')
    .fontSize(7.2)
    .fillColor('#64748B')
    .text('INSP · Instituto Nacional de Saúde Pública · Largo do Desastre de Assistência, Chã de Areia, Praia, Cabo Verde · www.insp.gov.cv', MARGIN, PAGE_H - 38, {width: CONTENT_W - 80, lineBreak: false});
  doc
    .font('Helvetica-Bold')
    .fontSize(7.2)
    .fillColor(NAVY)
    .text(`Página ${i + 1} de ${totalPages}`, PAGE_W - MARGIN - 75, PAGE_H - 38, {width: 75, align: 'right', lineBreak: false});
  doc.page.margins.bottom = savedBottom;
}

doc.end();

await new Promise((resolve, reject) => {
  stream.on('finish', resolve);
  stream.on('error', reject);
});
console.log('PDF GENERATED:', OUT_PATH, 'SIZE:', fs.statSync(OUT_PATH).size, 'bytes');
