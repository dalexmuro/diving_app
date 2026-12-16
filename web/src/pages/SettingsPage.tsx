import {
  Download,
  FileUp,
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
    extensions: ['.fit', '.sml', '.zip'],
    accept: '.fit,.sml,.zip',
    instructions: {
      es: [
        'Abre Suunto App en tu móvil y sincroniza tu ordenador por Bluetooth.',
        'Entra en la inmersión deseada, toca el menú ⋮ (arriba a la derecha) y elige «Exportar archivo FIT» (.fit).',
        'Si usas un modelo antiguo con Suunto DM5 en PC/Mac, selecciona las inmersiones y pulsa Archivo → Exportar → SML (.sml).',
        'Pulsa «Importar archivos» aquí y selecciona uno o varios archivos .fit, .sml o un .zip con varios archivos.',
      ],
      fr: [
        'Ouvrez Suunto App sur votre téléphone et synchronisez votre ordinateur en Bluetooth.',
        'Ouvrez la plongée souhaitée, appuyez sur le menu ⋮ (en haut à droite) et choisissez « Exporter le fichier FIT » (.fit).',
        'Si vous utilisez un ancien modèle avec Suunto DM5 sur PC/Mac, sélectionnez les plongées puis Fichier → Exporter → SML (.sml).',
        'Cliquez sur « Importer des fichiers » ici et sélectionnez un ou plusieurs fichiers .fit, .sml ou une archive .zip.',
      ],
    },
  },
  {
    id: 'Garmin',
    label: 'Garmin (Descent Mk1 / Mk2 / Mk3 / G1)',
    extensions: ['.fit', '.zip'],
    accept: '.fit,.zip',
    instructions: {
      es: [
        'Desde el móvil (más rápido): abre la app Garmin Dive → Tú → Registros de inmersión → abre la inmersión → menú ⋮ → «Exportar inmersión como archivo FIT» (.fit).',
        'Desde PC/Mac: abre Garmin Connect Web (connect.garmin.com), entra en la inmersión, haz clic en el icono de engranaje y elige «Exportar archivo» (descarga .fit o .zip).',
        'Puedes importar directamente el archivo .fit o el .zip sin necesidad de descomprimirlo.',
      ],
      fr: [
        'Depuis le mobile (plus rapide) : ouvrez Garmin Dive → Vous → Journaux de plongée → ouvrez la plongée → menu ⋮ → « Exporter la plongée au format FIT » (.fit).',
        'Depuis PC/Mac : ouvrez Garmin Connect Web (connect.garmin.com), ouvrez la plongée, cliquez sur la roue crantée puis « Exporter le fichier » (.fit ou .zip).',
        'Vous pouvez importer directement le fichier .fit ou l’archive .zip sans la décompresser.',
      ],
    },
  },
  {
    id: 'Shearwater',
    label: 'Shearwater (Perdix, Peregrine, Teric, Tern)',
    extensions: ['.uddf', '.xml', '.dl7', '.zip'],
    accept: '.uddf,.xml,.dl7,.zip',
    instructions: {
      es: [
        'Nota: la app móvil (Shearwater Cloud Mobile / Dive Shearwater) no permite exportar archivos UDDF individuales.',
        'En PC/Mac, abre Shearwater Cloud Desktop, sincroniza tus inmersiones y selecciona una o varias en la lista.',
        'Pulsa Archivo → Exportar y elige UDDF (.uddf), Shearwater XML (.xml) o DAN DL7 (.dl7).',
        'Si solo usas Dive Shearwater móvil, descarga tus inmersiones con Subsurface (gratuito) e importa el archivo .uddf o .ssrf aquí.',
      ],
      fr: [
        'Note : l’application mobile (Shearwater Cloud Mobile / Dive Shearwater) ne permet pas d’exporter de fichiers UDDF individuels.',
        'Sur PC/Mac, ouvrez Shearwater Cloud Desktop, synchronisez vos plongées et sélectionnez-en une ou plusieurs.',
        'Cliquez sur Fichier → Exporter et choisissez UDDF (.uddf), Shearwater XML (.xml) ou DAN DL7 (.dl7).',
        'Si vous utilisez uniquement Dive Shearwater sur mobile, téléchargez vos plongées via Subsurface (gratuit) puis importez le fichier .uddf ou .ssrf ici.',
      ],
    },
  },
  {
    id: 'Mares',
    label: 'Mares',
    extensions: ['.uddf', '.ssrf', '.xml', '.zip'],
    accept: '.uddf,.ssrf,.xml,.zip',
    instructions: {
      es: [
        'Importante: la app móvil oficial Mares / MySSI no ofrece exportación de archivos de perfil de inmersión.',
        'Opción 1 (PC Windows): conecta tu ordenador a Mares Dive Organizer (v2.17+), descarga las inmersiones y usa Exportar → UDDF (.uddf).',
        'Opción 2 (PC/Mac/Linux, recomendada): descarga tu ordenador directamente con Subsurface (gratuito) e importa el archivo .ssrf o exporta en UDDF (.uddf).',
        'Opción 3 (iPhone Bluetooth): usa la app Dive Exporter (iOS) para descargar tu Mares por Bluetooth y exportar directamente a .uddf.',
      ],
      fr: [
        'Important : l’application mobile officielle Mares / MySSI ne propose pas d’export de fichiers de profil de plongée.',
        'Option 1 (PC Windows) : connectez votre ordinateur à Mares Dive Organizer (v2.17+), téléchargez vos plongées puis Exporter → UDDF (.uddf).',
        'Option 2 (PC/Mac/Linux, recommandée) : téléchargez directement votre ordinateur avec Subsurface (gratuit) et importez le fichier .ssrf ou exportez en UDDF (.uddf).',
        'Option 3 (iPhone Bluetooth) : utilisez l’app Dive Exporter (iOS) pour récupérer vos plongées Mares en Bluetooth et exporter directement en .uddf.',
      ],
    },
  },
  {
    id: 'Scubapro',
    label: 'Scubapro',
    extensions: ['.uddf', '.ssrf', '.xml', '.zip'],
    accept: '.uddf,.ssrf,.xml,.zip',
    instructions: {
      es: [
        'Importante: la app oficial LogTRAK / LogTRAK 2.0 no exporta en formatos abiertos (solo usa su formato cerrado .asd).',
        'Descarga tus inmersiones directamente desde tu ordenador Scubapro (USB o Bluetooth) con Subsurface (gratuito para PC/Mac/Linux y móvil).',
        'Guarda o exporta tu bitácora desde Subsurface en formato .ssrf o UDDF (.uddf) e impórtala aquí.',
      ],
      fr: [
        'Important : l’application officielle LogTRAK / LogTRAK 2.0 n’exporte pas en formats ouverts (elle utilise uniquement le format fermé .asd).',
        'Téléchargez vos plongées directement depuis votre ordinateur Scubapro (USB ou Bluetooth) avec Subsurface (gratuit sur PC/Mac/Linux et mobile).',
        'Enregistrez ou exportez votre carnet depuis Subsurface au format .ssrf ou UDDF (.uddf) puis importez-le ici.',
      ],
    },
  },
  {
    id: 'Cressi',
    label: 'Cressi',
    extensions: ['.uddf', '.ssrf', '.xml', '.zip'],
    accept: '.uddf,.ssrf,.xml,.zip',
    instructions: {
      es: [
        'Importante: la app oficial Cressi y Cressi PC/Mac Interface no ofrecen exportación en formato abierto (UDDF/FIT).',
        'Conecta tu ordenador Cressi por cable USB o Bluetooth a Subsurface (gratuito, compatible con casi todos los modelos Cressi).',
        'En Subsurface, guarda tu archivo .ssrf o pulsa Archivo → Exportar → UDDF (.uddf) e impórtalo aquí.',
      ],
      fr: [
        'Important : l’application officielle Cressi et Cressi PC/Mac Interface ne proposent pas d’export au format ouvert (UDDF/FIT).',
        'Connectez votre ordinateur Cressi par câble USB ou Bluetooth à Subsurface (gratuit, compatible avec la quasi-totalité des modèles Cressi).',
        'Dans Subsurface, enregistrez votre fichier .ssrf ou faites Fichier → Exporter → UDDF (.uddf), puis importez-le ici.',
      ],
    },
  },
  {
    id: 'Aqualung / Apeks',
    label: 'Aqualung / Apeks',
    extensions: ['.uddf', '.ssrf', '.dl7', '.zxu', '.xml', '.zip'],
    accept: '.uddf,.ssrf,.dl7,.zxu,.xml,.zip',
    instructions: {
      es: [
        'Nota: la app oficial DiverLog+ no exporta directamente a UDDF (solo sincroniza con DiveCloud o exporta en formato DAN DL7 .dl7 / .zxu en versiones compatibles).',
        'Opción 1: si tu versión de DiverLog dispone de exportación DAN DL7 (.dl7 o .zxu), puedes importar ese archivo directamente aquí.',
        'Opción 2 (recomendada): conecta tu ordenador Aqualung o Apeks (i330R, i200C, i770R, DSX, etc.) a Subsurface (gratuito) e importa el archivo .ssrf o .uddf.',
      ],
      fr: [
        'Note : l’application officielle DiverLog+ n’exporte pas directement en UDDF (elle synchronise via DiveCloud ou exporte en DAN DL7 .dl7 / .zxu sur les versions compatibles).',
        'Option 1 : si votre version de DiverLog propose l’export DAN DL7 (.dl7 ou .zxu), vous pouvez importer ce fichier directement ici.',
        'Option 2 (recommandée) : connectez votre ordinateur Aqualung ou Apeks (i330R, i200C, i770R, DSX, etc.) à Subsurface (gratuit) puis importez le fichier .ssrf ou .uddf.',
      ],
    },
  },
  {
    id: 'Oceanic / Apple Watch',
    label: 'Oceanic / Apple Watch (Oceanic+)',
    extensions: ['.uddf', '.xml', '.zip'],
    accept: '.uddf,.xml,.zip',
    instructions: {
      es: [
        'Nota: Oceanic+ (Apple Watch Ultra) no ofrece un botón nativo fiable para exportar perfiles UDDF.',
        'Opción 1 (gratuita, Apple Watch Ultra): instala la app AWU2UDDF (App Store), que lee la profundidad y temperatura de Apple Salud y genera un archivo .uddf.',
        'Opción 2 (cuenta Oceanic+): usa la app Dive Converter (iOS/Mac, pago único reducido) para descargar tu bitácora Oceanic+ y exportarla en .uddf.',
        'Importa el archivo .uddf resultante aquí.',
      ],
      fr: [
        'Note : Oceanic+ (Apple Watch Ultra) ne propose pas d’export UDDF natif fiable.',
        'Option 1 (gratuite, Apple Watch Ultra) : installez l’app AWU2UDDF (App Store), qui lit la profondeur et la température dans Apple Santé et génère un fichier .uddf.',
        'Option 2 (compte Oceanic+) : utilisez l’app Dive Converter (iOS/Mac, achat unique modique) pour récupérer votre carnet Oceanic+ et l’exporter en .uddf.',
        'Importez ensuite le fichier .uddf ici.',
      ],
    },
  },
  {
    id: 'Subsurface / Universal',
    label: 'Subsurface / Universal (UDDF, SSRF, DL7)',
    extensions: ['.uddf', '.ssrf', '.xml', '.dl7', '.zxu', '.zip'],
    accept: '.uddf,.ssrf,.xml,.dl7,.zxu,.zip',
    instructions: {
      es: [
        'Abre Subsurface (compatible con más de 200 ordenadores) y descarga tus inmersiones por USB o Bluetooth.',
        'Desde Subsurface Desktop (PC/Mac/Linux): importa directamente tu archivo .ssrf guardado, o selecciona las inmersiones y pulsa Archivo → Exportar → UDDF (.uddf).',
        'Si descargas en Subsurface-Mobile (Android/iOS), sincroniza gratis con Subsurface Cloud y exporta el .ssrf o .uddf desde Desktop.',
        'También aceptamos archivos DAN DL7 (.dl7 / .zxu) y paquetes .zip con múltiples inmersiones.',
      ],
      fr: [
        'Ouvrez Subsurface (compatible avec plus de 200 ordinateurs) et téléchargez vos plongées par USB ou Bluetooth.',
        'Depuis Subsurface Desktop (PC/Mac/Linux) : importez directement votre fichier .ssrf, ou sélectionnez vos plongées puis Fichier → Exporter → UDDF (.uddf).',
        'Si vous téléchargez sur Subsurface-Mobile (Android/iOS), synchronisez gratuitement avec Subsurface Cloud puis exportez le .ssrf ou .uddf depuis Desktop.',
        'Nous acceptons aussi les fichiers DAN DL7 (.dl7 / .zxu) et les archives .zip contenant plusieurs plongées.',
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

      {/* Suunto Cloud Sync */}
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
