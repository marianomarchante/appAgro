export type CategoryKey =
  | "semillas"
  | "abono"
  | "gasoil"
  | "fitosanitarios"
  | "agua"
  | "maquinaria"
  | "mano_de_obra"
  | "arrendamiento"
  | "seguro_agrario"
  | "otros_gastos"
  | "venta_cosecha"
  | "subvencion_pac"
  | "otros_ingresos";

export interface Company {
  id: number;
  name: string;
  nif: string;
  address?: string | null;
  municipality?: string | null;
  province?: string | null;
  postal_code?: string | null;
  phone?: string | null;
  email?: string | null;
  is_active: boolean;
  enable_crop_studies: boolean;
  enable_decisions: boolean;
  users_count: number;
  parcels_count: number;
  created_at: string;
}

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  role: "admin" | "user";
  company_id: number | null;
  company_name: string | null;
  company_nif: string | null;
  is_active: boolean;
  last_login_at?: string | null;
  created_at: string;
}

export interface AuthMeResponse {
  user: AuthUser;
  active_company: Company | null;
  available_companies: Company[];
}

export interface CategoryMeta {
  key: CategoryKey;
  label: string;
  default_type: "ingreso" | "gasto";
}

export interface FarmProfile {
  id: number;
  farmer_name: string;
  farm_name: string;
  has_other_job: boolean;
  savings_eur: number;
  annual_debts_eur: number;
  free_hours_per_month: number;
  peak_month: string;
  monthly_hours_json: Record<string, number>;
}

export interface Parcel {
  id: number;
  name: string;
  crop_type: string;
  hectares: number;
  irrigation_type: string;
  sigpac_ref?: string | null;
  sigpac_uso?: string | null;
  sigpac_slope_pct?: number | null;
  sigpac_irrigation_coef?: number | null;
  sigpac_geojson?: Record<string, unknown> | null;
  notes?: string | null;
  created_at: string;
}

export interface Transaction {
  id: number;
  tx_date: string;
  concept: string;
  tx_type: "ingreso" | "gasto";
  category: CategoryKey;
  amount: number;
  parcel_id: number | null;
  parcel_name: string | null;
  status: "pendiente" | "confirmado";
  source: "texto" | "audio" | "imagen" | "pdf" | "excel" | "manual";
  is_estimated: boolean;
  labor_hours: number | null;
  file_path: string | null;
  original_filename: string | null;
  ai_confidence: number;
  ai_notes: string | null;
  raw_input: string | null;
  created_at: string;
}

export interface VoiceQueryMatchItem {
  fecha: string;
  finca: string;
  titulo: string;
  tipo: string;
  detalle: string;
  horas: number | null;
  importe_eur: number | null;
}

export interface VoiceQueryAnswer {
  pregunta_entendida: string;
  respuesta_corta: string;
  fincas_destacadas: string[];
  elementos: VoiceQueryMatchItem[];
  ruta_sugerida: "" | "/planing" | "/cuaderno" | "/radiografia" | "/cuentas" | "/buzon" | "/precios";
  texto_boton_ruta: string;
}

export interface IngestResponse {
  intent?: "registro" | "consulta" | "vacio";
  ai_mode: "gemini" | "fallback";
  model_used: string;
  summary: string;
  warning: string | null;
  transactions: Transaction[];
  query_answer?: VoiceQueryAnswer | null;
}

export interface FarmOverviewSummary {
  total_ingresos: number;
  total_gastos: number;
  total_ayudas: number;
  dinero_limpio: number;
  dinero_limpio_sin_ayudas: number;
  margen_pct: number;
  superficie_total_ha: number;
  ingreso_por_ha: number;
  coste_real_por_ha: number;
  dinero_limpio_por_ha: number;
  total_labor_hours: number;
  gastos_generales_sin_parcela: number;
  ingresos_generales_sin_parcela: number;
  total_movimientos: number;
  ingresos_transaction_ids: number[];
  gastos_transaction_ids: number[];
  all_transaction_ids: number[];
}

