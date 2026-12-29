import 'dotenv/config';
import pg from 'pg';
import {writeFile} from 'node:fs/promises';
import path from 'node:path';

/**
 * Relatório CSV SÓ DE LEITURA para revisão de:
 * - Lotes com validade expirada há mais de 1 ano
 * - Lotes em locais por confirmar ("confirmar" no nome)
 *
 * Nunca altera nem apaga dados.
 * Uso: node scripts/relatorio-validades-stocks.mjs [caminho-saida.csv]
 */
const csvCell = v => {
  let s = String(v ?? '');
  if (/^[\s]*[=+@-]|^[\t\r\n]/.test(s)) s = "'" + s;
  return `"${s.replaceAll('"', '""')}"`;
};

const parseSourceFromNotes = notes => {
  const sheet = /folha\s+([^;\n]+)/i.exec(notes || '')?.[1]?.trim() || '';
  const row = /linha\s+(\d+)/i.exec(notes || '')?.[1] || '';
  const origVal = /Validade indicada:\s*([^;\n]+)/i.exec(notes || '')?.[1]?.trim() || '';
  return {sheet, row, origVal};
};

async function main() {
  const outPath = path.resolve(process.argv[2] || 'artifacts/relatorio-validades-locais-stocks.csv');
  const client = new pg.Client({connectionString: process.env.DATABASE_URL});
  await client.connect();
  try {
    await client.query('BEGIN READ ONLY');
    const {rows} = await client.query(`
      SELECT
        i.code,
        i.name AS material,
        i.notes,
        l.name AS local,
        b.lot_number,
        b.expiry::text AS validade_guardada,
        b.quantity,
        (CURRENT_DATE - INTERVAL '1 year')::date::text AS cutoff_1_ano
      FROM stock_batches b
      JOIN stock_items i ON i.id = b.item_id
      JOIN stock_locations l ON l.id = b.location_id
      WHERE b.quantity > 0
        AND (
          (b.expiry IS NOT NULL AND b.expiry < (CURRENT_DATE - INTERVAL '1 year')::date)
          OR lower(l.name) LIKE '%confirmar%'
        )
      ORDER BY b.expiry NULLS LAST, l.name, i.code
    `);
    await client.query('COMMIT');

    const header = [
      'codigo',
      'material',
      'folha_excel',
      'linha_excel',
      'valor_original_validade',
      'validade_guardada',
      'local',
      'lote',
      'quantidade',
      'motivo',
    ];
    const lines = [header.map(csvCell).join(';')];
    for (const r of rows) {
      const src = parseSourceFromNotes(r.notes);
      const reasons = [];
      if (r.validade_guardada && r.validade_guardada < r.cutoff_1_ano) reasons.push('Expirado há mais de 1 ano');
      if (String(r.local || '').toLowerCase().includes('confirmar')) reasons.push('Local por confirmar');
      lines.push([
        r.code,
        r.material,
        src.sheet,
        src.row,
        src.origVal || r.validade_guardada || '',
        r.validade_guardada || '',
        r.local,
        r.lot_number || '',
        r.quantity,
        reasons.join(' | '),
      ].map(csvCell).join(';'));
    }

    await writeFile(outPath, '\uFEFF' + lines.join('\r\n'), 'utf8');
    console.log(`Relatório gerado (só leitura): ${outPath} (${rows.length} registo(s)).`);
  } finally {
    await client.end();
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
