import {
  Check,
  Download,
  FileUp,
  Fingerprint,
  Hourglass,
  Link2,
  LogOut,
  RefreshCw,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { usePreferences } from '../i18n/I18nContext';
import { apiClient } from '../services/api';
import { type Language, type UnitSystem } from '../types/domain';

interface SettingsPageProps {
  isOffline: boolean;
  userEmail?: string;
  canInstallPwa?: boolean;
  onInstallPwa?: () => Promise<void>;
  onSignOut: () => void;
  onDataChanged: () => Promise<void>;
}

interface SupportedBrand {
  id: string;
  label: string;
  extensions: string[];
  accept: string;
}

const SUPPORTED_BRANDS: SupportedBrand[] = [
  { id: 'Suunto', label: 'Suunto (Nautic, Ocean, D5, EON, DM5)', extensions: ['.fit', '.sml'], accept: '.fit,.sml' },
  { id: 'Garmin', label: 'Garmin (Descent Mk1 / Mk2 / Mk3 / G1)', extensions: ['.fit'], accept: '.fit' },
  { id: 'Shearwater', label: 'Shearwater (Perdix, Peregrine, Teric, Tern)', extensions: ['.uddf', '.xml'], accept: '.uddf,.xml' },
  { id: 'Mares', label: 'Mares', extensions: ['.uddf', '.xml'], accept: '.uddf,.xml' },
  { id: 'Scubapro', label: 'Scubapro', extensions: ['.uddf', '.xml'], accept: '.uddf,.xml' },
  { id: 'Cressi', label: 'Cressi', extensions: ['.uddf', '.xml'], accept: '.uddf,.xml' },
  { id: 'Aqualung / Apeks', label: 'Aqualung / Apeks', extensions: ['.uddf', '.xml'], accept: '.uddf,.xml' },
  { id: 'Oceanic / Apple Watch', label: 'Oceanic / Apple Watch (Oceanic+)', extensions: ['.uddf', '.xml'], accept: '.uddf,.xml' },
  { id: 'Subsurface / Universal', label: 'Subsurface / Universal (UDDF)', extensions: ['.uddf', '.xml'], accept: '.uddf,.xml' },
];

export function SettingsPage({
  isOffline,
  userEmail,
  canInstallPwa = false,
  onInstallPwa,
  onSignOut,
  onDataChanged,
}: SettingsPageProps) {
  const { language, unitSystem, ascentLimitMMin, t, setPreferences } = usePreferences();
  const [limitInput, setLimitInput] = useState(String(ascentLimitMMin));
  const [suuntoConnected, setSuuntoConnected] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [passkeyDone, setPasskeyDone] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ text: string; isError: boolean } | null>(
    null,
  );

  // Multi-brand file importer state
  const [selectedBrandId, setSelectedBrandId] = useState<string>(SUPPORTED_BRANDS[0].id);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<{
    current: number;
    total: number;
    fileName: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const selectedBrand =
    SUPPORTED_BRANDS.find((b) => b.id === selectedBrandId) ?? SUPPORTED_BRANDS[0];

  useEffect(() => {
    setLimitInput(String(ascentLimitMMin));
  }, [ascentLimitMMin]);

  useEffect(() => {
    if (isOffline) return;
    void apiClient.getSuuntoStatus().then((st) => setSuuntoConnected(st.connected));
    void apiClient.checkSession().then((s) => {
      if (s.hasPasskey) setPasskeyDone(true);
    });
  }, [isOffline]);

  async function handleSyncSuunto() {
    if (!suuntoConnected || syncing) return;
    setSyncing(true);
    setStatusMessage(null);
    try {
      const res = await apiClient.syncSuunto();
      await onDataChanged();
      setStatusMessage({
        text: `Suunto: +${res.imported} (${res.skipped} skipped)`,
        isError: false,
      });
    } catch (err) {
      setStatusMessage({
        text: err instanceof Error ? err.message : 'Sync failed',
        isError: true,
      });
    } finally {
      setSyncing(false);
    }
  }

  async function handleRegisterFingerprint() {
    setStatusMessage(null);
    try {
      await apiClient.registerPasskey();
      setPasskeyDone(true);
    } catch (err) {
      setStatusMessage({
        text: err instanceof Error ? err.message : 'Passkey error',
        isError: true,
      });
    }
  }

  function handleFilesChosen(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const all = Array.from(fileList);
    const valid: File[] = [];
    const rejected: string[] = [];

    for (const f of all) {
      const lower = f.name.toLowerCase();
      if (selectedBrand.extensions.some((ext) => lower.endsWith(ext))) {
        valid.push(f);
      } else {
        rejected.push(f.name);
      }
    }

    if (rejected.length > 0) {
      setStatusMessage({
        text: `${t('importInvalidExt')} ${rejected.join(', ')}`,
        isError: true,
      });
    } else {
      setStatusMessage(null);
    }

    if (valid.length > 0) {
      setPendingFiles(valid);
    }
  }

  async function handleConfirmBatchImport() {
    if (pendingFiles.length === 0 || isOffline) return;
    const filesToImport = [...pendingFiles];
    setPendingFiles([]);
    setImporting(true);
    setStatusMessage(null);

    let totalImported = 0;
    let totalSkipped = 0;
    let totalErrors = 0;

    for (let i = 0; i < filesToImport.length; i++) {
      const f = filesToImport[i];
      setImportProgress({ current: i + 1, total: filesToImport.length, fileName: f.name });
      try {
        const res = await apiClient.importDiveFile(f, selectedBrand.id);
        totalImported += res.imported;
        totalSkipped += res.skipped;
      } catch {
        totalErrors += 1;
      }
    }

    setImporting(false);
    setImportProgress(null);

    if (totalImported > 0) {
      await onDataChanged();
    }

    const parts = [
      `+${totalImported} ${t('importSummaryImported')}`,
      `${totalSkipped} ${t('importSummarySkipped')}`,
    ];
    if (totalErrors > 0) {
      parts.push(`${totalErrors} ${t('importSummaryErrors')}`);
    }
    setStatusMessage({
      text: `${selectedBrand.id}: ${parts.join(' · ')}`,
      isError: totalErrors > 0 && totalImported === 0,
    });
  }

  const confirmText =
    language === 'fr'
      ? `Vous allez importer ${pendingFiles.length} ${pendingFiles.length === 1 ? 'fichier' : 'fichiers'} (${selectedBrand.id}).`
      : `Vas a importar ${pendingFiles.length} ${pendingFiles.length === 1 ? 'archivo' : 'archivos'} (${selectedBrand.id}).`;

  const progressPct =
    importProgress && importProgress.total > 0
      ? Math.round((importProgress.current / importProgress.total) * 100)
      : 0;

  return (
    <section className="space-y-6">
      <h1 className="text-[clamp(1.35rem,2.5vw,1.6rem)] font-semibold tracking-tight text-slate-900">
        {t('navSettings')}
      </h1>

      {statusMessage && (
        <div
          role={statusMessage.isError ? 'alert' : 'status'}
          aria-live="polite"
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            statusMessage.isError
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      {/* Language, Units & Ascent Limit */}
      <div className="panel-surface p-4 sm:p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">{t('preferencesSectionTitle')}</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="space-y-1.5 text-xs font-medium text-slate-700">
            <span>{t('settingsLanguage')}</span>
            <select
              value={language}
              onChange={(e) => void setPreferences({ language: e.target.value as Language })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white text-slate-900"
            >
              <option value="es">Español</option>
              <option value="fr">Français</option>
            </select>
          </label>

          <label className="space-y-1.5 text-xs font-medium text-slate-700">
            <span>{t('settingsUnits')}</span>
            <select
              value={unitSystem}
              onChange={(e) => void setPreferences({ unitSystem: e.target.value as UnitSystem })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white text-slate-900"
            >
              <option value="metric">{t('unitsMetric')}</option>
              <option value="imperial">{t('unitsImperial')}</option>
            </select>
          </label>

          <label className="space-y-1.5 text-xs font-medium text-slate-700">
            <span>{t('settingsAscentLimit')}</span>
            <div className="flex gap-2">
              <input
                type="number"
                inputMode="numeric"
                min="5"
                max="30"
                step="1"
                value={limitInput}
                onChange={(e) => setLimitInput(e.target.value)}
                className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-300 text-sm tabular-telemetry text-slate-900"
              />
              <button
                type="button"
                onClick={() => {
                  const clamped = Math.min(30, Math.max(5, Number(limitInput) || 15));
                  setLimitInput(String(clamped));
                  void setPreferences({ ascentLimitMMin: clamped });
                }}
                className="rounded-lg bg-sky-600 hover:bg-sky-700 active:bg-sky-800 text-white text-xs font-medium px-3.5 py-2 cursor-pointer"
              >
                {t('saveChanges')}
              </button>
            </div>
          </label>
        </div>
      </div>

      {/* Suunto Cloud Sync & Android Biometric Passkey */}
      {!isOffline && (
        <div className="panel-surface p-4 sm:p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">{t('syncSectionTitle')}</h2>
          <div className="flex flex-wrap items-center gap-3">
            <a
              href="/api/suunto/connect"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 active:bg-slate-100 text-slate-800 text-sm font-medium px-4 py-2.5 transition-colors"
            >
              <Link2 className="w-4 h-4 text-sky-600" />
              {suuntoConnected ? t('suuntoConnected') : t('connectSuunto')}
            </a>

            <button
              type="button"
              disabled={!suuntoConnected || syncing}
              aria-disabled={!suuntoConnected || syncing}
              onClick={() => void handleSyncSuunto()}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-600 hover:bg-sky-700 active:bg-sky-800 disabled:bg-slate-200 disabled:text-slate-400 disabled:hover:bg-slate-200 disabled:cursor-not-allowed text-white text-sm font-medium px-4 py-2.5 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? t('syncing') : t('syncNow')}
            </button>
          </div>

          <div className="pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => void handleRegisterFingerprint()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 active:bg-slate-100 text-slate-800 text-sm font-medium px-4 py-2.5 transition-colors cursor-pointer"
            >
              {passkeyDone ? (
                <Check className="w-4 h-4 text-emerald-600" />
              ) : (
                <Fingerprint className="w-4 h-4 text-sky-600" />
              )}
              <span>
                {passkeyDone ? t('fingerprintRegistered') : t('registerFingerprint')}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Optional PWA Install Prompt (shown only when browser supports installation) */}
      {canInstallPwa && onInstallPwa && (
        <div className="panel-surface p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900">{t('installPwaTitle')}</h2>
          <button
            type="button"
            onClick={() => void onInstallPwa()}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0b192c] hover:bg-slate-800 text-white text-sm font-medium px-4 py-2.5 cursor-pointer"
          >
            <Download className="w-4 h-4 text-sky-400" />
            <span>{t('installPwaBtn')}</span>
          </button>
        </div>
      )}

      {/* Multi-Brand Batch Dive File Importer (placed right before Account & Session) */}
      {!isOffline && (
        <div className="panel-surface p-4 sm:p-5 space-y-4">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-slate-900">{t('importSectionTitle')}</h2>
            <p className="text-xs text-slate-500">{t('importSectionDesc')}</p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <label className="flex-1 min-w-0 space-y-1.5 text-xs font-medium text-slate-700">
              <span>{t('importBrandLabel')}</span>
              <select
                value={selectedBrandId}
                disabled={importing}
                onChange={(e) => setSelectedBrandId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm bg-white text-slate-900"
              >
                {SUPPORTED_BRANDS.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={selectedBrand.accept}
                className="sr-only"
                onChange={(e) => {
                  handleFilesChosen(e.target.files);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={importing}
                onClick={() => fileInputRef.current?.click()}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-sky-600 hover:bg-sky-700 active:bg-sky-800 disabled:opacity-50 text-white text-sm font-medium px-4 py-2.5 transition-colors cursor-pointer"
              >
                <FileUp className="w-4 h-4" />
                <span>{t('importSelectFilesBtn')}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>{t('importFormatsLabel')}:</span>
            {selectedBrand.extensions.map((ext) => (
              <span
                key={ext}
                className="rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-sky-800"
              >
                {ext}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Account & Sign Out (accessible on Android mobile as well as desktop) */}
      <div className="panel-surface p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <h2 className="text-sm font-semibold text-slate-900">{t('accountSectionTitle')}</h2>
          {userEmail && <p className="text-xs text-slate-500 truncate">{userEmail}</p>}
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 active:bg-red-200/70 text-red-700 text-sm font-medium px-4 py-2.5 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>{t('signOut')}</span>
        </button>
      </div>

      {/* Confirmation Modal */}
      {pendingFiles.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-confirm-title"
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
        >
          <div className="bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 max-w-md w-full p-5 pb-[max(1.25rem,var(--safe-bottom))] sm:pb-5 space-y-4 shadow-xl">
            <h2 id="import-confirm-title" className="text-base font-semibold text-slate-900">
              {t('importConfirmTitle')}
            </h2>
            <p className="text-sm text-slate-700">{confirmText}</p>
            <ul className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 divide-y divide-slate-200 text-xs text-slate-700">
              {pendingFiles.map((f, idx) => (
                <li key={`${f.name}-${idx}`} className="px-3 py-1.5 truncate font-mono">
                  {f.name}
                </li>
              ))}
            </ul>
            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingFiles([])}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmBatchImport()}
                className="rounded-lg bg-sky-600 hover:bg-sky-700 active:bg-sky-800 px-4 py-2 text-xs font-medium text-white cursor-pointer"
              >
                {t('importConfirmBtn')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Progress Modal with Hourglass & Progress Bar */}
      {importing && importProgress && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-progress-title"
          className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full p-6 space-y-4 text-center shadow-2xl">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-sky-50 border border-sky-200 flex items-center justify-center">
              <Hourglass className="w-6 h-6 text-sky-600 animate-pulse" />
            </div>
            <div className="space-y-1">
              <h2 id="import-progress-title" className="text-base font-semibold text-slate-900">
                {t('importProgressTitle')}
              </h2>
              <p className="text-xs text-slate-500">{t('importProgressWait')}</p>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-700 tabular-telemetry">
                <span>
                  {importProgress.current} / {importProgress.total}
                </span>
                <span>{progressPct}%</span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-sky-600 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <p className="text-[11px] font-mono text-slate-500 truncate pt-0.5">
                {importProgress.fileName}
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