export interface ParcelOverview {
  parcel_id: number;
  name: string;
  crop_type: string;
  hectares: number;
  ingresos_directos: number;
  ingresos_totales: number;
  gastos_directos: number;
  gastos_generales_repartidos: number;
  gastos_totales: number;
  dinero_limpio: number;
  dinero_limpio_por_ha: number;
  coste_por_ha: number;
  ingreso_por_ha: number;
  labor_hours: number;
  data_quality: "real" | "estimado";
  sigpac_ref?: string | null;
  sigpac_uso?: string | null;
  sigpac_slope_pct?: number | null;
  sigpac_irrigation_coef?: number | null;
  sigpac_geojson?: Record<string, unknown> | null;
  transaction_ids: number[];
  transaction_count: number;
}

export interface CategoryOverview {
  category: CategoryKey;
  label: string;
  tx_type: "ingreso" | "gasto";
  total: number;
  share_pct: number;
  count: number;
  transaction_ids: number[];
}

export interface MonthlyPoint {
  month: string;
  ingresos: number;
  gastos: number;
  dinero_limpio: number;
  acumulado: number;
}

export interface MonthlyHourPoint {
  key: string;
  month_name: string;
  hours: number;
  free_hours: number;
  overloaded: boolean;
}

export interface WorkloadAlert {
  month: string;
  required_hours: number;
  free_hours: number;
  deficit_hours: number;
  title: string;
  message: string;
}

export interface NegativeParcelAlert {
  parcel_id: number;
  parcel_name: string;
  dinero_limpio: number;
  title: string;
  explanation: string;
}

export interface MissingGap {
  id: string;
  priority: "alta" | "media" | "baja";
  category: CategoryKey;
  parcel_id: number | null;
  parcel_name: string | null;
  title: string;
  question: string;
  suggested_concept: string;
  tx_type?: "ingreso" | "gasto";
}

export interface FarmOverviewResponse {
  summary: FarmOverviewSummary;
  profile: FarmProfile;
  by_parcel: ParcelOverview[];
  by_category: CategoryOverview[];
  monthly_series: MonthlyPoint[];
  monthly_hours: MonthlyHourPoint[];
  monthly_hours_source?: "real" | "perfil";
  monthly_hours_year?: number;
  workload_alert: WorkloadAlert | null;
  negative_parcel_alerts: NegativeParcelAlert[];
  missing_gaps: MissingGap[];
  pending_inbox_count: number;
}

export interface HealthResponse {
  status: string;
  service: string;
  gemini_configured: boolean;
  models: { fast: string; pro: string };
}

export interface FiveQuestionItem {
  key: string;
  question: string;
  status: "si" | "justo" | "puede" | "no";
  badge: string;
  detail: string;
}

export interface ThreeOptionItem {
  id: string;
  title: string;
  badge: string | null;
  money_label: string;
  money_value: number;
  hours_label: string;
  hours_value: number;
  hours_limit: number;
  hours_over: boolean;
  note: string;
}

export interface SummarySheetData {
  question_title: string;
  lead: string;
  money_rows: Array<{
    label: string;
    value: string;
    highlight?: boolean;
    negative?: boolean;
  }>;
  monthly_hours: MonthlyHourPoint[];
  unchecked_assumptions: string[];
}

export interface BaseSimulationResult {
  simulator:
    | "mechanize_harvest"
    | "machinery_vs_rent"
    | "irrigation_investment"
    | "crop_change_or_expansion";
  veredicto_numerico: string;
  headline: string;
  subtitle: string;
  kpis: Record<string, number | string | null>;
  five_questions: FiveQuestionItem[];
  three_options: ThreeOptionItem[];
  sensitivity_note: string;
  unchecked_assumptions: string[];
  summary_sheet: SummarySheetData;
  serie_anual: Array<Record<string, number>>;
}

export interface DecisionParseResponse {
  ai_mode: "gemini" | "fallback";
  simulator_type:
    | "mechanize_harvest"
    | "machinery_vs_rent"
    | "irrigation_investment"
    | "crop_change_or_expansion";
  matched_parcel_id: number | null;
  matched_parcel_name: string | null;
  matched_hectares: number;
  budget_eur: number | null;
  savings_to_use_eur: number | null;
  profile_savings_eur: number;
  known_count: number;
  total_needed: number;
  reply_intro: string;
  missing_summary: string;
}

