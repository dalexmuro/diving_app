import {
  Check,
  Download,
  FileUp,
  Fingerprint,
  Hourglass,
  Info,
  Link2,
  LogOut,
  RefreshCw,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { usePreferences } from '../i18n/I18nContext';
import { apiClient } from '../services/api';
import { type AppUser, type Language, type UnitSystem, type UserRole } from '../types/domain';

interface SettingsPageProps {
  isOffline: boolean;
  userEmail?: string;
  userRole?: UserRole;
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
  instructions: {
    es: string[];
    fr: string[];
  };
}

const SUPPORTED_BRANDS: SupportedBrand[] = [
  {
    id: 'Suunto',
    label: 'Suunto (Nautic, Ocean, D5, EON, DM5)',
    extensions: ['.fit', '.sml'],
    accept: '.fit,.sml',
    instructions: {
      es: [
        'Abre Suunto App en tu móvil y sincroniza tu ordenador por Bluetooth.',
        'Entra en la inmersión deseada, toca el menú ⋮ (arriba a la derecha) y elige «Exportar archivo FIT» (.fit).',
        'Si usas un modelo antiguo con Suunto DM5 en PC/Mac, selecciona las inmersiones y pulsa Archivo → Exportar → SML (.sml).',
        'Pulsa «Importar archivos» aquí y selecciona uno o varios archivos .fit o .sml.',
      ],
      fr: [
        'Ouvrez Suunto App sur votre téléphone et synchronisez votre ordinateur en Bluetooth.',
        'Ouvrez la plongée souhaitée, appuyez sur le menu ⋮ (en haut à droite) et choisissez « Exporter le fichier FIT » (.fit).',
        'Si vous utilisez un ancien modèle avec Suunto DM5 sur PC/Mac, sélectionnez les plongées puis Fichier → Exporter → SML (.sml).',
        'Cliquez sur « Importer des fichiers » ici et sélectionnez un ou plusieurs fichiers .fit ou .sml.',
      ],
    },
  },
  {
    id: 'Garmin',
    label: 'Garmin (Descent Mk1 / Mk2 / Mk3 / G1)',
    extensions: ['.fit'],
    accept: '.fit',
    instructions: {
      es: [
        'Sincroniza tu ordenador Descent con Garmin Dive o Garmin Connect.',
        'Abre Garmin Connect Web (connect.garmin.com) desde un navegador y entra en la inmersión.',
        'Haz clic en el icono de engranaje (arriba a la derecha) y elige «Exportar original» (.fit).',
        'Si se descarga un archivo .zip, descomprímelo primero e importa el archivo .fit resultante.',
      ],
      fr: [
        'Synchronisez votre ordinateur Descent avec Garmin Dive ou Garmin Connect.',
        'Ouvrez Garmin Connect Web (connect.garmin.com) dans un navigateur et ouvrez la plongée.',
        'Cliquez sur l’icône d’engrenage (en haut à droite) et choisissez « Exporter l’original » (.fit).',
        'Si un fichier .zip est téléchargé, décompressez-le d’abord puis importez le fichier .fit.',
      ],
    },
  },
  {
    id: 'Shearwater',
    label: 'Shearwater (Perdix, Peregrine, Teric, Tern)',
    extensions: ['.uddf', '.xml'],
    accept: '.uddf,.xml',
    instructions: {
      es: [
        'Sincroniza tu ordenador con Shearwater Cloud (móvil o escritorio).',
        'Selecciona una o varias inmersiones en tu lista.',
        'Pulsa «Exportar» (o «Compartir») y selecciona el formato UDDF (.uddf o .xml).',
        'Importa aquí el archivo exportado (puede contener una o varias inmersiones).',
      ],
      fr: [
        'Synchronisez votre ordinateur avec Shearwater Cloud (mobile ou ordinateur).',
        'Sélectionnez une ou plusieurs plongées dans votre liste.',
        'Cliquez sur « Exporter » (ou « Partager ») et choisissez le format UDDF (.uddf ou .xml).',
        'Importez ici le fichier exporté (il peut contenir une ou plusieurs plongées).',
      ],
    },
  },
  {
    id: 'Mares',
    label: 'Mares',
    extensions: ['.uddf', '.xml'],
    accept: '.uddf,.xml',
    instructions: {
      es: [
        'Descarga tus inmersiones en la app Mares o en Dive Organizer (PC) y utiliza la opción Exportar → UDDF (.uddf / .xml).',
        'Si tu modelo o app no permite exportar en UDDF directamente, descarga el ordenador con Subsurface (gratuito para móvil/PC).',
        'En Subsurface, selecciona las inmersiones, pulsa Archivo → Exportar → UDDF e importa el archivo aquí.',
      ],
      fr: [
        'Téléchargez vos plongées dans l’application Mares ou Dive Organizer (PC), puis utilisez Exporter → UDDF (.uddf / .xml).',
        'Si votre modèle ou l’app ne propose pas l’export UDDF, téléchargez l’ordinateur avec Subsurface (gratuit sur mobile/PC).',
        'Dans Subsurface, sélectionnez les plongées, cliquez sur Fichier → Exporter → UDDF, puis importez le fichier ici.',
      ],
    },
  },
  {
    id: 'Scubapro',
    label: 'Scubapro',
    extensions: ['.uddf', '.xml'],
    accept: '.uddf,.xml',
    instructions: {
      es: [
        'Sincroniza tu ordenador con LogTRAK 2.0 (móvil o PC/Mac).',
        'Abre una inmersión (o selecciona varias) y elige Exportar → UDDF (.uddf / .xml).',
        'Como alternativa, también puedes descargar tu ordenador desde Subsurface y exportar en formato UDDF.',
      ],
      fr: [
        'Synchronisez votre ordinateur avec LogTRAK 2.0 (mobile ou PC/Mac).',
        'Ouvrez une plongée (ou sélectionnez-en plusieurs) et choisissez Exporter → UDDF (.uddf / .xml).',
        'En alternative, vous pouvez aussi télécharger votre ordinateur via Subsurface et exporter au format UDDF.',
      ],
    },
  },
  {
    id: 'Cressi',
    label: 'Cressi',
    extensions: ['.uddf', '.xml'],
    accept: '.uddf,.xml',
    instructions: {
      es: [
        'Sincroniza tu ordenador con la app Cressi o Cressi PC/Mac Interface.',
        'Si tu versión dispone de exportación, guarda el archivo en formato UDDF (.uddf / .xml).',
        'Si no ofrece UDDF, descarga tu ordenador con Subsurface (gratuito) y pulsa Archivo → Exportar → UDDF.',
      ],
      fr: [
        'Synchronisez votre ordinateur avec l’application Cressi ou Cressi PC/Mac Interface.',
        'Si votre version dispose de l’exportation, enregistrez le fichier au format UDDF (.uddf / .xml).',
        'Si l’option UDDF n’est pas disponible, téléchargez votre ordinateur avec Subsurface (gratuit) puis Fichier → Exporter → UDDF.',
      ],
    },
  },
  {
    id: 'Aqualung / Apeks',
    label: 'Aqualung / Apeks',
    extensions: ['.uddf', '.xml'],
    accept: '.uddf,.xml',
    instructions: {
      es: [
        'Sincroniza tu ordenador con la app DiverLog+.',
        'Entra en la inmersión (o selecciona varias), pulsa Compartir / Exportar y elige el formato UDDF (.uddf / .xml).',
        'También puedes descargar tus inmersiones directamente con Subsurface y exportarlas en UDDF.',
      ],
      fr: [
        'Synchronisez votre ordinateur avec l’application DiverLog+.',
        'Ouvrez la plongée (ou sélectionnez-en plusieurs), appuyez sur Partager / Exporter et choisissez le format UDDF (.uddf / .xml).',
        'Vous pouvez aussi télécharger directement vos plongées avec Subsurface et les exporter au format UDDF.',
      ],
    },
  },
  {
    id: 'Oceanic / Apple Watch',
    label: 'Oceanic / Apple Watch (Oceanic+)',
    extensions: ['.uddf', '.xml'],
    accept: '.uddf,.xml',
    instructions: {
      es: [
        'Abre la app Oceanic+ en tu iPhone tras finalizar la inmersión con Apple Watch Ultra o un ordenador Oceanic.',
        'Entra en la inmersión en tu bitácora y pulsa el botón Compartir (arriba a la derecha).',
        'Elige «Exportar UDDF» (.uddf), guarda el archivo en tu dispositivo e impórtalo aquí.',
      ],
      fr: [
        'Ouvrez l’app Oceanic+ sur votre iPhone après votre plongée avec Apple Watch Ultra ou un ordinateur Oceanic.',
        'Ouvrez la plongée dans votre carnet puis appuyez sur le bouton Partager (en haut à droite).',
        'Choisissez « Exporter UDDF » (.uddf), enregistrez le fichier sur votre appareil puis importez-le ici.',
      ],
    },
  },
  {
    id: 'Subsurface / Universal',
    label: 'Subsurface / Universal (UDDF)',
    extensions: ['.uddf', '.xml'],
    accept: '.uddf,.xml',
    instructions: {
      es: [
        'Abre Subsurface (compatible con más de 200 ordenadores de buceo) y descarga tus inmersiones.',
        'Selecciona una o varias inmersiones en la lista.',
        'Pulsa Archivo → Exportar, elige el formato UDDF (.uddf o .xml) y guarda el archivo.',
        'Importa ese archivo aquí: todas las inmersiones incluidas se importarán automáticamente.',
      ],
      fr: [
        'Ouvrez Subsurface (compatible avec plus de 200 ordinateurs de plongée) et téléchargez vos plongées.',
        'Sélectionnez une ou plusieurs plongées dans la liste.',
        'Cliquez sur Fichier → Exporter, choisissez le format UDDF (.uddf ou .xml) et enregistrez le fichier.',
        'Importez ce fichier ici : toutes les plongées contenues seront importées automatiquement.',
      ],
    },
  },
];

export function SettingsPage({
  isOffline,
  userEmail,
  userRole = 'user',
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

  // Admin user management state
  const [users, setUsers] = useState<AppUser[]>([]);
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserName, setNewUserName] = useState('');
  const [userBusy, setUserBusy] = useState(false);

  // Multi-brand file importer state
  const [selectedBrandId, setSelectedBrandId] = useState<string>(SUPPORTED_BRANDS[0].id);
  const [showImportHelp, setShowImportHelp] = useState(false);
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
    if (userRole === 'admin') {
      void apiClient
        .listUsers()
        .then(setUsers)
        .catch(() => undefined);
    }
  }, [isOffline, userRole]);

  async function handleAddUser(e: FormEvent) {
    e.preventDefault();
    const email = newUserEmail.trim().toLowerCase();
    if (!email || userBusy) return;
    setUserBusy(true);
    setStatusMessage(null);
    try {
      await apiClient.createUser({
        email,
        display_name: newUserName.trim() || undefined,
      });
      setNewUserEmail('');
      setNewUserName('');
      setUsers(await apiClient.listUsers());
    } catch (err) {
      setStatusMessage({
        text: err instanceof Error ? err.message : 'Error',
        isError: true,
      });
    } finally {
      setUserBusy(false);
    }
  }

  async function handleToggleUser(u: AppUser) {
    if (userBusy || u.id === 'owner') return;
    setUserBusy(true);
    setStatusMessage(null);
    try {
      await apiClient.updateUser(u.id, { active: u.active !== 1 });
      setUsers(await apiClient.listUsers());
    } catch (err) {
      setStatusMessage({
        text: err instanceof Error ? err.message : 'Error',
        isError: true,
      });
    } finally {
      setUserBusy(false);
    }
  }

  async function handleDeleteUser(u: AppUser) {
    if (userBusy || u.id === 'owner') return;
    if (!window.confirm(t('usersDeleteConfirm'))) return;
    setUserBusy(true);
    setStatusMessage(null);
    try {
      await apiClient.deleteUser(u.id);
      setUsers(await apiClient.listUsers());
    } catch (err) {
      setStatusMessage({
        text: err instanceof Error ? err.message : 'Error',
        isError: true,
      });
    } finally {
      setUserBusy(false);
    }
  }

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
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <h2 className="text-sm font-semibold text-slate-900">{t('importSectionTitle')}</h2>
              <p className="text-xs text-slate-500">{t('importSectionDesc')}</p>
            </div>
            <button
              type="button"
              onClick={() => setShowImportHelp((prev) => !prev)}
              aria-expanded={showImportHelp}
              aria-label={t('importHowToExport')}
              title={t('importHowToExport')}
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                showImportHelp
                  ? 'border-sky-300 bg-sky-100 text-sky-900'
                  : 'border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100'
              }`}
            >
              <Info className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('importHowToExport')}</span>
            </button>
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

          {showImportHelp && (
            <div className="rounded-xl border border-sky-200/80 bg-sky-50/60 p-3.5 sm:p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Info className="w-4 h-4 text-sky-600 shrink-0" />
                  <h3 className="text-xs font-semibold text-sky-950 truncate">
                    {t('importHelpTitle')} {selectedBrand.id}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowImportHelp(false)}
                  aria-label={t('importHelpClose')}
                  className="rounded-md p-1 text-sky-700 hover:bg-sky-100 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <ol className="space-y-2 text-xs text-slate-700 leading-relaxed">
                {selectedBrand.instructions[language].map((step, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-sky-600 text-[10px] font-bold text-white">
                      {idx + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}

      {/* Admin User Management (visible only to admin role) */}
      {!isOffline && userRole === 'admin' && (
        <div className="panel-surface p-4 sm:p-5 space-y-4">
          <div className="flex items-start gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-600 border border-sky-100">
              <Users className="w-4 h-4" />
            </div>
            <div className="space-y-0.5 min-w-0">
              <h2 className="text-sm font-semibold text-slate-900">{t('usersSectionTitle')}</h2>
              <p className="text-xs text-slate-500">{t('usersSectionDesc')}</p>
            </div>
          </div>

          <form onSubmit={(e) => void handleAddUser(e)} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="email"
              required
              value={newUserEmail}
              onChange={(e) => setNewUserEmail(e.target.value)}
              placeholder={t('usersEmailPlaceholder')}
              className="sm:col-span-5 px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white text-slate-900"
            />
            <input
              type="text"
              value={newUserName}
              onChange={(e) => setNewUserName(e.target.value)}
              placeholder={t('usersNamePlaceholder')}
              className="sm:col-span-4 px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white text-slate-900"
            />
            <button
              type="submit"
              disabled={userBusy || !newUserEmail.trim()}
              className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 active:bg-sky-800 disabled:opacity-50 text-white text-sm font-medium px-3.5 py-2 transition-colors cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>{t('usersAddBtn')}</span>
            </button>
          </form>

          <div className="space-y-2">
            {users.map((u) => {
              const isOwner = u.id === 'owner';
              const isActive = u.active === 1;
              return (
                <div
                  key={u.id}
                  className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-sky-100 bg-sky-50/40 px-3.5 py-2.5"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-medium text-slate-900 truncate">
                        {u.display_name || u.email}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                          u.role === 'admin'
                            ? 'bg-sky-100 text-sky-800 border border-sky-200'
                            : 'bg-slate-100 text-slate-700 border border-slate-200'
                        }`}
                      >
                        {u.role === 'admin' && <Shield className="w-2.5 h-2.5" />}
                        {u.role === 'admin' ? t('usersRoleAdmin') : t('usersRoleUser')}
                      </span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                          isActive
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border border-amber-200'
                        }`}
                      >
                        {isActive ? t('usersStatusActive') : t('usersStatusDisabled')}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                      <span className="truncate">{u.email}</span>
                      <span>
                        {u.dive_count ?? 0}{' '}
                        {(u.dive_count ?? 0) === 1 ? t('diveCountSingular') : t('diveCountPlural')}
                      </span>
                      <span>
                        {u.last_login_at
                          ? `${t('usersLastLogin')}: ${u.last_login_at.slice(0, 10)}`
                          : t('usersNeverLoggedIn')}
                      </span>
                    </div>
                  </div>

                  {!isOwner && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={userBusy}
                        onClick={() => void handleToggleUser(u)}
                        className="rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 cursor-pointer disabled:opacity-50"
                      >
                        {isActive ? t('usersDisableBtn') : t('usersEnableBtn')}
                      </button>
                      <button
                        type="button"
                        disabled={userBusy}
                        onClick={() => void handleDeleteUser(u)}
                        aria-label={t('delete')}
                        title={t('delete')}
                        className="rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 p-1.5 text-red-700 cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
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
