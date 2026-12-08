export type Language = 'es' | 'fr';
export type UnitSystem = 'metric' | 'imperial';
export type RatingScale = 'poor' | 'normal' | 'good' | 'excellent';
export type WaterType = 'salt' | 'fresh' | 'pool';
export type TankMaterial = 'steel' | 'aluminum' | 'composite';
export type GasType = 'air' | 'nitrox' | 'trimix';
export type DiveMode = 'autonomous' | 'guided' | 'training';
export type TankConfig = 'single' | 'double' | 'sidemount';
export type SeaState = 'calm' | 'slight' | 'moderate' | 'rough';
export type WeatherCondition = 'sunny' | 'cloudy' | 'rainy' | 'windy';
export type CurrentStrength = 'none' | 'weak' | 'moderate' | 'strong';
export type DiveMood = 'relaxed' | 'focused' | 'tired' | 'stressed';

export type AppView =
  | 'dashboard'
  | 'logbook'
  | 'new-dive-choice'
  | 'dive-detail'
  | 'sites'
  | 'species'
  | 'profile'
  | 'gear-certs'
  | 'calculators'
  | 'settings';

export interface DecoStop {
  depth_m: number;
  duration_min: number;
}

export interface TelemetrySample {
  elapsedS: number;
  depthM: number | null;
  tempC?: number | null;
  pressureBar?: number | null;
  ascentRateMMin: number | null;
}

export interface ParsedFitPayload {
  fitHash: string;
  computerName: string | null;
  siteDescription: string | null;
  startedAt: string;
  endedAt: string | null;
  durationS: number;
  diveNumberInSeries: number | null;
  surfaceTimeS: number | null;
  maxDepthM: number;
  avgDepthM: number | null;
  minTempC: number | null;
  avgTempC: number | null;
  gasType: GasType;
  o2Pct: number;
  hePct: number;
  gfLow: number | null;
  gfHigh: number | null;
  startPressureBar: number | null;
  endPressureBar: number | null;
  samples: TelemetrySample[];
}

export interface DraftFitInit {
  parsed: ParsedFitPayload;
  fitBase64: string;
}

export interface DiveSummary {
  id: string;
  suunto_workout_key: string | null;
  fit_hash: string | null;
  started_at: string;
  ended_at: string | null;
  duration_s: number;
  computer_name: string | null;
  dive_number_in_series: number | null;
  surface_time_s: number | null;
  max_depth_m: number;
  avg_depth_m: number | null;
  min_temp_c: number | null;
  avg_temp_c: number | null;
  log_number?: number | null;
  dive_mode?: DiveMode | null;
  dive_types_json?: string;
  water_type: WaterType | null;
  gas_type: GasType;
  o2_pct: number;
  he_pct: number;
  deco: number;
  deco_time_s: number;
  deco_stops_json?: string;
  gf_low: number | null;
  gf_high: number | null;
  start_pressure_bar: number | null;
  end_pressure_bar: number | null;
  tank_volume_l: number | null;
  tank_material: TankMaterial | null;
  tank_config?: TankConfig | null;
  ballast_kg: number | null;
  sea_state?: SeaState | null;
  weather?: WeatherCondition | null;
  current_strength?: CurrentStrength | null;
  site_id: string | null;
  site_name?: string | null;
  site_latitude?: number | null;
  site_longitude?: number | null;
  site_country?: string | null;
  buddy: string | null;
  buddies_json?: string;
  gear_used_json?: string;
  dive_center: string | null;
  dive_center_location?: string | null;
  dive_center_lat?: number | null;
  dive_center_lng?: number | null;
  tags_json?: string;
  visibility: RatingScale | null;
  buoyancy: RatingScale | null;
  feeling: RatingScale | null;
  comfort_json?: string;
  mood?: DiveMood | null;
  notes: string | null;
}

export interface DiveDetail extends DiveSummary {
  sac_l_min: number | null;
  samples: TelemetrySample[];
}

export interface DiveSite {
  id: string;
  name: string;
  latitude: number | null;
  longitude: number | null;
  country: string | null;
  notes: string | null;
  dive_count?: number;
  max_depth_m?: number | null;
  last_dive_at?: string | null;
}

export interface DiveCenter {
  id: string;
  name: string;
  location_text: string | null;
  latitude: number | null;
  longitude: number | null;
  notes: string | null;
  created_at: string;
}