export interface SimulationVerdict {
  titular: string;
  pros: string;
  riesgos: string;
  consejo_asesor: string;
}

export interface SimulationExplainResponse {
  ai_mode: "gemini" | "fallback";
  model_used: string;
  warning: string | null;
  verdict: SimulationVerdict;
}

export interface MarketProductMeta {
  key: string;
  name: string;
  short_name: string;
  category: string;
  unit: string;
  note: string;
}

export interface MarketPricePoint {
  year: number;
  price: number;
  samples?: number;
  source: "live" | "reference";
  latest_weekly_price?: number;
  latest_date?: string;
}

export interface MarketPriceStats {
  last_price: number;
  last_year: number;
  latest_weekly_price?: number | null;
  latest_date?: string | null;
  avg_price: number;
  min_price: number;
  min_year: number;
  max_price: number;
  max_year: number;
  yoy_change_pct: number;
  vs_avg_pct: number;
  worst_year_drop_pct: number;
  volatility_pct: number;
  stability_label: "Estable" | "Sube y baja" | "Muy variable";
}

export interface MarketPriceResponse {
  product: MarketProductMeta;
  data_mode: "live" | "reference";
  source_label: string;
  fetched_at: string;
  cached: boolean;
  stats: MarketPriceStats;
  series: MarketPricePoint[];
}

export interface MarketExplainResponse {
  ai_mode: "gemini" | "fallback";
  model_used: string;
  summary: {
    titular: string;
    lectura: string;
    para_decidir: string;
  };
}

export interface SigpacProvince {
  code: number;
  name: string;
}

export interface SigpacMunicipality {
  code: number;
  name: string;
}

export interface SigpacRecinto {
  sigpac_ref: string;
  provincia: number;
  municipio: number;
  agregado: number;
  zona: number;
  poligono: number;
  parcela: number;
  recinto: number;
  hectares: number;
  uso_sigpac: string;
  uso_label: string;
  irrigation_type: string;
  coef_regadio: number | null;
  pendiente_media: number | null;
  slope_warning: string | null;
  admisibilidad?: number | null;
  centroid_lat: number | null;
  centroid_lon: number | null;
  suggested_name: string;
  geometry: Record<string, unknown> | null;
}

export interface WeatherDayPoint {
  date: string;
  weekday: string;
  day_short: string;
  weather_code: number;
  description: string;
  icon: "sun" | "cloud_sun" | "cloud" | "fog" | "rain" | "snow" | "storm";
  temp_max: number;
  temp_min: number;
  rain_mm: number;
  rain_prob_pct: number;
  wind_max_kmh: number;
  et0_mm: number;
}

export interface WeatherForecastResponse {
  source: string;
  latitude: number;
  longitude: number;
  elevation_m: number;
  location_label: string;
  location_source: string;
  parcel_id?: number;
  parcel_name?: string;
  cached: boolean;
  current: {
    time?: string;
    temp_c: number;
    humidity_pct: number;
    wind_kmh: number;
    rain_mm: number;
    description: string;
    icon: "sun" | "cloud_sun" | "cloud" | "fog" | "rain" | "snow" | "storm";
  };
  spray_window: {
    status: "apto" | "precaucion" | "no_apto";
    label: string;
    reason: string;
  };
  summary_7d: {
    total_rain_mm: number;
    avg_et0_mm: number;
  };
  alerts: Array<{
    level: string;
    title: string;
    message: string;
  }>;
  daily: WeatherDayPoint[];
}

export interface RainfallMonthPoint {
  month: number;
  label: string;
  mm: number;
  rainy_days: number;
}

export interface RainfallYearSummary {
  year: number;
  is_partial: boolean;
  total_mm: number;
  rainy_days: number;
  heavy_rain_days: number;
  max_day_mm: number;
  max_day_date: string | null;
  diff_vs_avg_pct: number;
  monthly: RainfallMonthPoint[];
}

export interface RainfallMonthAverage {
  month: number;
  label: string;
  avg_mm: number;
}

