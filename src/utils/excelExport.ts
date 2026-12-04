import * as XLSX from 'xlsx';
import type { InvoiceDocument } from '../types';
import { clampNumber, computeInvoiceTotals } from './shared';

export function exportInvoiceExcel(data: InvoiceDocument): void {
  const wb = XLSX.utils.book_new();
  const curr = (data.currency || 'CFA').trim() || 'CFA';
  const totals = computeInvoiceTotals(data);
  const title =
    data.mode === 'facture'
      ? 'FACTURE'
      : data.mode === 'commande'
      ? 'BON DE COMMANDE'
      : 'PRO FORMA';

  const rows: Array<Array<string | number>> = [
    [title],
    [],
    ['Numéro', data.docNumber, '', 'Date', data.docDate],
    ...(data.dueDate
      ? [[data.mode === 'proforma' ? 'Valable jusqu’au' : 'Échéance', data.dueDate]]
      : []),
    [],
    ['ÉMETTEUR'],
    [data.emitter.name || 'Votre entreprise'],
    [data.emitter.address || ''],
    [data.emitter.extra || ''],
    [data.emitter.tel || ''],
    [],
    [data.mode === 'commande' ? 'DESTINATAIRE / FOURNISSEUR' : 'CLIENT'],
    [data.client.name || ''],
    [data.client.address || ''],
    [data.client.extra || ''],
    ...(data.client.ifu ? [['IFU', data.client.ifu]] : []),
    [],
    ['Description', 'Note', 'Quantité', `Prix unitaire HT (${curr})`, `Total HT (${curr})`],
  ];

  let subtotal = 0;
  for (const item of data.items) {
    const qty = clampNumber(item.qty);
    const price = clampNumber(item.price);
    const lineTot = qty * price;
    subtotal += lineTot;
    rows.push([item.description, item.note, qty, price, lineTot]);
  }

  rows.push([]);
  rows.push(['Sous-total HT', '', '', '', subtotal]);
  if (totals.rate > 0) rows.push([totals.taxLabel, '', '', '', totals.signedTax]);
  rows.push([totals.totalLabel, '', '', '', totals.total]);
  rows.push([]);
  rows.push(['Signature : _________________________________']);

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 32 }, { wch: 24 }, { wch: 12 }, { wch: 20 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Document');

  const safeNum = (data.docNumber || 'document').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeTitle = title.replace(/\s+/g, '_');
  XLSX.writeFile(wb, `${safeTitle}_${safeNum}.xlsx`);
}
