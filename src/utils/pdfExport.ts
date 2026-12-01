import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { CameraItem, ClientInfo, CompanyInfo, InvoiceDocument, StatusOption } from '../types';
import {
  clampNumber,
  cleanSpaces,
  fmtMoney,
  getDataUrlMime,
  hexToRgb,
  lightenDarkenColor,
  todayISO,
} from './shared';

type JsPDFWithAutoTable = jsPDF & {
  lastAutoTable?: { finalY: number };
};

function ensurePdfRoom(doc: jsPDF, yNeeded: number): number {
  const pageH = doc.internal.pageSize.getHeight();
  if (yNeeded > pageH - 20) {
    doc.addPage();
    return 20;
  }
  return yNeeded;
}

export function exportMaintenancePDF(params: {
  company: CompanyInfo;
  client: ClientInfo;
  cameras: CameraItem[];
  statuses?: StatusOption[];
  themeColor: string;
}): { logoWarning: boolean } {
  const { company, client, cameras, statuses, themeColor } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' }) as JsPDFWithAutoTable;
  const pageW = 210;
  const margin = 15;
  const primaryColor = hexToRgb(themeColor);
  const secondaryColor = hexToRgb(lightenDarkenColor(themeColor, 28));
  let logoWarning = false;

  // Bandeau d'en-tête
  doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
  doc.rect(0, 0, pageW, 34, 'F');

  let leftX = margin;
  if (company.logo) {
    try {
      const mime = getDataUrlMime(company.logo);
      const format = mime === 'image/png' ? 'PNG' : 'JPEG';
      doc.addImage(company.logo, format, margin, 6, 22, 22, undefined, 'FAST');
      leftX = margin + 26;
    } catch {
      logoWarning = true;
    }
  }

  const maxCompanyWidth = 95;
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(doc.splitTextToSize(company.name || 'Prestataire', maxCompanyWidth).slice(0, 1), leftX, 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const compLines = [company.address, company.extra, company.tel].filter(Boolean);
  compLines.slice(0, 3).forEach((line, idx) => {
    const wrapped = doc.splitTextToSize(line, maxCompanyWidth).slice(0, 1);
    doc.text(wrapped, leftX, 18 + idx * 4.5);
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('RAPPORT DE MAINTENANCE', pageW - margin, 13, { align: 'right' });
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`Émis le : ${todayISO()}`, pageW - margin, 21, { align: 'right' });

  // Bloc Client avec hauteur adaptative
  let y = 42;
  const clientLines: string[] = [];
  if (client.address) clientLines.push(...doc.splitTextToSize(client.address, pageW - margin * 2 - 10));
  if (client.extra) clientLines.push(...doc.splitTextToSize(client.extra, pageW - margin * 2 - 10));
  if (client.tel) clientLines.push(`Tél : ${client.tel}`);

  const clientBoxH = Math.max(26, 17 + clientLines.length * 5);
  doc.setFillColor(238, 242, 255);
  doc.roundedRect(margin, y, pageW - margin * 2, clientBoxH, 3, 3, 'F');
  doc.setDrawColor(secondaryColor[0], secondaryColor[1], secondaryColor[2]);
  doc.setLineWidth(0.7);
  doc.line(margin, y, margin, y + clientBoxH);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(secondaryColor[0], secondaryColor[1], secondaryColor[2]);
  doc.text('CLIENT', margin + 4, y + 6);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.text(doc.splitTextToSize(client.name || 'Client', pageW - margin * 2 - 10).slice(0, 1), margin + 4, y + 12.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  clientLines.forEach((line, idx) => {
    doc.text(line, margin + 4, y + 18 + idx * 5);
  });

  y += clientBoxH + 8;

  const tableData = cameras.map((c) => {
    const problemesStr = c.problemes.length ? c.problemes.join(', ') : '-';
    const actionsStr = c.actions.length ? c.actions.join(', ') : '-';
    const hardwareParts = [
      c.model?.trim() ? c.model.trim() : '',
      c.serialNumber?.trim() ? `S/N: ${c.serialNumber.trim()}` : '',
    ].filter(Boolean);
    const camLabel = hardwareParts.length ? `${c.name}\n${hardwareParts.join(' · ')}` : c.name;
    const commentStr = c.comment?.trim() ? c.comment.trim() : '-';
    return [camLabel, c.emplacement, c.etat, problemesStr, actionsStr, commentStr];
  });

  autoTable(doc, {
    head: [['Caméra / Matériel', 'Emplacement', 'État', 'Problème(s)', 'Actions', 'Commentaire']],
    body: tableData,
    startY: y,
    margin: { left: margin, right: margin },
    styles: { fontSize: 8, cellPadding: 3, overflow: 'linebreak' },
    headStyles: { fillColor: primaryColor, textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 34 },
      1: { cellWidth: 26 },
      2: { cellWidth: 18 },
      3: { cellWidth: 34 },
      4: { cellWidth: 34 },
      5: { cellWidth: 'auto' },
    },
  });

  let finalY = (doc.lastAutoTable?.finalY ?? y) + 10;
  finalY = ensurePdfRoom(doc, finalY + 18);

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);

  const isCamFunctional = (etat: string) => {
    const match = statuses?.find((s) => s.label === etat);
    return match ? match.isFunctional : etat === 'Bon';
  };
  const total = `Total caméras : ${cameras.length}`;
  const fonctionnelles = `Fonctionnelles : ${cameras.filter((c) => isCamFunctional(c.etat)).length}`;
  const nonFonctionnelles = `Non fonctionnelles : ${cameras.filter((c) => !isCamFunctional(c.etat)).length}`;

  const totalW = doc.getTextWidth(total);
  const foncW = doc.getTextWidth(fonctionnelles);
  const nonFoncW = doc.getTextWidth(nonFonctionnelles);
  const usableW = pageW - margin * 2;

  if (totalW + foncW + nonFoncW + 16 > usableW) {
    doc.text(total, margin, finalY);
    doc.text(fonctionnelles, margin, finalY + 6);
    doc.text(nonFonctionnelles, margin, finalY + 12);
  } else {
    const gap = (usableW - totalW - foncW - nonFoncW) / 2;
    doc.text(total, margin, finalY);
    doc.text(fonctionnelles, margin + totalW + gap, finalY);
    doc.text(nonFonctionnelles, margin + totalW + gap + foncW + gap, finalY);
  }

  doc.save(`maintenance_${todayISO()}.pdf`);
  return { logoWarning };
}

export function exportInvoicePDF(params: {
  data: InvoiceDocument;
  themeColor: string;
}): { logoWarning: boolean } {
  const { data, themeColor } = params;
  const doc = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' }) as JsPDFWithAutoTable;
  const pageW = 210;
  const margin = 15;
  const primaryColor = hexToRgb(themeColor);
  const secondaryColor = hexToRgb(lightenDarkenColor(themeColor, 28));
  let logoWarning = false;

  doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
  doc.rect(0, 0, pageW, 36, 'F');

  let logoEndX = margin;
  if (data.logo) {
    try {
      const mime = getDataUrlMime(data.logo);
      const type = mime === 'image/png' ? 'PNG' : 'JPEG';
      doc.addImage(data.logo, type, margin, 6, 24, 24, undefined, 'FAST');
      logoEndX = margin + 28;
    } catch {
      logoWarning = true;
    }
  }

  const maxEmitterW = 90;
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(doc.splitTextToSize(data.emitter.name || 'Votre entreprise', maxEmitterW).slice(0, 1), logoEndX, 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const emitterLines = [data.emitter.address, data.emitter.extra, data.emitter.tel].filter(Boolean);
  emitterLines.slice(0, 3).forEach((line, idx) => {
    doc.text(doc.splitTextToSize(line, maxEmitterW).slice(0, 1), logoEndX, 18 + idx * 4.5);
  });

  const title =
    data.mode === 'facture'
      ? 'FACTURE'
      : data.mode === 'commande'
      ? 'BON DE COMMANDE'
      : 'PRO FORMA';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(data.mode === 'commande' ? 14 : 18);
  doc.text(title, pageW - margin, 13, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`N° ${data.docNumber}`, pageW - margin, 21, { align: 'right' });
  doc.text(`Date : ${data.docDate}`, pageW - margin, 27, { align: 'right' });

  // Bloc client adaptatif
  let y = 44;
  const clientLines: string[] = [];
  if (data.client.address) clientLines.push(...doc.splitTextToSize(data.client.address, pageW - margin * 2 - 10));
  if (data.client.extra) clientLines.push(...doc.splitTextToSize(data.client.extra, pageW - margin * 2 - 10));
  if (data.client.ifu) clientLines.push(`IFU : ${data.client.ifu}`);

  const clientBoxH = Math.max(26, 17 + clientLines.length * 5);
  doc.setFillColor(238, 242, 255);
  doc.roundedRect(margin, y, pageW - margin * 2, clientBoxH, 3, 3, 'F');
  doc.setDrawColor(secondaryColor[0], secondaryColor[1], secondaryColor[2]);
  doc.setLineWidth(0.8);
  doc.line(margin, y, margin, y + clientBoxH);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(secondaryColor[0], secondaryColor[1], secondaryColor[2]);
  const recipientLabel =
    data.mode === 'facture'
      ? 'FACTURÉ À'
      : data.mode === 'commande'
      ? 'DESTINATAIRE / FOURNISSEUR'
      : 'CLIENT';
  doc.text(recipientLabel, margin + 4, y + 6);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.text(doc.splitTextToSize(data.client.name || 'Client', pageW - margin * 2 - 10).slice(0, 1), margin + 4, y + 12.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  clientLines.forEach((line, idx) => {
    doc.text(line, margin + 4, y + 18 + idx * 5);
  });

  y += clientBoxH + 8;

  const tableData = data.items.map((item) => {
    const qty = clampNumber(item.qty);
    const price = clampNumber(item.price);
    const tot = qty * price;
    return [
      item.description,
      item.note,
      cleanSpaces(String(qty)),
      cleanSpaces(fmtMoney.format(price)),
      cleanSpaces(fmtMoney.format(tot)),
    ];
  });

  autoTable(doc, {
    head: [['Description', 'Note', 'Qté', 'Prix unitaire HT', 'Total HT']],
    body: tableData,
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'striped',
    styles: { fontSize: 8.5, cellPadding: 3.5, font: 'helvetica', overflow: 'linebreak' },
    headStyles: { fillColor: primaryColor, textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 'auto' },
      1: { cellWidth: 35 },
      2: { halign: 'right', cellWidth: 18 },
      3: { halign: 'right', cellWidth: 38 },
      4: { halign: 'right', cellWidth: 36 },
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  let finalY = (doc.lastAutoTable?.finalY ?? y) + 8;
  finalY = ensurePdfRoom(doc, finalY + 55);

  const curr = (data.currency || 'CFA').trim() || 'CFA';
  const subtotalNum = data.items.reduce((acc, it) => acc + clampNumber(it.qty) * clampNumber(it.price), 0);
  const vat = clampNumber(data.vatRate);
  const taxNum = (subtotalNum * vat) / 100;
  const totalNum = subtotalNum + taxNum;

  const subtotalStr = cleanSpaces(fmtMoney.format(subtotalNum));
  const taxStr = cleanSpaces(fmtMoney.format(taxNum));
  const totalStr = cleanSpaces(fmtMoney.format(totalNum));

  const boxW = 88;
  const boxH = vat > 0 ? 30 : 22;
  const boxX = pageW - margin - boxW;

  doc.setFillColor(238, 242, 255);
  doc.roundedRect(boxX, finalY, boxW, boxH, 3, 3, 'F');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);

  doc.text('Sous-total HT', boxX + 4, finalY + 8);
  if (vat > 0) doc.text(`TVA (${vat}%)`, boxX + 4, finalY + 15);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
  doc.text('Total TTC', boxX + 4, finalY + (vat > 0 ? 24 : 16));

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`${subtotalStr} ${curr}`, pageW - margin - 3, finalY + 8, { align: 'right' });
  if (vat > 0) doc.text(`${taxStr} ${curr}`, pageW - margin - 3, finalY + 15, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
  doc.text(`${totalStr} ${curr}`, pageW - margin - 3, finalY + (vat > 0 ? 24 : 16), { align: 'right' });

  let sigY = finalY + boxH + 18;
  sigY = ensurePdfRoom(doc, sigY + 18);
  doc.setDrawColor(secondaryColor[0], secondaryColor[1], secondaryColor[2]);
  doc.setLineWidth(0.5);
  doc.line(margin, sigY, margin + 60, sigY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Signature & Cachet', margin, sigY + 5);

  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text(data.emitter.name || 'Votre entreprise', pageW / 2, 288, { align: 'center' });

  const safeNum = (data.docNumber || 'document').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeTitle = title.replace(/\s+/g, '_');
  doc.save(`${safeTitle}_${safeNum}.pdf`);
  return { logoWarning };
}
