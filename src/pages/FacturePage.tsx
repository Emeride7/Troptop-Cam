import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Building2,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  GripVertical,
  History,
  Plus,
  Printer,
  Save,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import type { ConfirmOptions } from '../components/ConfirmModal';
import type {
  InvoiceDocument,
  InvoiceItem,
  InvoiceMode,
  PendingInvoiceData,
  StoredClient,
  StoredItemPreset,
  ToastType,
} from '../types';
import { exportInvoiceExcel } from '../utils/excelExport';
import { exportInvoicePDF } from '../utils/pdfExport';
import {
  clampNumber,
  downscaleImageToDataURL,
  fmtMoney,
  storage,
  todayISO,
  uid,
} from '../utils/shared';

const STORAGE_KEYS = {
  draft: 'invoiceDraft.v2',
  history: 'invoiceHistory.v2',
  counters: 'invoiceCounters.v2',
  pending: 'pendingInvoiceData',
  clients: 'invoiceClients.v2',
  items: 'invoiceItems.v2',
};

function pad3(n: string | number): string {
  return String(n).padStart(3, '0');
}

function getYearFromDate(docDate: string): string {
  const y = String(docDate || todayISO()).slice(0, 4);
  return /^\d{4}$/.test(y) ? y : String(new Date().getFullYear());
}

function getModePrefix(mode: InvoiceMode): string {
  if (mode === 'facture') return 'F';
  if (mode === 'commande') return 'BC';
  return 'PF';
}

function getModeTitle(mode: InvoiceMode): string {
  if (mode === 'facture') return 'FACTURE';
  if (mode === 'commande') return 'BON DE COMMANDE';
  return 'PRO FORMA';
}

function normalizeMode(raw: unknown): InvoiceMode {
  if (raw === 'facture' || raw === 'commande') return raw;
  return 'proforma';
}

/** Utilise bien wantedPrefix (PF <-> F <-> BC) lors du changement de mode */
function normalizeDocNumber(raw: string, mode: InvoiceMode): string {
  const wantedPrefix = getModePrefix(mode);
  const cleaned = raw.replace(/\s+/g, '').replace(/_/g, '-');
  const m = /^(PF|BC|F)[-\s]?(\d{4})[-\s]?(\d{1,6})$/i.exec(cleaned);
  if (m) {
    return `${wantedPrefix}-${m[2]}-${pad3(m[3])}`;
  }
  return raw;
}

function generateNextNumber(mode: InvoiceMode, docDate: string): string {
  const rawCounters = storage.get<Record<string, number>>(STORAGE_KEYS.counters, {});
  const counters = typeof rawCounters === 'object' && rawCounters !== null ? { ...rawCounters } : {};
  const year = getYearFromDate(docDate);
  const key = `${mode}-${year}`;
  const next = (counters[key] || 0) + 1;
  counters[key] = next;
  storage.set(STORAGE_KEYS.counters, counters);
  return `${getModePrefix(mode)}-${year}-${pad3(next)}`;
}

function createEmptyItem(): InvoiceItem {
  return { id: uid(), description: '', note: '', qty: 1, price: 0 };
}

function createInitialInvoice(): InvoiceDocument {
  const saved = storage.get<InvoiceDocument | null>(STORAGE_KEYS.draft, null);
  if (saved && Array.isArray(saved.items)) {
    const mode = normalizeMode(saved.mode);
    const docDate = saved.docDate || todayISO();
    return {
      ...saved,
      id: saved.id || uid(),
      mode,
      docDate,
      docNumber: saved.docNumber || generateNextNumber(mode, docDate),
      currency: saved.currency || 'CFA',
      vatRate: saved.vatRate ?? 18,
      emitter: saved.emitter || { name: '', address: '', extra: '', tel: '' },
      client: saved.client || { name: '', address: '', extra: '', ifu: '' },
      logo: saved.logo || null,
      items: saved.items.length ? saved.items : [createEmptyItem()],
      updatedAt: saved.updatedAt || new Date().toISOString(),
    };
  }

  const today = todayISO();
  return {
    id: uid(),
    mode: 'proforma',
    docDate: today,
    docNumber: generateNextNumber('proforma', today),
    currency: 'CFA',
    vatRate: 18,
    emitter: { name: '', address: '', extra: '', tel: '' },
    client: { name: '', address: '', extra: '', ifu: '' },
    logo: null,
    items: [createEmptyItem()],
    updatedAt: new Date().toISOString(),
  };
}

interface FacturePageProps {
  themeColor: string;
  showToast: (text: string, type?: ToastType) => void;
  requestConfirm: (options: ConfirmOptions) => Promise<boolean>;
}