export interface ParcelRainfallResponse {
  source: string;
  latitude: number;
  longitude: number;
  elevation_m: number;
  location_label: string;
  location_source: string;
  parcel_id?: number;
  parcel_name?: string;
  cached: boolean;
  available_years: number[];
  average_annual_mm: number;
  years: RainfallYearSummary[];
  monthly_average: RainfallMonthAverage[];
}

// ==============================================================================
// ESTUDIO DE RENTABILIDAD DE CULTIVOS POR PARCELA
// ==============================================================================

export interface StudyCropMeta {
  key: string;
  name: string;
  group: "lenoso" | "herbaceo";
  group_label: string;
  summary_note: string;
}

export interface CropStudySmartQuestion {
  key: "frost_pocket" | "waterlogging" | "shallow_stony_soil" | "mechanizable" | "water_security";
  title: string;
  why: string;
  options: Array<{ value: string; label: string }>;
  default: string;
}

export interface ParcelAgroProfileResponse {
  parcel_id: number | null;
  parcel_name: string;
  current_crop: string;
  hectares: number;
  slope_pct: number;
  irrigation_mode: "secano" | "riego_apoyo" | "regadio_completo";
  sigpac_ref: string | null;
  municipality: string;
  province: string;
  location_label: string;
  location_source: string;
  lat: number;
  lon: number;
  climate: {
    elevation_m: number;
    annual_rain_mm: number;
    spring_summer_rain_mm: number;
    annual_et0_mm: number;
    water_deficit_mm: number;
    mean_temp_c: number;
    winter_min_c: number;
    abs_min_temp_c: number;
    summer_max_c: number;
    frost_days_per_year: number;
    late_frost_days_per_year: number;
    hot_days_per_year: number;
    chilling_hours: number;
    climate_zone: string;
    source: string;
    is_live: boolean;
  };
  soil: {
    soil_ph: number;
    clay_pct: number;
    sand_pct: number;
    silt_pct: number;
    organic_matter_pct: number;
    texture_code:
      | "franco"
      | "franco_arcilloso"
      | "arcilloso"
      | "franco_arenoso"
      | "arenoso"
      | "limoso";
    texture_label: string;
    drainage: "bueno" | "lento" | "rapido";
    soil_reaction: "calizo" | "neutro" | "acido";
    source: string;
    is_live: boolean;
  };
  smart_questions: CropStudySmartQuestion[];
}

export interface EvaluatedCropStudyItem {
  rank: number;
  key: string;
  name: string;
  group: "lenoso" | "herbaceo";
  group_label: string;
  summary_note: string;
  recommendation_score: number;
  agronomic_fit_score: number;
  verdict_badge: "muy_recomendable" | "viable_matices" | "justo" | "no_recomendado";
  verdict_label: string;
  hard_blocker: boolean;
  over_budget: boolean;
  expected_yield_kg_ha: number;
  price_eur_kg: number;
  latest_price_eur_kg: number;
  price_source: string;
  price_year: number;
  price_is_live: boolean;
  sales_income_ha: number;
  pac_aid_ha: number;
  gross_income_ha: number;
  total_cost_ha: number;
  net_annual_full_ha: number;
  net_annual_full_total: number;
  avg_annual_net_horizon_ha: number;
  avg_annual_net_horizon_total: number;
  cumulative_horizon_eur: number;
  initial_investment_ha: number;
  initial_investment_total: number;
  payback_years: number | null;
  years_to_first_harvest: number;
  years_to_full_harvest: number;
  bad_year_net_ha: number;
  bad_year_net_total: number;
  family_hours_year_total: number;
  eur_per_family_hour: number;
  cost_breakdown_ha: {
    insumos: number;
    laboreo: number;
    recoleccion: number;
    mano_obra_pagada: number;
    agua_energia: number;
    seguro_y_renta: number;
  };
  medios_comparison: {
    ahorro_anual_vs_todo_ajeno: number;
    neto_si_todo_ajeno_total: number;
    neto_si_todo_propio_total: number;
  };
  agronomic_checks: Array<{
    factor: string;
    status: "verde" | "amarillo" | "rojo";
    detail: string;
  }>;
  yearly_cashflow: Array<{
    year: number;
    label: string;
    prod_pct: number;
    ingresos_eur: number;
    gastos_eur: number;
    flujo_anual_eur: number;
    acumulado_eur: number;
  }>;
}

