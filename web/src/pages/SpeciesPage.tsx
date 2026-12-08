import {
  ArrowLeft,
  Calendar,
  ChevronRight,
  Clock,
  Fish,
  Gauge,
  MapPin,
  Search,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { usePreferences } from '../i18n/I18nContext';
import { apiClient } from '../services/api';
import { formatDepth, formatDuration } from '../services/units';
import {
  type SpeciesCategory,
  type SpeciesDetail,
  type SpeciesSummary,
} from '../types/domain';

interface SpeciesPageProps {
  isOffline: boolean;
  onSelectDive: (diveId: string) => void;
}

const ALL_CATEGORIES: SpeciesCategory[] = [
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

function normalizeSearch(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function filterSpeciesList(
  list: SpeciesSummary[],
  query: string,
  category: SpeciesCategory | 'all',
): SpeciesSummary[] {
  const q = normalizeSearch(query);
  return list.filter((sp) => {
    if (category !== 'all' && sp.category !== category) return false;
    if (!q) return true;
    const haystack = normalizeSearch(
      [
        sp.scientific_name,
        sp.common_name_fr ?? '',
        sp.common_name_es ?? '',
        ...sp.sites,
      ].join(' '),
    );
    return haystack.includes(q);
  });
}

export function SpeciesPage({ isOffline, onSelectDive }: SpeciesPageProps) {
  const { language, unitSystem, t } = usePreferences();

  const [species, setSpecies] = useState<SpeciesSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<SpeciesCategory | 'all'>('all');

  const [selectedSpeciesId, setSelectedSpeciesId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SpeciesDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [lightboxPhotoId, setLightboxPhotoId] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    void apiClient
      .fetchSpecies()
      .then((res) => setSpecies(res.data))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedSpeciesId || isOffline) {
      setDetail(null);
      return;
    }
    setDetailLoading(true);
    void apiClient
      .fetchSpeciesDetail(selectedSpeciesId)
      .then(setDetail)
      .catch(() => setDetail(null))
      .finally(() => setDetailLoading(false));
  }, [selectedSpeciesId, isOffline]);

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

  const displayName = (sp: Pick<SpeciesSummary, 'scientific_name' | 'common_name_fr' | 'common_name_es'>): string => {
    if (language === 'fr') return sp.common_name_fr || sp.common_name_es || sp.scientific_name;
    return sp.common_name_es || sp.common_name_fr || sp.scientific_name;
  };

  const formatDate = (iso: string | null): string => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
    return new Intl.DateTimeFormat(language === 'fr' ? 'fr-FR' : 'es-ES', {
      dateStyle: 'medium',
    }).format(d);
  };

  const availableCategories = useMemo(() => {
    const present = new Set(species.map((s) => s.category));
    return ALL_CATEGORIES.filter((c) => present.has(c));
  }, [species]);

  const filtered = useMemo(
    () => filterSpeciesList(species, searchQuery, selectedCategory),
    [species, searchQuery, selectedCategory],
  );

  // --- Detail View for a Selected Species ---
  if (selectedSpeciesId) {
    const fallbackSummary = species.find((s) => s.id === selectedSpeciesId) ?? null;
    const active = detail ?? fallbackSummary;

    return (
      <section className="space-y-5">
        <button
          type="button"
          onClick={() => {
            setSelectedSpeciesId(null);
            setDetail(null);
          }}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-700 hover:text-sky-900 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t('speciesBackToList')}</span>
        </button>

        {detailLoading && !active ? (
          <div className="h-48 rounded-xl bg-slate-200/70 animate-pulse" />
        ) : active ? (
          <>
            <div className="rounded-xl border border-sky-200/90 bg-sky-50/50 p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-[clamp(1.35rem,2.5vw,1.65rem)] font-bold tracking-tight text-slate-900">
                      {displayName(active)}
                    </h1>
                    <span className="rounded-full bg-sky-600 text-white px-2.5 py-0.5 text-[11px] font-semibold">
                      {categoryLabel(active.category)}
                    </span>
                  </div>
                  <p className="text-sm italic text-slate-600">{active.scientific_name}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                <div className="rounded-xl bg-white/90 border border-sky-100 px-3 py-2.5">
                  <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                    {t('speciesSightingsCount')}
                  </p>
                  <p className="text-lg font-bold text-slate-900 tabular-telemetry mt-0.5">
                    {active.sighting_count}
                  </p>
                </div>
                <div className="rounded-xl bg-white/90 border border-sky-100 px-3 py-2.5">
                  <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                    {t('speciesDivesCount')}
                  </p>
                  <p className="text-lg font-bold text-slate-900 tabular-telemetry mt-0.5">
                    {active.dive_count}
                  </p>
                </div>
                <div className="rounded-xl bg-white/90 border border-sky-100 px-3 py-2.5">
                  <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                    {t('speciesAvgDepth')}
                  </p>
                  <p className="text-lg font-bold text-sky-800 tabular-telemetry mt-0.5">
                    {active.avg_depth_m != null ? formatDepth(active.avg_depth_m, unitSystem) : '—'}
                  </p>
                </div>
                <div className="rounded-xl bg-white/90 border border-sky-100 px-3 py-2.5">
                  <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                    {t('speciesMaxDepth')}
                  </p>
                  <p className="text-lg font-bold text-sky-800 tabular-telemetry mt-0.5">
                    {active.max_depth_m != null ? formatDepth(active.max_depth_m, unitSystem) : '—'}
                  </p>
                </div>
                <div className="rounded-xl bg-white/90 border border-sky-100 px-3 py-2.5">
                  <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                    {t('speciesFirstSeen')}
                  </p>
                  <p className="text-xs font-semibold text-slate-900 tabular-telemetry mt-1">
                    {formatDate(active.first_seen_at)}
                  </p>
                </div>
                <div className="rounded-xl bg-white/90 border border-sky-100 px-3 py-2.5">
                  <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                    {t('speciesLastSeen')}
                  </p>
                  <p className="text-xs font-semibold text-slate-900 tabular-telemetry mt-1">
                    {formatDate(active.last_seen_at)}
                  </p>
                </div>
              </div>
            </div>

            {detail && (
              <>
                {/* Sites where found */}
                {detail.site_stats.length > 0 && (
                  <div className="panel-surface p-4 sm:p-5 space-y-3">
                    <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-sky-600" />
                      <span>{t('speciesSitesTitle')}</span>
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {detail.site_stats.map((st, idx) => (
                        <div
                          key={`${st.site_id ?? st.name}-${idx}`}
                          className="rounded-xl border border-sky-100 bg-sky-50/40 px-3.5 py-2.5 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 truncate">
                              {st.name}
                            </p>
                            {st.country && (
                              <p className="text-xs text-slate-500 truncate">{st.country}</p>
                            )}
                          </div>
                          <span className="shrink-0 rounded-full bg-sky-100 text-sky-900 px-2.5 py-0.5 text-xs font-semibold tabular-telemetry">
                            {st.dive_count}{' '}
                            {st.dive_count === 1 ? t('diveCountSingular') : t('diveCountPlural')}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Photos of this species */}
                {detail.photos.length > 0 && !isOffline && (
                  <div className="panel-surface p-4 sm:p-5 space-y-3">
                    <h2 className="text-sm font-bold text-slate-900">
                      {t('speciesPhotosTitle')} ({detail.photos.length})
                    </h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                      {detail.photos.map((p) => (
                        <button
                          key={p.photo_id}
                          type="button"
                          onClick={() => setLightboxPhotoId(p.photo_id)}
                          className="group rounded-xl border border-sky-100 bg-slate-900 overflow-hidden text-left cursor-pointer"
                        >
                          <div className="aspect-[4/3] overflow-hidden">
                            <img
                              src={apiClient.getPhotoUrl(p.photo_id, true)}
                              alt={displayName(active)}
                              loading="lazy"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                            />
                          </div>
                          <div className="bg-white px-2.5 py-1.5 text-[11px] text-slate-600 truncate">
                            {p.site_name || formatDate(p.started_at)}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Dives where observed */}
                <div className="panel-surface p-4 sm:p-5 space-y-3">
                  <h2 className="text-sm font-bold text-slate-900">
                    {t('speciesDivesTitle')} ({detail.dives.length})
                  </h2>
                  <div className="space-y-2">
                    {detail.dives.map((d) => (
                      <button
                        key={d.dive_id}
                        type="button"
                        onClick={() => onSelectDive(d.dive_id)}
                        className="w-full rounded-xl border border-sky-100 bg-sky-50/40 hover:bg-sky-50 px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {d.log_number != null && (
                              <span className="rounded-md bg-sky-600 text-white px-2 py-0.5 text-[11px] font-bold tabular-telemetry">
                                N° {d.log_number}
                              </span>
                            )}
                            <span className="text-sm font-semibold text-slate-900 truncate">
                              {d.site_name || formatDate(d.started_at)}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 tabular-telemetry">
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="w-3.5 h-3.5 text-sky-600" />
                              {formatDate(d.started_at)}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Gauge className="w-3.5 h-3.5 text-sky-600" />
                              {formatDepth(d.max_depth_m, unitSystem)}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5 text-sky-600" />
                              {formatDuration(d.duration_s)}
                            </span>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </>
        ) : null}

        {lightboxPhotoId && (
          <div
            role="dialog"
            aria-modal="true"
            onClick={() => setLightboxPhotoId(null)}
            className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4 cursor-pointer"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-4xl w-full max-h-[90dvh] flex flex-col items-center cursor-default"
            >
              <button
                type="button"
                aria-label={t('cancel')}
                onClick={() => setLightboxPhotoId(null)}
                className="self-end mb-2 rounded-lg bg-slate-900/80 p-2 text-slate-200 hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
              <img
                src={apiClient.getPhotoUrl(lightboxPhotoId, false)}
                alt={active ? displayName(active) : ''}
                className="max-h-[80dvh] max-w-full object-contain rounded-xl shadow-2xl"
              />
            </div>
          </div>
        )}
      </section>
    );
  }

  // --- Main Species Catalog & Search View ---
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-[clamp(1.35rem,2.5vw,1.6rem)] font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <span>{t('speciesTitle')}</span>
          <span className="text-sm font-medium text-slate-500 tabular-telemetry">
            ({species.length})
          </span>
        </h1>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-52 rounded-xl bg-slate-200/70 animate-pulse" />
          ))}
        </div>
      ) : species.length === 0 ? (
        <div className="panel-surface p-8 text-center space-y-2.5">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-sky-50 border border-sky-100 flex items-center justify-center text-sky-600">
            <Fish className="w-6 h-6" />
          </div>
          <h2 className="text-base font-semibold text-slate-900">{t('speciesEmptyTitle')}</h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
            {t('speciesEmptyDesc')}
          </p>
        </div>
      ) : (
        <>
          {/* Search & Category Filters */}
          <div className="panel-surface p-3.5 sm:p-4 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('speciesSearchPlaceholder')}
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm bg-white text-slate-900"
              />
            </div>

            {availableCategories.length > 1 && (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    selectedCategory === 'all'
                      ? 'bg-sky-600 text-white'
                      : 'bg-sky-50 text-sky-800 border border-sky-200 hover:bg-sky-100'
                  }`}
                >
                  {t('speciesAllCategories')}
                </button>
                {availableCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      selectedCategory === cat
                        ? 'bg-sky-600 text-white'
                        : 'bg-sky-50 text-sky-800 border border-sky-200 hover:bg-sky-100'
                    }`}
                  >
                    {categoryLabel(cat)}
                  </button>
                ))}
              </div>
            )}
          </div>

          {filtered.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-8">{t('speciesNoMatch')}</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filtered.map((sp) => (
                <button
                  key={sp.id}
                  type="button"
                  onClick={() => setSelectedSpeciesId(sp.id)}
                  className="group rounded-xl border border-sky-200/80 bg-white hover:border-sky-400 hover:shadow-md overflow-hidden text-left transition-all flex flex-col cursor-pointer"
                >
                  <div className="aspect-[16/10] bg-sky-50 relative overflow-hidden flex items-center justify-center">
                    {sp.sample_photo_id && !isOffline ? (
                      <img
                        src={apiClient.getPhotoUrl(sp.sample_photo_id, true)}
                        alt={displayName(sp)}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                      />
                    ) : (
                      <Fish className="w-10 h-10 text-sky-300" />
                    )}
                    <span className="absolute top-2 left-2 rounded-full bg-slate-900/75 text-white px-2.5 py-0.5 text-[10px] font-semibold backdrop-blur-xs">
                      {categoryLabel(sp.category)}
                    </span>
                  </div>

                  <div className="p-3.5 space-y-2 flex-1 flex flex-col justify-between">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900 group-hover:text-sky-700 transition-colors truncate">
                        {displayName(sp)}
                      </h2>
                      <p className="text-xs italic text-slate-500 truncate">{sp.scientific_name}</p>
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-slate-100">
                      <div className="flex items-center justify-between text-xs text-slate-600 tabular-telemetry">
                        <span>
                          <strong className="text-slate-900">{sp.dive_count}</strong>{' '}
                          {sp.dive_count === 1 ? t('diveCountSingular') : t('diveCountPlural')}
                        </span>
                        {sp.avg_depth_m != null && (
                          <span className="text-sky-700 font-medium">
                            ~{formatDepth(sp.avg_depth_m, unitSystem)}
                          </span>
                        )}
                      </div>
                      {sp.sites.length > 0 && (
                        <p className="text-[11px] text-slate-500 truncate inline-flex items-center gap-1 w-full">
                          <MapPin className="w-3 h-3 text-sky-600 shrink-0" />
                          <span className="truncate">{sp.sites.join(' · ')}</span>
                        </p>
                      )}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