export function FacturePage({
  themeColor,
  showToast,
  requestConfirm,
}: FacturePageProps) {
  const [doc, setDoc] = useState<InvoiceDocument>(() => createInitialInvoice());
  const [history, setHistory] = useState<InvoiceDocument[]>(() =>
    storage.get<InvoiceDocument[]>(STORAGE_KEYS.history, [])
  );
  const [clientsList, setClientsList] = useState<StoredClient[]>(() =>
    storage.get<StoredClient[]>(STORAGE_KEYS.clients, [])
  );
  const [itemPresets, setItemPresets] = useState<StoredItemPreset[]>(() =>
    storage.get<StoredItemPreset[]>(STORAGE_KEYS.items, [])
  );

  // Saisie fluide pour nombres (évite les sauts de curseur en cours de frappe)
  const [draftNumeric, setDraftNumeric] = useState<Record<string, string>>({});

  // Historique
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historySearch, setHistorySearch] = useState('');

  // Drag & drop
  const [draggedItemId, setDraggedItemId] = useState<string | null>(null);

  const logoInputRef = useRef<HTMLInputElement>(null);
  const pendingCheckedRef = useRef(false);

  const syncClientsAndItems = useCallback((currentDoc: InvoiceDocument) => {
    const clients = storage.get<StoredClient[]>(STORAGE_KEYS.clients, []);
    const clientName = currentDoc.client.name.trim();
    if (clientName) {
      const entry: StoredClient = {
        name: clientName,
        address: currentDoc.client.address.trim(),
        extra: currentDoc.client.extra.trim(),
        ifu: currentDoc.client.ifu.trim(),
      };
      const idx = clients.findIndex((c) => c.name.toLowerCase() === clientName.toLowerCase());
      if (idx >= 0) clients[idx] = entry;
      else clients.unshift(entry);
      if (clients.length > 50) clients.length = 50;
      storage.set(STORAGE_KEYS.clients, clients);
      setClientsList([...clients]);
    }

    const items = storage.get<StoredItemPreset[]>(STORAGE_KEYS.items, []);
    const seen = new Set<string>();
    let itemsChanged = false;
    for (const row of currentDoc.items) {
      const desc = row.description.trim();
      const price = clampNumber(row.price);
      if (!desc || price <= 0 || seen.has(desc.toLowerCase())) continue;
      seen.add(desc.toLowerCase());
      const preset: StoredItemPreset = { description: desc, price };
      const idx = items.findIndex((i) => i.description.toLowerCase() === desc.toLowerCase());
      if (idx >= 0) items[idx] = preset;
      else items.unshift(preset);
      itemsChanged = true;
    }
    if (itemsChanged) {
      if (items.length > 100) items.length = 100;
      storage.set(STORAGE_KEYS.items, items);
      setItemPresets([...items]);
    }
  }, []);

  // Sauvegarde automatique du brouillon (debounced)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const ok = storage.set(STORAGE_KEYS.draft, doc);
      if (!ok) {
        showToast('Sauvegarde locale impossible (espace saturé ou navigation privée).', 'error');
      }
      syncClientsAndItems(doc);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [doc, showToast, syncClientsAndItems]);

  const archiveDocument = useCallback(
    (targetDoc: InvoiceDocument, silent = false) => {
      const entry: InvoiceDocument = {
        ...targetDoc,
        savedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const prev = storage.get<InvoiceDocument[]>(STORAGE_KEYS.history, []);
      const top = prev[0];
      const sameTop =
        top && top.id === entry.id && top.docNumber === entry.docNumber && top.updatedAt === targetDoc.updatedAt;
      const next = sameTop ? prev : [entry, ...prev].slice(0, 50);
      storage.set(STORAGE_KEYS.history, next);
      setHistory(next);
      syncClientsAndItems(entry);
      if (!silent) showToast('Document sauvegardé dans l’historique.', 'success');
    },
    [showToast, syncClientsAndItems]
  );

  // Import sécurisé des données provenant du module Entretien
  useEffect(() => {
    if (pendingCheckedRef.current) return;
    pendingCheckedRef.current = true;

    const pending = storage.get<PendingInvoiceData | null>(STORAGE_KEYS.pending, null);
    if (!pending) return;

    const applyPending = async () => {
      const hasExistingContent =
        doc.client.name.trim() !== '' ||
        doc.items.some((it) => it.description.trim() !== '' || (it.qty > 0 && it.price > 0));

      if (hasExistingContent) {
        const ok = await requestConfirm({
          title: 'Importer le rapport de maintenance ?',
          message:
            'Un brouillon de facture est déjà en cours. Voulez-vous l’archiver dans l’historique et le remplacer par les données du rapport d’entretien ?',
          confirmLabel: 'Archiver et importer',
          cancelLabel: 'Conserver le brouillon',
        });
        if (!ok) {
          storage.remove(STORAGE_KEYS.pending);
          return;
        }
        archiveDocument(doc, true);
      }

      const nextItems: InvoiceItem[] =
        Array.isArray(pending.items) && pending.items.length > 0
          ? pending.items.map((it) => ({
              id: uid(),
              description: it.description || '',
              note: it.note || '',
              qty: clampNumber(it.qty, 1),
              price: clampNumber(it.price, 0),
            }))
          : [createEmptyItem()];

      setDoc((prev) => ({
        ...prev,
        id: uid(),
        emitter: {
          name: prev.emitter.name || pending.emitter?.name || '',
          address: prev.emitter.address || pending.emitter?.address || '',
          extra: prev.emitter.extra || pending.emitter?.extra || '',
          tel: prev.emitter.tel || pending.emitter?.tel || '',
        },
        logo: prev.logo || pending.emitter?.logo || null,
        client: {
          name: pending.client?.name || '',
          address: pending.client?.address || '',
          extra: pending.client?.extra || '',
          ifu: pending.client?.ifu || '',
        },
        items: nextItems,
        updatedAt: new Date().toISOString(),
      }));
      setDraftNumeric({});
      storage.remove(STORAGE_KEYS.pending);
      showToast('Données du rapport de maintenance importées.', 'success');
    };

    void applyPending();
  }, [archiveDocument, doc, requestConfirm, showToast]);

  // Raccourcis clavier (Escape + Ctrl/Cmd+S)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && historyOpen) setHistoryOpen(false);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        storage.set(STORAGE_KEYS.draft, doc);
        showToast('Brouillon sauvegardé.', 'success');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [doc, historyOpen, showToast]);

  const totals = useMemo(() => {
    const subtotal = doc.items.reduce(
      (sum, it) => sum + clampNumber(it.qty) * clampNumber(it.price),
      0
    );
    const vat = clampNumber(doc.vatRate);
    const tax = (subtotal * vat) / 100;
    const grandTotal = subtotal + tax;
    return { subtotal, tax, grandTotal, vat };
  }, [doc.items, doc.vatRate]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return history;
    return history.filter((item) =>
      [item.docNumber, item.client?.name, item.docDate, item.mode]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [history, historySearch]);

  function handleModeSwitch(mode: InvoiceMode) {
    setDoc((prev) => {
      const trimmed = prev.docNumber.trim();
      const nextNum = trimmed
        ? normalizeDocNumber(trimmed, mode)
        : generateNextNumber(mode, prev.docDate);
      return {
        ...prev,
        mode,
        docNumber: nextNum,
        updatedAt: new Date().toISOString(),
      };
    });
  }

  function handleDateChange(newDate: string) {
    setDoc((prev) => {
      const cur = prev.docNumber.trim();
      const nextYear = getYearFromDate(newDate);
      const nextNum = /^(PF|BC|F)-\d{4}-\d{3,}$/i.test(cur)
        ? normalizeDocNumber(cur.replace(/-(\d{4})-/, `-${nextYear}-`), prev.mode)
        : prev.docNumber;
      return {
        ...prev,
        docDate: newDate,
        docNumber: nextNum,
        updatedAt: new Date().toISOString(),
      };
    });
  }

  function handleClientNameChange(name: string) {
    const match = clientsList.find((c) => c.name.toLowerCase() === name.trim().toLowerCase());
    setDoc((prev) => ({
      ...prev,
      client: match
        ? {
            name: match.name,
            address: match.address || prev.client.address,
            extra: match.extra || prev.client.extra,
            ifu: match.ifu || prev.client.ifu,
          }
        : { ...prev.client, name },
      updatedAt: new Date().toISOString(),
    }));
  }

  function updateItem(id: string, patch: Partial<InvoiceItem>) {
    setDoc((prev) => ({
      ...prev,
      items: prev.items.map((it) => (it.id === id ? { ...it, ...patch } : it)),
      updatedAt: new Date().toISOString(),
    }));
  }

  function handleItemDescriptionChange(id: string, value: string) {
    const preset = itemPresets.find((p) => p.description.toLowerCase() === value.trim().toLowerCase());
    if (preset) {
      setDraftNumeric((prev) => {
        const copy = { ...prev };
        delete copy[`${id}-price`];
        return copy;
      });
      updateItem(id, { description: value, price: preset.price });
    } else {
      updateItem(id, { description: value });
    }
  }

  function handleNumericChange(rowId: string, field: 'qty' | 'price', raw: string) {
    const key = `${rowId}-${field}`;
    setDraftNumeric((prev) => ({ ...prev, [key]: raw }));
    const parsed = raw === '' ? 0 : Number(raw.replace(',', '.'));
    if (Number.isFinite(parsed)) {
      updateItem(rowId, { [field]: Math.max(0, parsed) });
    }
  }

  function handleNumericBlur(rowId: string, field: 'qty' | 'price') {
    const key = `${rowId}-${field}`;
    setDraftNumeric((prev) => {
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
  }

  function removeItemRow(id: string) {
    setDoc((prev) => {
      const remaining = prev.items.filter((it) => it.id !== id);
      return {
        ...prev,
        items: remaining.length > 0 ? remaining : [createEmptyItem()],
        updatedAt: new Date().toISOString(),
      };
    });
  }

  function handleRowDrop(targetId: string) {
    if (!draggedItemId || draggedItemId === targetId) return;
    setDoc((prev) => {
      const list = [...prev.items];
      const fromIdx = list.findIndex((it) => it.id === draggedItemId);
      const toIdx = list.findIndex((it) => it.id === targetId);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      return { ...prev, items: list, updatedAt: new Date().toISOString() };
    });
    setDraggedItemId(null);
  }

  function moveItemRow(id: string, direction: -1 | 1) {
    setDoc((prev) => {
      const list = [...prev.items];
      const idx = list.findIndex((it) => it.id === id);
      const targetIdx = idx + direction;
      if (idx === -1 || targetIdx < 0 || targetIdx >= list.length) return prev;
      const [moved] = list.splice(idx, 1);
      list.splice(targetIdx, 0, moved);
      return { ...prev, items: list, updatedAt: new Date().toISOString() };
    });
  }

  async function handleLogoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await downscaleImageToDataURL(file, { max: 360, quality: 0.86 });
      setDoc((prev) => ({ ...prev, logo: dataUrl, updatedAt: new Date().toISOString() }));
      showToast('Logo ajouté.', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Impossible de charger le logo.',
        'error'
      );
    } finally {
      e.target.value = '';
    }
  }

  function validateBeforeExport(): boolean {
    if (!doc.docNumber.trim()) {
      showToast('Veuillez renseigner le numéro du document.', 'error');
      return false;
    }
    const hasAny = doc.items.some(
      (it) => it.description.trim() !== '' || (clampNumber(it.qty) > 0 && clampNumber(it.price) > 0)
    );
    if (!hasAny) {
      showToast('Ajoutez au moins une prestation non vide avant d’exporter.', 'error');
      return false;
    }
    return true;
  }

  function handleExportPDF() {
    if (!validateBeforeExport()) return;
    try {
      const { logoWarning } = exportInvoicePDF({ data: doc, themeColor });
      if (logoWarning) {
        showToast('PDF généré (le logo n’a pas pu être intégré).', 'warning');
      } else {
        showToast('PDF téléchargé.', 'success');
      }
    } catch {
      showToast('Erreur lors de la génération du PDF.', 'error');
    }
  }

  function handleExportExcel() {
    if (!validateBeforeExport()) return;
    try {
      exportInvoiceExcel(doc);
      showToast('Fichier Excel téléchargé.', 'success');
    } catch {
      showToast('Erreur lors de la génération Excel.', 'error');
    }
  }

  async function handleNewDocument() {
    const ok = await requestConfirm({
      title: 'Créer un nouveau document ?',
      message:
        'Le document en cours (s’il contient des lignes ou un client) sera sauvegardé dans l’historique avant de créer un nouveau document.',
      confirmLabel: 'Nouveau document',
    });
    if (!ok) return;

    const hasContent =
      doc.client.name.trim() !== '' ||
      doc.items.some((it) => it.description.trim() !== '' || (it.qty > 0 && it.price > 0));
    if (hasContent) {
      archiveDocument(doc, true);
    }

    const today = todayISO();
    const targetMode = doc.mode;
    const nextNumber = generateNextNumber(targetMode, today);

    setDraftNumeric({});
    setDoc((prev) => ({
      id: uid(),
      mode: targetMode,
      docDate: today,
      docNumber: nextNumber,
      currency: prev.currency || 'CFA',
      vatRate: prev.vatRate ?? 18,
      emitter: prev.emitter,
      logo: prev.logo,
      client: { name: '', address: '', extra: '', ifu: '' },
      items: [createEmptyItem()],
      updatedAt: new Date().toISOString(),
    }));
    showToast('Nouveau document prêt.', 'success');
  }

  async function handleLoadHistoryItem(item: InvoiceDocument) {
    const ok = await requestConfirm({
      title: 'Charger ce document ?',
      message: `Le document actuel sera d'abord sauvegardé dans l'historique avant d'ouvrir ${item.docNumber}.`,
      confirmLabel: 'Charger',
    });
    if (!ok) return;

    archiveDocument(doc, true);
    setDraftNumeric({});
    setDoc({
      ...item,
      items: item.items?.length ? item.items : [createEmptyItem()],
      updatedAt: new Date().toISOString(),
    });
    setHistoryOpen(false);
    showToast('Document chargé.', 'success');
  }

  async function handleDeleteHistoryItem(item: InvoiceDocument) {
    const token = (item.docNumber || '').trim();
    const ok = await requestConfirm({
      title: 'Supprimer ce document archivé ?',
      message: `Cette action est irréversible. Document : ${token || 'Sans numéro'} (${item.client?.name || 'Inconnu'}).`,
      confirmLabel: 'Supprimer définitivement',
      danger: true,
      requireExactText: token || undefined,
    });
    if (!ok) return;

    const next = history.filter((h) => h.id !== item.id);
    storage.set(STORAGE_KEYS.history, next);
    setHistory(next);
    showToast('Document supprimé de l’historique.', 'success');
  }

  const currLabel = (doc.currency || 'CFA').trim() || 'CFA';

  return (
    <div className="mx-auto max-w-6xl px-3 py-4 sm:px-6 sm:py-6 lg:px-8">
      {/* Barre d'outils */}
      <div className="no-print mb-5 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:mb-6 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-4 sm:py-3">
        <div
          className="grid w-full grid-cols-3 items-center gap-1 rounded-lg bg-slate-100 p-1 sm:flex sm:w-auto"
          role="tablist"
          aria-label="Type de document"
        >
          <button
            type="button"
            role="tab"
            aria-selected={doc.mode === 'proforma'}
            onClick={() => handleModeSwitch('proforma')}
            className={`min-h-[40px] rounded-md px-2 py-1.5 text-[11px] font-bold transition-colors whitespace-nowrap sm:min-h-0 sm:px-3.5 sm:text-xs ${
              doc.mode === 'proforma'
                ? 'bg-[var(--primary)] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            PRO FORMA
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={doc.mode === 'facture'}
            onClick={() => handleModeSwitch('facture')}
            className={`min-h-[40px] rounded-md px-2 py-1.5 text-[11px] font-bold transition-colors whitespace-nowrap sm:min-h-0 sm:px-3.5 sm:text-xs ${
              doc.mode === 'facture'
                ? 'bg-[var(--primary)] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            FACTURE
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={doc.mode === 'commande'}
            onClick={() => handleModeSwitch('commande')}
            className={`min-h-[40px] rounded-md px-2 py-1.5 text-[11px] font-bold transition-colors whitespace-nowrap sm:min-h-0 sm:px-3.5 sm:text-xs ${
              doc.mode === 'commande'
                ? 'bg-[var(--primary)] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span className="sm:hidden">COMMANDE</span>
            <span className="hidden sm:inline">BON DE COMMANDE</span>
          </button>
        </div>

        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap sm:min-h-0"
          >
            <History className="h-3.5 w-3.5 shrink-0" />
            <span>Historique ({history.length})</span>
          </button>
          <button
            type="button"
            onClick={() => archiveDocument(doc, false)}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap sm:min-h-0"
          >
            <Save className="h-3.5 w-3.5 shrink-0" />
            <span>Sauvegarder</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap sm:min-h-0"
          >
            <Printer className="h-3.5 w-3.5 shrink-0" />
            <span>Imprimer</span>
          </button>
          <button
            type="button"
            onClick={handleExportPDF}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[var(--primary)] px-3 py-2 text-xs font-semibold text-white hover:opacity-90 whitespace-nowrap sm:min-h-0"
          >
            <FileText className="h-3.5 w-3.5 shrink-0" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap sm:min-h-0"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={handleNewDocument}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-700 whitespace-nowrap sm:min-h-0"
          >
            <FilePlus2 className="h-3.5 w-3.5 shrink-0" />
            <span>Nouveau</span>
          </button>
        </div>
      </div>

      {/* Feuille de facture */}
      <div className="print-clean-card overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {/* En-tête */}
        <div className="flex flex-col justify-between gap-5 border-b border-slate-200 bg-slate-50/70 p-4 sm:gap-6 sm:p-6 md:flex-row md:items-start">
          <div className="flex flex-1 flex-col gap-4 sm:flex-row">
            <div className="shrink-0">
              <input
                ref={logoInputRef}
                type="file"
                accept="image/*"
                onChange={handleLogoChange}
                className="hidden"
              />
              {doc.logo ? (
                <div className="flex flex-col items-start gap-1.5 sm:items-center">
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    title="Changer le logo"
                    className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 sm:h-24 sm:w-24"
                  >
                    <img
                      src={doc.logo}
                      alt="Logo entreprise"
                      className="max-h-full max-w-full object-contain"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDoc((prev) => ({ ...prev, logo: null }))}
                    className="no-print text-xs font-medium text-red-600 hover:underline"
                  >
                    Retirer
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="no-print flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 bg-white text-xs font-medium text-slate-500 transition-colors hover:border-[var(--primary)] hover:text-[var(--primary)] sm:h-24 sm:w-24"
                >
                  <Upload className="h-4 w-4" />
                  <span>Logo</span>
                </button>
              )}
            </div>

            <div className="grid flex-1 grid-cols-1 gap-2.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--primary)]">
                <Building2 className="h-3.5 w-3.5" />
                <span>Prestataire</span>
              </div>
              <div>
                <label
                  htmlFor="facEmitterName"
                  className="no-print mb-1 block text-xs font-semibold text-slate-600"
                >
                  Nom de l'entreprise (Prestataire)
                </label>
                <input
                  id="facEmitterName"
                  type="text"
                  value={doc.emitter.name}
                  onChange={(e) =>
                    setDoc((prev) => ({
                      ...prev,
                      emitter: { ...prev.emitter, name: e.target.value },
                    }))
                  }
                  placeholder="Nom de l'entreprise (ex : CamTech SARL)"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base font-bold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-[var(--primary)] focus:outline-none sm:py-1.5 sm:text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="facEmitterAddress"
                  className="no-print mb-1 block text-xs font-semibold text-slate-600"
                >
                  Adresse du prestataire
                </label>
                <input
                  id="facEmitterAddress"
                  type="text"
                  value={doc.emitter.address}
                  onChange={(e) =>
                    setDoc((prev) => ({
                      ...prev,
                      emitter: { ...prev.emitter, address: e.target.value },
                    }))
                  }
                  placeholder="Adresse (rue, quartier, ville)"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base text-slate-700 placeholder:text-slate-400 focus:border-[var(--primary)] focus:outline-none sm:py-1.5 sm:text-xs"
                />
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="facEmitterExtra"
                    className="no-print mb-1 block text-xs font-semibold text-slate-600"
                  >
                    Complément d'adresse
                  </label>
                  <input
                    id="facEmitterExtra"
                    type="text"
                    value={doc.emitter.extra}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        emitter: { ...prev.emitter, extra: e.target.value },
                      }))
                    }
                    placeholder="Bâtiment, BP, RCCM..."
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base text-slate-700 placeholder:text-slate-400 focus:border-[var(--primary)] focus:outline-none sm:py-1.5 sm:text-xs"
                  />
                </div>
                <div>
                  <label
                    htmlFor="facEmitterTel"
                    className="no-print mb-1 block text-xs font-semibold text-slate-600"
                  >
                    Téléphone
                  </label>
                  <input
                    id="facEmitterTel"
                    type="tel"
                    value={doc.emitter.tel}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        emitter: { ...prev.emitter, tel: e.target.value },
                      }))
                    }
                    placeholder="Téléphone (ex : +229 01 97 00 00 00)"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base text-slate-700 placeholder:text-slate-400 focus:border-[var(--primary)] focus:outline-none sm:py-1.5 sm:text-xs"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Titre et références */}
          <div className="w-full space-y-3 md:w-72 md:text-right">
            <div className="font-display text-xl font-extrabold tracking-tight text-[var(--primary)] sm:text-2xl">
              {getModeTitle(doc.mode)}
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-1">
              <div>
                <label htmlFor="docNumber" className="mb-1 block text-left text-xs font-semibold text-slate-600 md:text-right">
                  N° de document
                </label>
                <input
                  id="docNumber"
                  type="text"
                  value={doc.docNumber}
                  onChange={(e) =>
                    setDoc((prev) => ({ ...prev, docNumber: e.target.value }))
                  }
                  placeholder={`${getModePrefix(doc.mode)}-2026-001`}
                  className="font-mono-num w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base font-semibold text-slate-900 focus:border-[var(--primary)] focus:outline-none sm:py-1.5 sm:text-sm md:text-right"
                />
              </div>

              <div>
                <label htmlFor="docDate" className="mb-1 block text-left text-xs font-semibold text-slate-600 md:text-right">
                  Date d'émission
                </label>
                <input
                  id="docDate"
                  type="date"
                  value={doc.docDate}
                  onChange={(e) => handleDateChange(e.target.value)}
                  className="font-mono-num w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base text-slate-800 focus:border-[var(--primary)] focus:outline-none sm:py-1.5 sm:text-sm md:text-right"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Corps du document */}
        <div className="space-y-5 p-4 sm:space-y-6 sm:p-6">
          {/* Bloc client */}
          <section className="rounded-xl border border-slate-200 bg-slate-50/50 p-4">
            <div className="mb-3 flex items-center gap-2 text-xs font-bold text-[var(--primary)]">
              <UserCheck className="h-3.5 w-3.5" />
              <span>
                {doc.mode === 'facture'
                  ? 'Facturé à'
                  : doc.mode === 'commande'
                  ? 'Destinataire / Fournisseur'
                  : 'Client'}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label
                  htmlFor="facClientName"
                  className="no-print mb-1 block text-xs font-semibold text-slate-600"
                >
                  Nom du client
                </label>
                <input
                  id="facClientName"
                  type="text"
                  list="clientDatalist"
                  value={doc.client.name}
                  onChange={(e) => handleClientNameChange(e.target.value)}
                  placeholder="Nom du client ou de la société"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-[var(--primary)] focus:outline-none sm:text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="facClientAddress"
                  className="no-print mb-1 block text-xs font-semibold text-slate-600"
                >
                  Adresse du client
                </label>
                <input
                  id="facClientAddress"
                  type="text"
                  value={doc.client.address}
                  onChange={(e) =>
                    setDoc((prev) => ({
                      ...prev,
                      client: { ...prev.client, address: e.target.value },
                    }))
                  }
                  placeholder="Adresse (rue, quartier, ville)"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base text-slate-700 placeholder:text-slate-400 focus:border-[var(--primary)] focus:outline-none sm:text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="facClientExtra"
                  className="no-print mb-1 block text-xs font-semibold text-slate-600"
                >
                  Complément d'adresse / Téléphone
                </label>
                <input
                  id="facClientExtra"
                  type="text"
                  value={doc.client.extra}
                  onChange={(e) =>
                    setDoc((prev) => ({
                      ...prev,
                      client: { ...prev.client, extra: e.target.value },
                    }))
                  }
                  placeholder="Bâtiment, BP ou téléphone"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base text-slate-700 placeholder:text-slate-400 focus:border-[var(--primary)] focus:outline-none sm:text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label
                  htmlFor="facClientIfu"
                  className="no-print mb-1 block text-xs font-semibold text-slate-600"
                >
                  IFU / N° fiscal (optionnel)
                </label>
                <input
                  id="facClientIfu"
                  type="text"
                  value={doc.client.ifu}
                  onChange={(e) =>
                    setDoc((prev) => ({
                      ...prev,
                      client: { ...prev.client, ifu: e.target.value },
                    }))
                  }
                  placeholder="Identifiant fiscal du client (optionnel)"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base text-slate-700 placeholder:text-slate-400 focus:border-[var(--primary)] focus:outline-none sm:text-sm"
                />
              </div>
            </div>
          </section>

          {/* Tableau des prestations */}
          <section>
            {/* Vue Mobile (cartes empilées sans scroll horizontal) */}
            <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white md:hidden print:hidden">
              {doc.items.map((item, idx) => {
                const qtyKey = `${item.id}-qty`;
                const priceKey = `${item.id}-price`;
                const qtyVal = draftNumeric[qtyKey] ?? String(item.qty);
                const priceVal = draftNumeric[priceKey] ?? String(item.price);
                const lineTotal = clampNumber(item.qty) * clampNumber(item.price);

                return (
                  <div key={item.id} className="space-y-3 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold tracking-wide text-slate-500 uppercase">
                        Ligne {idx + 1}
                      </span>
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveItemRow(item.id, -1)}
                          aria-label="Monter cette ligne"
                          className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <ArrowUp className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === doc.items.length - 1}
                          onClick={() => moveItemRow(item.id, 1)}
                          aria-label="Descendre cette ligne"
                          className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <ArrowDown className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeItemRow(item.id)}
                          aria-label="Supprimer cette ligne"
                          className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-600">
                        Description
                      </label>
                      <input
                        type="text"
                        list="itemDatalist"
                        value={item.description}
                        onChange={(e) =>
                          handleItemDescriptionChange(item.id, e.target.value)
                        }
                        placeholder="Description de la prestation"
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-base text-slate-900 focus:border-[var(--primary)] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-600">
                        Note (optionnelle)
                      </label>
                      <input
                        type="text"
                        value={item.note}
                        onChange={(e) => updateItem(item.id, { note: e.target.value })}
                        placeholder="Détails, référence, S/N..."
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-base text-slate-700 focus:border-[var(--primary)] focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-600">
                          Qté
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          inputMode="decimal"
                          value={qtyVal}
                          onChange={(e) => handleNumericChange(item.id, 'qty', e.target.value)}
                          onBlur={() => handleNumericBlur(item.id, 'qty')}
                          className="font-mono-num w-full rounded-lg border border-slate-200 px-3 py-2 text-right text-base text-slate-900 focus:border-[var(--primary)] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-600">
                          Prix unitaire ({currLabel})
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          inputMode="decimal"
                          value={priceVal}
                          onChange={(e) => handleNumericChange(item.id, 'price', e.target.value)}
                          onBlur={() => handleNumericBlur(item.id, 'price')}
                          className="font-mono-num w-full rounded-lg border border-slate-200 px-3 py-2 text-right text-base text-slate-900 focus:border-[var(--primary)] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 text-sm">
                      <span className="font-medium text-slate-500">Total HT</span>
                      <span className="font-mono-num font-bold text-slate-900">
                        {fmtMoney.format(lineTotal)} {currLabel}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Vue Desktop & Impression */}
            <div className="hidden overflow-x-auto rounded-xl border border-slate-200 md:block print:block">
              <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="no-print w-8 px-2 py-3"></th>
                    <th className="px-3 py-3">Description</th>
                    <th className="w-48 px-3 py-3">Note</th>
                    <th className="w-24 px-3 py-3 text-right">Qté</th>
                    <th className="w-36 px-3 py-3 text-right">Prix unitaire HT</th>
                    <th className="w-36 px-3 py-3 text-right">Total HT</th>
                    <th className="no-print w-16 px-2 py-3 text-right"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {doc.items.map((item) => {
                    const qtyKey = `${item.id}-qty`;
                    const priceKey = `${item.id}-price`;
                    const qtyVal = draftNumeric[qtyKey] ?? String(item.qty);
                    const priceVal = draftNumeric[priceKey] ?? String(item.price);
                    const lineTotal = clampNumber(item.qty) * clampNumber(item.price);

                    return (
                      <tr
                        key={item.id}
                        draggable
                        onDragStart={() => setDraggedItemId(item.id)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => handleRowDrop(item.id)}
                        onDragEnd={() => setDraggedItemId(null)}
                        className={`hover:bg-slate-50/60 ${
                          draggedItemId === item.id ? 'opacity-50' : ''
                        }`}
                      >
                        <td className="no-print cursor-grab px-2 py-2.5 text-slate-400">
                          <GripVertical className="h-4 w-4" />
                        </td>
                        <td className="px-3 py-2.5">
                          <input
                            type="text"
                            list="itemDatalist"
                            value={item.description}
                            onChange={(e) =>
                              handleItemDescriptionChange(item.id, e.target.value)
                            }
                            placeholder="Description de la prestation"
                            className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-sm text-slate-900 focus:border-[var(--primary)] focus:outline-none"
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <input
                            type="text"
                            value={item.note}
                            onChange={(e) => updateItem(item.id, { note: e.target.value })}
                            placeholder="Note (optionnelle)"
                            className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 focus:border-[var(--primary)] focus:outline-none"
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            inputMode="decimal"
                            value={qtyVal}
                            onChange={(e) => handleNumericChange(item.id, 'qty', e.target.value)}
                            onBlur={() => handleNumericBlur(item.id, 'qty')}
                            className="font-mono-num w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-right text-sm text-slate-900 focus:border-[var(--primary)] focus:outline-none"
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            inputMode="decimal"
                            value={priceVal}
                            onChange={(e) => handleNumericChange(item.id, 'price', e.target.value)}
                            onBlur={() => handleNumericBlur(item.id, 'price')}
                            className="font-mono-num w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-right text-sm text-slate-900 focus:border-[var(--primary)] focus:outline-none"
                          />
                        </td>
                        <td className="font-mono-num px-3 py-2.5 text-right font-semibold text-slate-900 whitespace-nowrap">
                          {fmtMoney.format(lineTotal)}
                        </td>
                        <td className="no-print px-2 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => removeItemRow(item.id)}
                            aria-label="Supprimer cette ligne"
                            className="rounded-md p-1.5 text-red-600 transition-colors hover:bg-red-50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <button
              type="button"
              onClick={() =>
                setDoc((prev) => ({
                  ...prev,
                  items: [...prev.items, createEmptyItem()],
                }))
              }
              className="no-print mt-3 inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 sm:min-h-0 sm:w-auto"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Ajouter une ligne</span>
            </button>
          </section>

          {/* Totaux & Paramètres TVA/Devise */}
          <div className="flex flex-col justify-between gap-5 border-t border-slate-100 pt-5 sm:gap-6 sm:pt-6 md:flex-row md:items-start">
            <div className="no-print grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-center sm:gap-4">
              <div>
                <label htmlFor="vatRate" className="mb-1 block text-xs font-semibold text-slate-600">
                  TVA (%)
                </label>
                <input
                  id="vatRate"
                  type="number"
                  min="0"
                  step="0.1"
                  value={doc.vatRate}
                  onChange={(e) =>
                    setDoc((prev) => ({
                      ...prev,
                      vatRate: clampNumber(e.target.value),
                    }))
                  }
                  className="font-mono-num w-full rounded-lg border border-slate-200 px-3 py-2 text-base text-slate-900 focus:border-[var(--primary)] focus:outline-none sm:w-28 sm:text-sm"
                />
              </div>

              <div>
                <label htmlFor="currencyInput" className="mb-1 block text-xs font-semibold text-slate-600">
                  Devise
                </label>
                <input
                  id="currencyInput"
                  type="text"
                  value={doc.currency}
                  onChange={(e) => setDoc((prev) => ({ ...prev, currency: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-base font-semibold text-slate-900 focus:border-[var(--primary)] focus:outline-none sm:w-28 sm:text-sm"
                />
              </div>
            </div>

            <div className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-4 md:w-80">
              <div className="space-y-2 text-sm">
                <div className="flex items-center justify-between text-slate-600">
                  <span>Sous-total HT</span>
                  <span className="font-mono-num font-medium text-slate-900">
                    {fmtMoney.format(totals.subtotal)} {currLabel}
                  </span>
                </div>
                {totals.vat > 0 && (
                  <div className="flex items-center justify-between text-slate-600">
                    <span>TVA ({totals.vat}%)</span>
                    <span className="font-mono-num font-medium text-slate-900">
                      {fmtMoney.format(totals.tax)} {currLabel}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between border-t border-slate-200 pt-2.5 text-base font-bold text-[var(--primary)]">
                  <span>Total TTC</span>
                  <span className="font-mono-num">
                    {fmtMoney.format(totals.grandTotal)} {currLabel}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Signature */}
          <div className="flex flex-col justify-between gap-6 border-t border-slate-100 pt-6 sm:flex-row sm:items-end">
            <div className="w-full sm:w-56">
              <p className="text-xs font-semibold text-slate-600">Signature &amp; Cachet</p>
              <div className="mt-10 border-t border-dashed border-slate-300 pt-1.5 text-xs text-slate-400">
                Nom &amp; Cachet
              </div>
            </div>
            <div className="text-xs text-slate-500 sm:text-right">
              <p className="font-semibold text-slate-700">
                {doc.emitter.name || 'Votre entreprise'}
              </p>
              <p>Document généré avec CamSuite</p>
            </div>
          </div>
        </div>
      </div>

      {/* Datalists d'autocomplétion */}
      <datalist id="clientDatalist">
        {clientsList.map((c) => (
          <option key={c.name} value={c.name} />
        ))}
      </datalist>
      <datalist id="itemDatalist">
        {itemPresets.map((it) => (
          <option key={it.description} value={it.description} />
        ))}
      </datalist>

      {/* Panneau latéral Historique */}
      {historyOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Historique des factures"
          onClick={(e) => {
            if (e.target === e.currentTarget) setHistoryOpen(false);
          }}
        >
          <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-[var(--primary)] px-5 py-4 text-white">
              <div className="flex items-center gap-2 font-bold">
                <History className="h-4 w-4" />
                <span>Historique des documents</span>
              </div>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                aria-label="Fermer l'historique"
                className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-slate-100 p-4">
              <input
                type="search"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Rechercher par N°, client, date..."
                autoFocus
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-base focus:border-[var(--primary)] focus:outline-none sm:text-sm"
              />
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {filteredHistory.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">
                  {historySearch ? 'Aucun résultat.' : 'Aucun document sauvegardé.'}
                </p>
              ) : (
                filteredHistory.map((item) => {
                  const sub = (item.items || []).reduce(
                    (s, row) => s + clampNumber(row.qty) * clampNumber(row.price),
                    0
                  );
                  const ttc = sub + (sub * clampNumber(item.vatRate)) / 100;
                  const savedLabel = item.savedAt
                    ? new Date(item.savedAt).toLocaleDateString('fr-FR', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : '';

                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/60 p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-num text-sm font-bold text-slate-900">
                          {getModeTitle(item.mode)} — {item.docNumber || '?'}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">
                        Client : <strong className="font-semibold">{item.client?.name || 'Inconnu'}</strong>
                      </p>
                      <p className="mt-0.5 text-xs text-slate-400">
                        Date : {item.docDate || '?'} {savedLabel ? `· Sauvegardé le ${savedLabel}` : ''}
                      </p>
                      <p className="mt-2 font-mono-num text-sm font-bold text-[var(--primary)]">
                        {fmtMoney.format(ttc)} {item.currency || 'CFA'}
                      </p>
                      <div className="mt-3 flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleLoadHistoryItem(item)}
                          className="min-h-[40px] flex-1 rounded-lg bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                        >
                          Charger
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteHistoryItem(item)}
                          className="min-h-[40px] rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                        >
                          Supprimer
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
