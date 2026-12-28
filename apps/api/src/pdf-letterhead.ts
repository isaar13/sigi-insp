import PDFDocument from 'pdfkit';
import path from 'node:path';

export const INSP_NIF = '353008257';
export const INSP_ADDRESS_LINE = 'Largo do Desastre de Assistência, Chã de Areia, CP 719, Cidade da Praia, República de Cabo Verde  T: (+ 238) 261 21 67';
export const INSP_WEB_LINE = 'www.insp.gov.cv  ·  saudepublica.cv';

export interface LetterheadOptions {
  /** Subtítulo em itálico imediatamente abaixo do logótipo INSP */
  serviceSubtitle?: string;
  /** Margens laterais e superior */
  margin?: number;
}

export function formatLongDatePt(value: Date | string = new Date()): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  return new Intl.DateTimeFormat('pt-PT', {
    timeZone: 'Atlantic/Cape_Verde',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function drawLetterheadHeader(
  doc: PDFKit.PDFDocument,
  serviceSubtitle = 'Serviços de Gestão Administrativo, Financeiro e Patrimonial',
  margin = 54,
) {
  const logoPath = path.resolve(process.cwd(), 'static/logo-insp.png');
  try {
    doc.image(logoPath, margin, 34, {width: 112});
  } catch {
    doc.fillColor('#0e76bc').font('Helvetica-Bold').fontSize(18).text('INSP', margin, 38);
  }
  doc
    .font('Helvetica-Oblique')
    .fontSize(8.5)
    .fillColor('#334155')
    .text(serviceSubtitle, margin, 94, {width: 480});
  doc.moveTo(margin, 110).lineTo(doc.page.width - margin, 110).strokeColor('#d7e3ee').lineWidth(0.75).stroke();
  doc.y = 126;
  doc.x = margin;
  doc.fillColor('#0f172a');
}

export function drawLetterheadFooter(doc: PDFKit.PDFDocument, margin = 54) {
  const y = doc.page.height - 54;
  const savedY = doc.y;
  const savedX = doc.x;
  doc.save();
  doc.moveTo(margin, y - 10).lineTo(doc.page.width - margin, y - 10).strokeColor('#e2e8f0').lineWidth(0.6).stroke();
  doc
    .font('Helvetica')
    .fontSize(7.5)
    .fillColor('#64748b')
    .text(INSP_ADDRESS_LINE, margin, y - 4, {
      width: doc.page.width - margin * 2,
      align: 'center',
      lineBreak: false,
    });
  doc
    .font('Helvetica')
    .fontSize(7.5)
    .fillColor('#0e76bc')
    .text(INSP_WEB_LINE, margin, y + 8, {
      width: doc.page.width - margin * 2,
      align: 'center',
      lineBreak: false,
    });
  doc.restore();
  doc.y = savedY;
  doc.x = savedX;
}

export function createLetterheadPdf(options: LetterheadOptions = {}) {
  const margin = options.margin ?? 54;
  const serviceSubtitle = options.serviceSubtitle ?? 'Serviços de Gestão Administrativo, Financeiro e Patrimonial';
  const doc = new PDFDocument({
    size: 'A4',
    margins: {top: 126, bottom: 72, left: margin, right: margin},
    bufferPages: true,
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  // Aplica cabeçalho timbrado na 1.ª página e em qualquer página adicional
  drawLetterheadHeader(doc, serviceSubtitle, margin);
  doc.on('pageAdded', () => {
    drawLetterheadHeader(doc, serviceSubtitle, margin);
  });

  const drawSignature = (
    roleTitle = 'A Responsável do Serviço',
    signerName = '',
    ccLine?: string,
  ) => {
    if (doc.y > doc.page.height - 190) doc.addPage();
    doc.moveDown(2);
    const width = doc.page.width - margin * 2;
    doc.font('Helvetica').fontSize(10.5).fillColor('#0f172a').text(roleTitle, margin, doc.y, {width, align: 'center'});
    doc.moveDown(3);
    const lineWidth = 210;
    const lineX = (doc.page.width - lineWidth) / 2;
    doc.moveTo(lineX, doc.y).lineTo(lineX + lineWidth, doc.y).strokeColor('#334155').lineWidth(0.75).stroke();
    if (signerName) {
      doc.moveDown(0.35).font('Helvetica').fontSize(10).fillColor('#0f172a').text(`/${signerName}/`, margin, doc.y, {width, align: 'center'});
    }
    if (ccLine) {
      doc.moveDown(2.2).font('Helvetica').fontSize(9.5).fillColor('#334155').text(ccLine, margin, doc.y, {width, align: 'left'});
    }
  };

  const finish = async (): Promise<Buffer> => {
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      drawLetterheadFooter(doc, margin);
    }
    doc.end();
    return done;
  };

  return {doc, margin, drawSignature, finish};
}
