import { ArrowRight, CheckCircle2, FileSpreadsheet, FileText, Wrench } from 'lucide-react';
import type { AppRoute, InvoiceDocument, MaintenanceData, MaintenanceReport } from '../types';
import { storage } from '../utils/shared';

interface HomePageProps {
  onNavigate: (route: AppRoute) => void;
}

export function HomePage({ onNavigate }: HomePageProps) {
  const maintenance = storage.get<MaintenanceData | null>('cameraMaintenanceData', null);
  const reports = storage.get<MaintenanceReport[]>('maintenanceReports.v2', []);
  const invoices = storage.get<InvoiceDocument[]>('invoiceHistory.v2', []);

  const isFunctionalStatus = (etat: string) => {
    const found = maintenance?.statuses?.find((s) => s.label === etat);
    return found ? found.isFunctional : etat === 'Bon';
  };

  const cameraCount = maintenance?.cameras?.length ?? 0;
  const workingCount = maintenance?.cameras?.filter((c) => isFunctionalStatus(c.etat)).length ?? 0;
  const faultyCount = maintenance?.cameras?.filter((c) => !isFunctionalStatus(c.etat)).length ?? 0;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      {/* En-tête éditorial sobre */}
      <section className="rounded-2xl border border-slate-200 bg-white p-8 sm:p-10">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold tracking-wider text-[var(--primary)] uppercase">
            Suite de gestion technique &amp; commerciale
          </p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl [text-wrap:balance]">
            Pilotez la maintenance de vos caméras et votre facturation
          </h1>
          <p className="mt-3 text-base leading-relaxed text-slate-600">
            Rédigez vos rapports d'inspection sur le terrain, identifiez les pannes par emplacement et transformez votre diagnostic en Pro Forma ou Facture en un clic.
          </p>
        </div>

        {/* Compteurs réels issus du stockage local */}
        <div className="mt-8 grid grid-cols-1 gap-4 border-t border-slate-100 pt-6 sm:grid-cols-3">
          <div>
            <p className="text-xs font-medium text-slate-500">Parc en cours d'édition</p>
            <p className="mt-1 font-mono-num text-2xl font-bold text-slate-900">
              {cameraCount} <span className="text-sm font-normal text-slate-500">caméras</span>
            </p>
            {cameraCount > 0 && (
              <p className="mt-1 text-xs text-slate-500">
                {workingCount} fonctionnelles · {faultyCount} en anomalie
              </p>
            )}
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Rapports archivés</p>
            <p className="mt-1 font-mono-num text-2xl font-bold text-slate-900">{reports.length}</p>
            <p className="mt-1 text-xs text-slate-500">Sauvegarde locale automatique</p>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Devis &amp; factures archivés</p>
            <p className="mt-1 font-mono-num text-2xl font-bold text-slate-900">{invoices.length}</p>
            <p className="mt-1 text-xs text-slate-500">Exports PDF et Excel prêts</p>
          </div>
        </div>
      </section>

      {/* Deux modules principaux */}
      <section className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
        <article className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-7 transition-colors hover:border-[var(--primary)]">
          <div>
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--primary)]">
                <Wrench className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-slate-900">Entretien caméras</h2>
                <p className="text-xs text-slate-500">Inspection, diagnostic &amp; rapport PDF</p>
              </div>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-slate-600">
              Suivez l'état de chaque caméra par emplacement, associez les pannes aux actions recommandées, réorganisez votre liste et générez un rapport client propre.
            </p>

            <ul className="mt-5 space-y-2.5 border-t border-slate-100 pt-5 text-sm text-slate-700">
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>Gestion des caméras et listes personnalisables</span>
              </li>
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>Statistiques en temps réel et filtrage rapide</span>
              </li>
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>Impression optimisée et export PDF</span>
              </li>
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>Conversion directe en facture ou pro forma</span>
              </li>
            </ul>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('entretien')}
            className="mt-7 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-5 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90"
          >
            <span>Ouvrir le module Entretien</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </article>

        <article className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-7 transition-colors hover:border-[var(--primary)]">
          <div>
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--primary)]">
                <FileText className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-slate-900">Pro forma / Facture</h2>
                <p className="text-xs text-slate-500">Devis, facturation &amp; comptabilité</p>
              </div>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-slate-600">
              Créez des pro formas ou factures numérotées automatiquement, mémorisez vos clients et tarifs fréquents et exportez vos documents avec votre logo.
            </p>

            <ul className="mt-5 space-y-2.5 border-t border-slate-100 pt-5 text-sm text-slate-700">
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>Bascule Pro Forma / Facture avec préfixe PF / F</span>
              </li>
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>Calcul automatique HT, TVA et Total TTC</span>
              </li>
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>Autocomplétion clients et prestations</span>
              </li>
              <li className="flex items-center gap-2.5">
                <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>Export PDF haute netteté et Excel (.xlsx)</span>
              </li>
            </ul>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('facture')}
            className="mt-7 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-5 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90"
          >
            <span>Ouvrir la Facturation</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </article>
      </section>
    </div>
  );
}