export interface Buddy {
  id: string;
  name: string;
  notes: string | null;
  created_at: string;
}

export interface DiveComputer {
  id: string;
  name: string;
  brand: string | null;
  model: string | null;
  notes: string | null;
  created_at: string;
}

export interface GearItem {
  id: string;
  name: string;
  category: string;
  brand: string | null;
  model: string | null;
  brand_model: string | null;
  notes: string | null;
  created_at: string;
}

export interface Certification {
  id: string;
  agency: string;
  level: string;
  location: string | null;
  cert_number: string | null;
  issued_date: string | null;
  pdf_r2_key?: string | null;
  pdf_filename?: string | null;
  created_at: string;
}

export interface UserSettings {
  language: Language;
  unit_system: UnitSystem;
  ascent_rate_limit_m_min: number;
}

export interface DiverProfile {
  full_name: string | null;
  birth_date: string | null;
  federation: string | null;
  license_number: string | null;
  club_name: string | null;
  club_number: string | null;
  license_category: string | null;
  insurance: string | null;
  insurance_valid_until: string | null;
  medical_cert_status: string | null;
  valid_from: string | null;
  valid_until: string | null;
  license_pdf_r2_key: string | null;
  license_pdf_filename: string | null;
  license_qr_r2_key: string | null;
  ffessm_info_url: string | null;
  last_synced_at: string | null;
}

export interface GlobalStats {
  totalDives: number;
  totalDurationS: number;
  maxDepthM: number;
  avgDepthM: number;
  minTempC: number | null;
  maxTempC: number | null;
  avgSacLMin: number | null;
  longestDiveS: number;
  byMonth: Array<{ month: string; count: number; durationS: number }>;
  depthBuckets: Array<{ bucket: string; count: number }>;
  gasBreakdown: Array<{ gas: GasType; count: number }>;
  tempBySeason: Array<{ season: string; avgTempC: number }>;
}

export type UserRole = 'admin' | 'user';

export interface AppUser {
  id: string;
  email: string;
  role: UserRole;
  active: number;
  display_name: string | null;
  created_at: string;
  last_login_at: string | null;
  dive_count?: number;
}

export type PhotoAiStatus = 'pending' | 'done' | 'failed';
export type SpeciesCategory =
  | 'fish'
  | 'mollusk'
  | 'crustacean'
  | 'cnidarian'
  | 'echinoderm'
  | 'reptile'
  | 'mammal'
  | 'flora'
  | 'other';
export type SightingConfidence = 'high' | 'medium' | 'low';

export interface DiveSighting {
  id: string;
  dive_id: string;
  photo_id: string | null;
  species_id: string;
  scientific_name: string;
  common_name_fr: string | null;
  common_name_es: string | null;
  category: SpeciesCategory;
  confidence: SightingConfidence | null;
  confirmed_by_user: number;
  notes: string | null;
  created_at: string;
}

export interface DivePhoto {
  id: string;
  user_id: string;
  dive_id: string;
  r2_key: string;
  thumb_r2_key: string | null;
  mime_type: string;
  size_bytes: number;
  caption: string | null;
  ai_status: PhotoAiStatus;
  ai_error: string | null;
  created_at: string;
  sightings?: DiveSighting[];
}

export interface SpeciesSummary {
  id: string;
  scientific_name: string;
  common_name_fr: string | null;
  common_name_es: string | null;
  category: SpeciesCategory;
  sighting_count: number;
  dive_count: number;
  confirmed_count: number;
  first_seen_at: string | null;
  last_seen_at: string | null;
  avg_depth_m: number | null;
  max_depth_m: number | null;
  sample_photo_id: string | null;
  sites: string[];
}

export interface SpeciesDetail extends SpeciesSummary {
  site_stats: Array<{
    site_id: string | null;
    name: string;
    country: string | null;
    latitude: number | null;
    longitude: number | null;
    dive_count: number;
  }>;
  dives: Array<{
    dive_id: string;
    log_number: number | null;
    started_at: string;
    site_name: string | null;
    max_depth_m: number;
    duration_s: number;
    photo_ids: string[];
  }>;
  photos: Array<{
    photo_id: string;
    dive_id: string;
    started_at: string;
    site_name: string | null;
    caption: string | null;
    confidence: SightingConfidence | null;
    confirmed_by_user: number;
  }>;
}
