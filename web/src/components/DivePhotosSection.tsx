import {
  AlertCircle,
  Camera,
  Check,
  Fish,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { usePreferences } from '../i18n/I18nContext';
import { apiClient } from '../services/api';
import {
  type DivePhoto,
  type DiveSighting,
  type SpeciesCategory,
} from '../types/domain';
import { compressDivePhoto } from '../utils/imageCompress';

interface DivePhotosSectionProps {
  diveId: string;
  isOffline: boolean;
}

const SPECIES_CATEGORIES: SpeciesCategory[] = [
  'fish',
  'mollusk',
  'crustacean',
  'cnidarian',
  'echinoderm',
  'reptile',
  'mammal',
  'flora',
  'other',
];

export function DivePhotosSection({ diveId, isOffline }: DivePhotosSectionProps) {
  const { language, t } = usePreferences();

  const [photos, setPhotos] = useState<DivePhoto[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<{ current: number; total: number } | null>(
    null,
  );
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);
  const [lightboxPhotoId, setLightboxPhotoId] = useState<string | null>(null);

  // Inline edit state for a sighting
  const [editingSightingId, setEditingSightingId] = useState<string | null>(null);
  const [editSciName, setEditSciName] = useState('');
  const [editCommonName, setEditCommonName] = useState('');
  const [editCategory, setEditCategory] = useState<SpeciesCategory>('fish');

  // Inline manual add sighting for a specific photo
  const [addingPhotoId, setAddingPhotoId] = useState<string | null>(null);
  const [newSciName, setNewSciName] = useState('');
  const [newCommonName, setNewCommonName] = useState('');
  const [newCategory, setNewCategory] = useState<SpeciesCategory>('fish');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadPhotos = useCallback(async () => {
    if (isOffline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await apiClient.fetchDivePhotos(diveId);
      setPhotos(list);
    } catch {
      // Keep silent if offline/transient
    } finally {
      setLoading(false);
    }
  }, [diveId, isOffline]);

  useEffect(() => {
    void loadPhotos();
  }, [loadPhotos]);

  useEffect(() => {
    if (!lightboxPhotoId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxPhotoId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxPhotoId]);

  const categoryLabel = (cat: SpeciesCategory): string => {
    switch (cat) {
      case 'fish':
        return t('speciesCatFish');
      case 'mollusk':
        return t('speciesCatMollusk');
      case 'crustacean':
        return t('speciesCatCrustacean');
      case 'cnidarian':
        return t('speciesCatCnidarian');
      case 'echinoderm':
        return t('speciesCatEchinoderm');
      case 'reptile':
        return t('speciesCatReptile');
      case 'mammal':
        return t('speciesCatMammal');
      case 'flora':
        return t('speciesCatFlora');
      default:
        return t('speciesCatOther');
    }
  };

  const displaySpeciesName = (s: DiveSighting): string => {
    if (language === 'fr') return s.common_name_fr || s.common_name_es || s.scientific_name;
    return s.common_name_es || s.common_name_fr || s.scientific_name;
  };

  async function handleFilesSelected(fileList: FileList | null) {
    if (!fileList || fileList.length === 0 || isOffline || uploadProgress) return;
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;

    setErrorMsg(null);
    setUploadProgress({ current: 0, total: files.length });

    try {
      for (let i = 0; i < files.length; i++) {
        setUploadProgress({ current: i + 1, total: files.length });
        const { mainFile, thumbFile } = await compressDivePhoto(files[i]);
        const created = await apiClient.uploadDivePhoto(diveId, mainFile, thumbFile);
        setPhotos((prev) => [...prev, created]);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('saveErrorGeneric'));
    } finally {
      setUploadProgress(null);
    }
  }

  async function handleDeletePhoto(photoId: string) {
    if (isOffline) return;
    if (!window.confirm(t('photosDeleteConfirm'))) return;
    setErrorMsg(null);
    try {
      await apiClient.deleteDivePhoto(photoId);
      setPhotos((prev) => prev.filter((p) => p.id !== photoId));
      if (lightboxPhotoId === photoId) setLightboxPhotoId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('saveErrorGeneric'));
    }
  }

  async function handleAnalyzePhoto(photoId: string) {
    if (isOffline || analyzingId) return;
    setAnalyzingId(photoId);
    setErrorMsg(null);
    try {
      const updated = await apiClient.analyzeDivePhoto(photoId);
      setPhotos((prev) => prev.map((p) => (p.id === photoId ? updated : p)));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('photosAiFailed'));
      setPhotos((prev) =>
        prev.map((p) => (p.id === photoId ? { ...p, ai_status: 'failed' } : p)),
      );
    } finally {
      setAnalyzingId(null);
    }
  }

  async function handleConfirmSighting(photoId: string, sighting: DiveSighting) {
    if (isOffline) return;
    try {
      const updated = await apiClient.updateSighting(sighting.id, { confirmed_by_user: true });
      setPhotos((prev) =>
        prev.map((p) =>
          p.id === photoId
            ? {
                ...p,
                sightings: (p.sightings ?? []).map((s) => (s.id === sighting.id ? updated : s)),
              }
            : p,
        ),
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('saveErrorGeneric'));
    }
  }

  function startEditSighting(s: DiveSighting) {
    setEditingSightingId(s.id);
    setEditSciName(s.scientific_name);
    setEditCommonName(
      language === 'fr' ? (s.common_name_fr ?? '') : (s.common_name_es ?? ''),
    );
    setEditCategory(s.category);
  }

  async function handleSaveEditSighting(e: FormEvent, photoId: string, sightingId: string) {
    e.preventDefault();
    if (!editSciName.trim() || isOffline) return;
    try {
      const updated = await apiClient.updateSighting(sightingId, {
        scientific_name: editSciName.trim(),
        ...(language === 'fr'
          ? { common_name_fr: editCommonName.trim() || null }
          : { common_name_es: editCommonName.trim() || null }),
        category: editCategory,
        confirmed_by_user: true,
      });
      setPhotos((prev) =>
        prev.map((p) =>
          p.id === photoId
            ? {
                ...p,
                sightings: (p.sightings ?? []).map((s) => (s.id === sightingId ? updated : s)),
              }
            : p,
        ),
      );
      setEditingSightingId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('saveErrorGeneric'));
    }
  }

  async function handleDeleteSighting(photoId: string, sightingId: string) {
    if (isOffline) return;
    try {
      await apiClient.deleteSighting(sightingId);
      setPhotos((prev) =>
        prev.map((p) =>
          p.id === photoId
            ? { ...p, sightings: (p.sightings ?? []).filter((s) => s.id !== sightingId) }
            : p,
        ),
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('saveErrorGeneric'));
    }
  }

  async function handleAddManualSighting(e: FormEvent, photoId: string) {
    e.preventDefault();
    if (!newSciName.trim() || isOffline) return;
    try {
      const created = await apiClient.addManualSighting(diveId, {
        photo_id: photoId,
        scientific_name: newSciName.trim(),
        ...(language === 'fr'
          ? { common_name_fr: newCommonName.trim() || null }
          : { common_name_es: newCommonName.trim() || null }),
        category: newCategory,
      });
      setPhotos((prev) =>
        prev.map((p) =>
          p.id === photoId ? { ...p, sightings: [...(p.sightings ?? []), created] } : p,
        ),
      );
      setNewSciName('');
      setNewCommonName('');
      setNewCategory('fish');
      setAddingPhotoId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('saveErrorGeneric'));
    }
  }

  const lightboxPhoto = lightboxPhotoId
    ? (photos.find((p) => p.id === lightboxPhotoId) ?? null)
    : null;

  return (
    <div className="rounded-xl border border-sky-200/80 bg-sky-50/45 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-200/70 pb-3">
        <div className="flex items-center gap-2">
          <span className="p-1.5 rounded-lg bg-sky-100 text-sky-700 inline-flex items-center justify-center">
            <Camera className="w-4 h-4" />
          </span>
          <h2 className="text-sm font-bold tracking-tight text-slate-900">
            {t('photosSectionTitle')}{' '}
            <span className="text-xs font-medium text-slate-500 tabular-telemetry">
              ({photos.length})
            </span>
          </h2>
        </div>

        {!isOffline && (
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              onChange={(e) => {
                void handleFilesSelected(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={Boolean(uploadProgress)}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 active:bg-sky-800 disabled:opacity-60 text-white text-xs font-medium px-3 py-1.5 transition-colors cursor-pointer"
            >
              {uploadProgress ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>
                    {t('photosUploading')} ({uploadProgress.current}/{uploadProgress.total})…
                  </span>
                </>
              ) : (
                <>
                  <Upload className="w-3.5 h-3.5" />
                  <span>{t('photosAddBtn')}</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {isOffline ? (
        <p className="text-xs text-slate-500">{t('photosOfflineHint')}</p>
      ) : loading ? (
        <div className="h-24 rounded-xl bg-sky-100/60 animate-pulse" />
      ) : photos.length === 0 ? (
        <p className="text-xs text-slate-500">{t('photosEmptyHint')}</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {photos.map((photo) => {
            const sightings = photo.sightings ?? [];
            const isAnalyzing = analyzingId === photo.id;
            return (
              <div
                key={photo.id}
                className="rounded-xl border border-sky-200/80 bg-white overflow-hidden shadow-[0_1px_2px_rgba(14,165,233,0.06)] flex flex-col"
              >
                <div className="relative aspect-[4/3] bg-slate-900 overflow-hidden group">
                  <button
                    type="button"
                    onClick={() => setLightboxPhotoId(photo.id)}
                    className="w-full h-full block cursor-pointer"
                  >
                    <img
                      src={apiClient.getPhotoUrl(photo.id, true)}
                      alt={photo.caption || t('photosSectionTitle')}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                    />
                  </button>

                  <div className="absolute top-2 right-2 flex items-center gap-1.5">
                    {photo.ai_status === 'done' && !isAnalyzing ? (
                      <>
                        <span className="rounded-lg bg-emerald-950/80 border border-emerald-400/35 text-emerald-100 px-2 py-1 text-[11px] font-medium inline-flex items-center gap-1 backdrop-blur-xs">
                          <Check className="w-3 h-3 text-emerald-400" />
                          <span>{t('photosAnalyzedBadge')}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleAnalyzePhoto(photo.id)}
                          title={t('photosRelaunchAi')}
                          aria-label={t('photosRelaunchAi')}
                          className="rounded-lg bg-slate-900/75 hover:bg-slate-900 text-sky-300 hover:text-white p-1.5 backdrop-blur-xs transition-colors cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={isAnalyzing}
                        onClick={() => void handleAnalyzePhoto(photo.id)}
                        title={t('photosReanalyze')}
                        aria-label={t('photosReanalyze')}
                        className="rounded-lg bg-slate-900/75 hover:bg-slate-900 text-white px-2 py-1 text-[11px] font-medium inline-flex items-center gap-1 backdrop-blur-xs cursor-pointer disabled:opacity-60"
                      >
                        {isAnalyzing ? (
                          <Loader2 className="w-3 h-3 animate-spin text-sky-300" />
                        ) : (
                          <Sparkles className="w-3 h-3 text-sky-300" />
                        )}
                        <span>{isAnalyzing ? t('photosAnalyzing') : t('photosReanalyze')}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDeletePhoto(photo.id)}
                      title={t('delete')}
                      aria-label={t('delete')}
                      className="rounded-lg bg-slate-900/75 hover:bg-red-600 text-white p-1.5 backdrop-blur-xs transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Species chips & review controls */}
                <div className="p-3 space-y-2.5 flex-1 flex flex-col justify-between">
                  <div className="space-y-2">
                    {photo.ai_status === 'failed' && sightings.length === 0 && (
                      <p className="text-[11px] text-amber-700 inline-flex items-center gap-1">
                        <AlertCircle className="w-3 h-3 shrink-0" />
                        {t('photosAiFailed')}
                      </p>
                    )}

                    {sightings.length === 0 && photo.ai_status === 'done' && (
                      <p className="text-[11px] text-slate-400">{t('photosNoSpeciesDetected')}</p>
                    )}

                    {sightings.length > 0 && (
                      <div className="space-y-1.5">
                        {sightings.map((s) =>
                          editingSightingId === s.id ? (
                            <form
                              key={s.id}
                              onSubmit={(e) => void handleSaveEditSighting(e, photo.id, s.id)}
                              className="rounded-lg border border-sky-200 bg-sky-50/70 p-2 space-y-1.5"
                            >
                              <input
                                type="text"
                                required
                                value={editSciName}
                                onChange={(e) => setEditSciName(e.target.value)}
                                placeholder={t('speciesScientificPlaceholder')}
                                className="w-full px-2 py-1 rounded border border-slate-300 text-xs bg-white text-slate-900"
                              />
                              <div className="flex gap-1.5">
                                <input
                                  type="text"
                                  value={editCommonName}
                                  onChange={(e) => setEditCommonName(e.target.value)}
                                  placeholder={t('speciesCommonPlaceholder')}
                                  className="flex-1 min-w-0 px-2 py-1 rounded border border-slate-300 text-xs bg-white text-slate-900"
                                />
                                <select
                                  value={editCategory}
                                  onChange={(e) =>
                                    setEditCategory(e.target.value as SpeciesCategory)
                                  }
                                  className="px-2 py-1 rounded border border-slate-300 text-xs bg-white text-slate-900"
                                >
                                  {SPECIES_CATEGORIES.map((cat) => (
                                    <option key={cat} value={cat}>
                                      {categoryLabel(cat)}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div className="flex justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setEditingSightingId(null)}
                                  className="px-2 py-1 rounded text-[11px] text-slate-600 hover:bg-slate-200/70 cursor-pointer"
                                >
                                  {t('cancel')}
                                </button>
                                <button
                                  type="submit"
                                  className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-medium cursor-pointer"
                                >
                                  {t('saveChanges')}
                                </button>
                              </div>
                            </form>
                          ) : (
                            <div
                              key={s.id}
                              className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                                s.confirmed_by_user === 1
                                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                                  : 'border-amber-200 bg-amber-50/70 text-amber-950'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Fish className="w-3 h-3 shrink-0 text-sky-600" />
                                  <span className="font-semibold truncate">
                                    {displaySpeciesName(s)}
                                  </span>
                                  <span
                                    className={`rounded px-1.5 py-0.2 text-[10px] font-semibold ${
                                      s.confirmed_by_user === 1
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : 'bg-amber-100 text-amber-800'
                                    }`}
                                  >
                                    {s.confirmed_by_user === 1
                                      ? t('speciesBadgeConfirmed')
                                      : t('speciesBadgeAi')}
                                  </span>
                                </div>
                                <p className="text-[11px] italic text-slate-500 truncate">
                                  {s.scientific_name} · {categoryLabel(s.category)}
                                </p>
                              </div>

                              <div className="flex items-center gap-0.5 shrink-0">
                                {s.confirmed_by_user !== 1 && (
                                  <button
                                    type="button"
                                    onClick={() => void handleConfirmSighting(photo.id, s)}
                                    title={t('speciesConfirmBtn')}
                                    aria-label={t('speciesConfirmBtn')}
                                    className="rounded p-1 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => startEditSighting(s)}
                                  title={t('speciesEditBtn')}
                                  aria-label={t('speciesEditBtn')}
                                  className="rounded p-1 text-slate-600 hover:bg-sky-100 cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteSighting(photo.id, s.id)}
                                  title={t('delete')}
                                  aria-label={t('delete')}
                                  className="rounded p-1 text-slate-500 hover:bg-red-100 hover:text-red-700 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ),
                        )}
                      </div>
                    )}
                  </div>

                  {/* Manual add species to this photo */}
                  {addingPhotoId === photo.id ? (
                    <form
                      onSubmit={(e) => void handleAddManualSighting(e, photo.id)}
                      className="rounded-lg border border-sky-200 bg-sky-50/60 p-2 space-y-1.5 pt-2"
                    >
                      <input
                        type="text"
                        required
                        value={newSciName}
                        onChange={(e) => setNewSciName(e.target.value)}
                        placeholder={t('speciesScientificPlaceholder')}
                        className="w-full px-2 py-1 rounded border border-slate-300 text-xs bg-white text-slate-900"
                      />
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={newCommonName}
                          onChange={(e) => setNewCommonName(e.target.value)}
                          placeholder={t('speciesCommonPlaceholder')}
                          className="flex-1 min-w-0 px-2 py-1 rounded border border-slate-300 text-xs bg-white text-slate-900"
                        />
                        <select
                          value={newCategory}
                          onChange={(e) => setNewCategory(e.target.value as SpeciesCategory)}
                          className="px-2 py-1 rounded border border-slate-300 text-xs bg-white text-slate-900"
                        >
                          {SPECIES_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {categoryLabel(cat)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setAddingPhotoId(null)}
                          className="px-2 py-1 rounded text-[11px] text-slate-600 hover:bg-slate-200/70 cursor-pointer"
                        >
                          {t('cancel')}
                        </button>
                        <button
                          type="submit"
                          className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-medium cursor-pointer"
                        >
                          {t('speciesAddManualBtn')}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setAddingPhotoId(photo.id);
                        setNewSciName('');
                        setNewCommonName('');
                        setNewCategory('fish');
                      }}
                      className="self-start inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 hover:text-sky-900 pt-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{t('speciesAddManualBtn')}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Full-Resolution Lightbox Modal */}
      {lightboxPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxPhotoId(null)}
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 cursor-pointer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 rounded-2xl border border-slate-700 max-w-4xl w-full max-h-[90dvh] overflow-hidden flex flex-col shadow-2xl cursor-default"
          >
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-800">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                {(lightboxPhoto.sightings ?? []).map((s) => (
                  <span
                    key={s.id}
                    className="inline-flex items-center gap-1 rounded-full bg-sky-500/20 border border-sky-400/30 px-2.5 py-0.5 text-xs font-medium text-sky-100"
                  >
                    <span>{displaySpeciesName(s)}</span>
                    <span className="text-sky-300/80 italic text-[11px]">
                      ({s.scientific_name})
                    </span>
                  </span>
                ))}
              </div>
              <button
                type="button"
                aria-label={t('cancel')}
                onClick={() => setLightboxPhotoId(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-auto flex items-center justify-center bg-black p-2">
              <img
                src={apiClient.getPhotoUrl(lightboxPhoto.id, false)}
                alt={lightboxPhoto.caption || t('photosSectionTitle')}
                className="max-h-[75dvh] max-w-full object-contain rounded"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