export interface CropStudyAnalyzeResponse {
  saved_record_id?: number;
  parcel_summary: Record<string, unknown>;
  focused_crop_key: string;
  focused_crop: EvaluatedCropStudyItem;
  top_recommendations: EvaluatedCropStudyItem[];
  best_lenoso: EvaluatedCropStudyItem | null;
  best_herbaceo: EvaluatedCropStudyItem | null;
  ranking: EvaluatedCropStudyItem[];
  comparison_chart: {
    crops: Array<{ key: string; name: string }>;
    series: Array<Record<string, number | string>>;
  };
  disclaimer: string;
}

export interface CropStudyHistoryItem {
  id: number;
  title: string;
  created_at: string;
  inputs: Record<string, unknown>;
  summary: {
    parcel_summary?: Record<string, unknown>;
    focused_crop_key?: string;
    top_3?: Array<{
      key: string;
      name: string;
      score: number;
      net_annual_full_total: number;
      net_annual_full_ha: number;
      verdict_label: string;
    }>;
  };
}

// ==============================================================================
// CUADERNO DIGITAL DE EXPLOTACIÓN AGRÍCOLA (CUE · ANEXO V SIEX)
// ==============================================================================

export type CueEntryType = "fitosanitario" | "fertilizacion" | "riego" | "cosecha" | "labor";

export interface CueConfig {
  id: number;
  rea_code: string | null;
  campaign_year: number;
  advisor_name: string | null;
  advisor_ropo: string | null;
  integrated_pest_mgmt: boolean;
}

export interface CueApplicator {
  id: number;
  full_name: string;
  nif: string | null;
  ropo_number: string;
  ropo_level: "basico" | "cualificado" | "fumigador" | "piloto";
  ropo_expiry: string | null;
  is_default: boolean;
}

export interface CueEquipment {
  id: number;
  name: string;
  equipment_type: string;
  roma_number: string | null;
  iteaf_last_date: string | null;
  iteaf_next_date: string | null;
  is_default: boolean;
}

export interface CueEntry {
  id: number;
  entry_type: CueEntryType;
  entry_type_label: string;
  entry_date: string;
  recorded_at: string | null;
  parcel_id: number | null;
  parcel_name: string | null;
  sigpac_ref: string | null;
  crop_name: string | null;
  treated_area_ha: number | null;
  product_name: string | null;
  mapa_reg_number: string | null;
  active_substance: string | null;
  pest_target: string | null;
  dose_value: number | null;
  dose_unit: string | null;
  broth_volume_l_ha: number | null;
  safety_days: number | null;
  applicator_id: number | null;
  applicator_name: string | null;
  applicator_ropo: string | null;
  equipment_id: number | null;
  equipment_name: string | null;
  equipment_roma: string | null;
  fertilizer_type: string | null;
  n_pct: number | null;
  p_pct: number | null;
  k_pct: number | null;
  water_m3_ha: number | null;
  irrigation_system: string | null;
  harvest_kg: number | null;
  harvest_destination: string | null;
  batch_lot: string | null;
  weather_snapshot: {
    temp_c?: number;
    wind_kmh?: number;
    humidity_pct?: number;
    rain_mm?: number;
    spray_status?: string;
    spray_label?: string;
  } | null;
  linked_transaction_id: number | null;
  cost_eur: number | null;
  source: string;
  notes: string | null;
}

export interface CueOverviewResponse {
  config: CueConfig;
  applicators: CueApplicator[];
  equipments: CueEquipment[];
  entries: CueEntry[];
  dashboard: {
    company_name: string;
    company_nif: string;
    campaign_year: number;
    counts: Record<string, number>;
    active_safety_holds: Array<{
      entry_id: number;
      parcel_name: string;
      sigpac_ref: string | null;
      product_name: string;
      entry_date: string;
      safety_days: number;
      safe_harvest_date: string;
      days_remaining: number;
    }>;
    alerts: Array<{
      level: "alta" | "media" | "baja";
      code: string;
      title: string;
      message: string;
    }>;
    parcel_balances: Array<{
      parcel_id: number;
      parcel_name: string;
      crop_type: string;
      hectares: number;
      sigpac_ref: string | null;
      phyto_count: number;
      fert_count: number;
      irrigation_count: number;
      n_kg_ha: number;
      p_kg_ha: number;
      k_kg_ha: number;
      water_m3_ha: number;
      harvest_kg_total: number;
      harvest_kg_ha: number;
      nitrate_warning: boolean;
    }>;
  };
  catalogs: {
    phytosanitary: Array<{
      product_name: string;
      mapa_reg_number: string;
      active_substance: string;
      typical_pests: string;
      default_dose: number;
      dose_unit: string;
      safety_days: number;
    }>;
    fertilizers: Array<{
      name: string;
      fertilizer_type: string;
      n_pct: number;
      p_pct: number;
      k_pct: number;
      default_dose: number;
    }>;
  };
}

export interface CueExtractResponse {
  no_message?: boolean;
  message?: string;
  ai_mode: "gemini" | "fallback";
  model_used: string;
  matched_parcel_id: number | null;
  draft: {
    entry_type: CueEntryType;
    entry_date: string;
    parcel_name: string;
    crop_name: string;
    treated_area_ha: number | null;
    product_name: string;
    mapa_reg_number: string;
    active_substance: string;
    pest_target: string;
    dose_value: number | null;
    dose_unit: string;
    broth_volume_l_ha: number | null;
    safety_days: number | null;
    fertilizer_type: string;
    n_pct: number | null;
    p_pct: number | null;
    k_pct: number | null;
    water_m3_ha: number | null;
    harvest_kg: number | null;
    harvest_destination: string;
    cost_eur: number | null;
    notes: string;
  } | null;
}

// ==============================================================================
// PLANING MENSUAL DE LABORES Y TRATAMIENTOS
// ==============================================================================

export type PlannedTaskKind = "labor" | "tratamiento" | "abonado" | "riego" | "cosecha";
export type PlannedTaskStatus = "pendiente" | "en_curso" | "hecha" | "cancelada";
export type PlanningSourceType = "planing" | "cuaderno" | "registro";

export interface PlannedTask {
  id: number;
  uid: string;
  source_type: PlanningSourceType;
  source_label: string;
  source_id: number;
  editable: boolean;
  pending_confirmation: boolean;
  campaign_year: number;
  month: number;
  planned_day: number | null;
  entry_date: string | null;
  task_kind: PlannedTaskKind;
  title: string;
  parcel_id: number | null;
  parcel_group_name: string | null;
  scope: "finca" | "todas";
  estimated_hours: number | null;
  amount_eur: number | null;
  tx_type: "ingreso" | "gasto" | null;
  product_or_detail: string | null;
  status: PlannedTaskStatus;
  completed_at: string | null;
  notes: string | null;
  created_at: string | null;
}

export interface PlanningMonthSummary {
  month: number;
  label: string;
  full_name: string;
  total: number;
  done: number;
  pending: number;
  labores: number;
  tratamientos: number;
  planned_count: number;
  incorporated_count: number;
  estimated_hours: number;
}

export interface PlanningOverviewResponse {
  campaign_year: number;
  available_years: number[];
  tasks: PlannedTask[];
  monthly_summary: PlanningMonthSummary[];
  totals: {
    total: number;
    done: number;
    pending: number;
    planned_count: number;
    incorporated_count: number;
    cuaderno_count: number;
    registro_count: number;
    estimated_hours: number;
  };
}

export interface ParcelActivitiesSummary {
  total: number;
  labores: number;
  tratamientos: number;
  abonados: number;
  riegos: number;
  cosechas: number;
  cuaderno_count: number;
  planing_count: number;
  registro_count: number;
  total_hours: number;
  total_cost_eur: number;
}

export interface ParcelActivitiesResponse {
  items: PlannedTask[];
  summary: ParcelActivitiesSummary;
}


