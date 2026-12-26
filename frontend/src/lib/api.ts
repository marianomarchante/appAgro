import type {
  AuthMeResponse,
  AuthUser,
  BaseSimulationResult,
  CategoryMeta,
  Company,
  CropStudyAnalyzeResponse,
  CropStudyHistoryItem,
  CueApplicator,
  CueConfig,
  CueEntry,
  CueEquipment,
  CueExtractResponse,
  CueOverviewResponse,
  DecisionParseResponse,
  FarmOverviewResponse,
  FarmProfile,
  HealthResponse,
  IngestResponse,
  MarketExplainResponse,
  MarketPriceResponse,
  MarketProductMeta,
  Parcel,
  ParcelActivitiesResponse,
  ParcelAgroProfileResponse,
  ParcelRainfallResponse,
  PlannedTask,
  PlannedTaskKind,
  PlannedTaskStatus,
  PlanningOverviewResponse,
  SigpacMunicipality,
  SigpacProvince,
  SigpacRecinto,
  SimulationExplainResponse,
  StudyCropMeta,
  Transaction,
  WeatherForecastResponse,
} from "@/types/agro";

const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL || "").replace(/\/$/, "");
const ACTIVE_COMPANY_STORAGE_KEY = "agro_admin_company_id";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function getStoredAdminCompanyId(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(ACTIVE_COMPANY_STORAGE_KEY);
}

export function setStoredAdminCompanyId(companyId: number | null): void {
  if (typeof window === "undefined") return;
  if (companyId === null) {
    window.localStorage.removeItem(ACTIVE_COMPANY_STORAGE_KEY);
  } else {
    window.localStorage.setItem(ACTIVE_COMPANY_STORAGE_KEY, String(companyId));
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers || {});
  const adminCid = getStoredAdminCompanyId();
  if (adminCid) {
    headers.set("X-Company-Id", adminCid);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: "include",
    cache: "no-store",
  });

  if (!res.ok) {
    let message = `Error ${res.status}`;
    try {
      const data = await res.json();
      if (typeof data?.detail === "string") {
        message = data.detail;
      } else if (Array.isArray(data?.detail)) {
        message = data.detail
          .map((d: { msg?: string }) => (d.msg || "").replace(/^Value error,\s*/i, ""))
          .filter(Boolean)
          .join(" ");
      }
    } catch {
      // ignorar cuerpo no JSON
    }
    if (
      res.status === 401 &&
      typeof window !== "undefined" &&
      !path.startsWith("/api/auth/login") &&
      !path.startsWith("/api/auth/setup") &&
      !path.startsWith("/api/auth/status")
    ) {
      window.dispatchEvent(new CustomEvent("agro:unauthorized"));
    }
    throw new ApiError(message, res.status);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return res.json() as Promise<T>;
}

export const api = {
  health: () => request<HealthResponse>("/api/health"),
  categories: () => request<CategoryMeta[]>("/api/categories"),

  // Autenticación y sesiones
  authStatus: () => request<{ needs_setup: boolean }>("/api/auth/status"),
  authSetup: (payload: {
    full_name: string;
    email: string;
    password: string;
    company_name: string;
    company_nif: string;
  }) =>
    request<{ user: AuthUser; active_company: Company }>("/api/auth/setup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  authLogin: (payload: { email: string; password: string }) =>
    request<{ user: AuthUser; active_company: Company | null }>("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  authLogout: () => request<{ message: string }>("/api/auth/logout", { method: "POST" }),
  authMe: () => request<AuthMeResponse>("/api/auth/me"),
  authChangePassword: (payload: { current_password: string; new_password: string }) =>
    request<{ message: string }>("/api/auth/change-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  // Administración: Empresas y Usuarios (solo admin)
  adminListCompanies: () => request<Company[]>("/api/admin/companies"),
  adminCreateCompany: (payload: {
    name: string;
    nif: string;
    address?: string;
    municipality?: string;
    province?: string;
    postal_code?: string;
    phone?: string;
    email?: string;
    is_active?: boolean;
    enable_crop_studies?: boolean;
    enable_decisions?: boolean;
    seed_demo?: boolean;
  }) =>
    request<Company>("/api/admin/companies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  adminUpdateCompany: (id: number, payload: Partial<Company>) =>
    request<Company>(`/api/admin/companies/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  adminDeleteCompany: (id: number) =>
    request<void>(`/api/admin/companies/${id}`, { method: "DELETE" }),

  adminListUsers: () => request<AuthUser[]>("/api/admin/users"),
  adminCreateUser: (payload: {
    email: string;
    full_name: string;
    password: string;
    role: "admin" | "user";
    company_id: number | null;
    is_active?: boolean;
  }) =>
    request<AuthUser>("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  adminUpdateUser: (
    id: number,
    payload: {
      email?: string;
      full_name?: string;
      password?: string;
      role?: "admin" | "user";
      company_id?: number | null;
      is_active?: boolean;
    }
  ) =>
    request<AuthUser>(`/api/admin/users/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  adminDeleteUser: (id: number) =>
    request<void>(`/api/admin/users/${id}`, { method: "DELETE" }),

  // Perfil económico y horas
  getProfile: () => request<FarmProfile>("/api/profile"),
  updateProfile: (payload: Partial<FarmProfile>) =>
    request<FarmProfile>("/api/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  // Soberanía de datos (exportar / borrar / demo)
  exportData: () => request<Record<string, unknown>>("/api/export"),
  clearAllData: () => request<{ message: string }>("/api/data", { method: "DELETE" }),
  resetDemo: () => request<{ message: string }>("/api/demo/reset", { method: "POST" }),

  // Parcelas
  listParcels: () => request<Parcel[]>("/api/parcels"),
  createParcel: (payload: {
    name: string;
    crop_type: string;
    hectares: number;
    irrigation_type: string;
    sigpac_ref?: string | null;
    sigpac_uso?: string | null;
    sigpac_slope_pct?: number | null;
    sigpac_irrigation_coef?: number | null;
    sigpac_geojson?: Record<string, unknown> | null;
    notes?: string;
  }) =>
    request<Parcel>("/api/parcels", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  updateParcel: (
    id: number,
    payload: {
      name?: string;
      crop_type?: string;
      hectares?: number;
      irrigation_type?: string;
      notes?: string | null;
    }
  ) =>
    request<Parcel>(`/api/parcels/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  renameParcelGroup: (parcel_ids: number[], new_name: string) =>
    request<{ updated: number; new_name: string; parcel_ids: number[] }>(
      "/api/parcels/rename-group",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parcel_ids, new_name }),
      }
    ),
  deleteParcel: (id: number) => request<void>(`/api/parcels/${id}`, { method: "DELETE" }),
  parcelActivities: (params: { parcel_ids?: number[]; parcel_group?: string }) => {
    const sp = new URLSearchParams();
    if (params.parcel_ids && params.parcel_ids.length > 0) {
      sp.set("parcel_ids", params.parcel_ids.join(","));
    }
    if (params.parcel_group) {
      sp.set("parcel_group", params.parcel_group);
    }
    const qs = sp.toString() ? `?${sp.toString()}` : "";
    return request<ParcelActivitiesResponse>(`/api/parcels/activities${qs}`);
  },

  // Movimientos y trazabilidad
  listTransactions: (params?: {
    status?: string;
    parcel_id?: number;
    category?: string;
    tx_type?: string;
    ids?: number[];
  }) => {
    const sp = new URLSearchParams();
    if (params?.status) sp.set("status", params.status);
    if (params?.parcel_id !== undefined) sp.set("parcel_id", String(params.parcel_id));
    if (params?.category) sp.set("category", params.category);
    if (params?.tx_type) sp.set("tx_type", params.tx_type);
    if (params?.ids && params.ids.length > 0) sp.set("ids", params.ids.join(","));
    const qs = sp.toString() ? `?${sp.toString()}` : "";
    return request<Transaction[]>(`/api/transactions${qs}`);
  },

  createTransaction: (payload: {
    tx_date: string;
    concept: string;
    tx_type: "ingreso" | "gasto";
    category: string;
    amount: number;
    parcel_id: number | null;
    status?: "pendiente" | "confirmado";
    source?: "manual" | "texto" | "audio" | "imagen" | "pdf" | "excel";
    is_estimated?: boolean;
    labor_hours?: number | null;
  }) =>
    request<Transaction>("/api/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  confirmTransaction: (
    id: number,
    payload: {
      tx_date?: string;
      concept?: string;
      tx_type?: "ingreso" | "gasto";
      category?: string;
      amount?: number;
      parcel_id?: number | null;
      is_estimated?: boolean;
      labor_hours?: number | null;
    }
  ) =>
    request<Transaction>(`/api/transactions/${id}/confirm`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  updateTransaction: (
    id: number,
    payload: {
      tx_date?: string;
      concept?: string;
      tx_type?: "ingreso" | "gasto";
      category?: string;
      amount?: number;
      parcel_id?: number | null;
      status?: "pendiente" | "confirmado";
      is_estimated?: boolean;
      labor_hours?: number | null;
    }
  ) =>
    request<Transaction>(`/api/transactions/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  deleteTransaction: (id: number) =>
    request<void>(`/api/transactions/${id}`, { method: "DELETE" }),

  // Ingesta multimodal
  ingestText: (text: string) =>
    request<IngestResponse>("/api/ingest/text", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    }),

  ingestAudio: (
    file: File | Blob,
    filename = "nota_voz.webm",
    hints?: {
      crop?: string | null;
      labor?: string | null;
      parcel_id?: number | null;
      parcel_name?: string | null;
      hours?: number | null;
    }
  ) => {
    const fd = new FormData();
    fd.append("file", file, filename);
    if (hints?.crop) fd.append("crop", hints.crop);
    if (hints?.labor) fd.append("labor", hints.labor);
    if (hints?.parcel_id !== undefined && hints?.parcel_id !== null) {
      fd.append("parcel_id", String(hints.parcel_id));
    }
    if (hints?.parcel_name) fd.append("parcel_name", hints.parcel_name);
    if (hints?.hours !== undefined && hints?.hours !== null && hints.hours > 0) {
      fd.append("hours", String(hints.hours));
    }
    return request<IngestResponse>("/api/ingest/audio", { method: "POST", body: fd });
  },

  ingestDocument: (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<IngestResponse>("/api/ingest/document", { method: "POST", body: fd });
  },

  ingestSpreadsheet: (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<IngestResponse>("/api/ingest/spreadsheet", { method: "POST", body: fd });
  },

  // Radiografía / Tu explotación
  getOverview: () => request<FarmOverviewResponse>("/api/overview"),

  // Decisión conversacional + 4 Simuladores
  parseDecision: (question: string) =>
    request<DecisionParseResponse>("/api/decisions/parse", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    }),

  simulateMechanize: (payload: Record<string, unknown>) =>
    request<BaseSimulationResult>("/api/simulations/mechanize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  simulateMachinery: (payload: Record<string, unknown>) =>
    request<BaseSimulationResult>("/api/simulations/machinery", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  simulateIrrigation: (payload: Record<string, unknown>) =>
    request<BaseSimulationResult>("/api/simulations/irrigation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  simulateCropChange: (payload: Record<string, unknown>) =>
    request<BaseSimulationResult>("/api/simulations/crop-change", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  explainSimulation: (payload: {
    simulator_type:
      | "mechanize_harvest"
      | "machinery_vs_rent"
      | "irrigation_investment"
      | "crop_change_or_expansion";
    inputs: Record<string, unknown>;
    results: unknown;
  }) =>
    request<SimulationExplainResponse>("/api/simulations/explain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  // Evolución de precios agrarios (Comisión Europea / Eurostat)
  listMarketProducts: () => request<MarketProductMeta[]>("/api/market/products"),
  getMarketPrices: (productKey: string, years = 10, refresh = false) =>
    request<MarketPriceResponse>(
      `/api/market/prices/${encodeURIComponent(productKey)}?years=${years}&refresh=${refresh ? "true" : "false"}`
    ),
  explainMarketPrices: (payload: {
    product_name: string;
    unit: string;
    stats: Record<string, unknown>;
    series: Array<Record<string, unknown>>;
  }) =>
    request<MarketExplainResponse>("/api/market/explain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  // Integración oficial SIGPAC (FEGA / MAPA)
  sigpacProvinces: () => request<SigpacProvince[]>("/api/sigpac/provinces"),
  sigpacMunicipalities: (provinceCode: number) =>
    request<SigpacMunicipality[]>(`/api/sigpac/municipalities/${provinceCode}`),
  sigpacLookup: (params: {
    provincia: number;
    municipio: number;
    poligono: number;
    parcela: number;
    recinto?: number;
  }) => {
    const sp = new URLSearchParams({
      provincia: String(params.provincia),
      municipio: String(params.municipio),
      poligono: String(params.poligono),
      parcela: String(params.parcela),
    });
    if (params.recinto !== undefined && params.recinto > 0) {
      sp.set("recinto", String(params.recinto));
    }
    return request<SigpacRecinto[]>(`/api/sigpac/lookup?${sp.toString()}`);
  },
  sigpacByPoint: (lat: number, lon: number) =>
    request<SigpacRecinto[]>(
      `/api/sigpac/point?lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lon))}`
    ),

  // Previsión meteorológica agrícola e histórico de lluvias por parcela (Open-Meteo)
  weatherForParcel: (parcelId: number) =>
    request<WeatherForecastResponse>(`/api/weather/parcel/${parcelId}`),
  weatherForFarm: () => request<WeatherForecastResponse>("/api/weather/farm"),
  rainfallForParcel: (parcelId: number, years = 10) =>
    request<ParcelRainfallResponse>(`/api/weather/parcel/${parcelId}/rainfall?years=${years}`),
  rainfallForFarm: (years = 10) =>
    request<ParcelRainfallResponse>(`/api/weather/farm/rainfall?years=${years}`),

  // Estudio de rentabilidad de cultivos por parcela (Clima + Suelo + Medios)
  cropStudyCatalog: () =>
    request<{
      crops: StudyCropMeta[];
      soil_textures: Array<{ code: string; label: string }>;
    }>("/api/crop-study/crops"),
  cropStudyParcelProfile: (params: {
    parcel_id?: number;
    municipality?: string;
    province?: string;
    lat?: number;
    lon?: number;
  }) => {
    const sp = new URLSearchParams();
    if (params.parcel_id) sp.set("parcel_id", String(params.parcel_id));
    if (params.municipality) sp.set("municipality", params.municipality);
    if (params.province) sp.set("province", params.province);
    if (params.lat !== undefined) sp.set("lat", String(params.lat));
    if (params.lon !== undefined) sp.set("lon", String(params.lon));
    const qs = sp.toString();
    return request<ParcelAgroProfileResponse>(
      `/api/crop-study/parcel-profile${qs ? `?${qs}` : ""}`
    );
  },
  cropStudyAnalyze: (payload: Record<string, unknown>) =>
    request<CropStudyAnalyzeResponse>("/api/crop-study/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  cropStudyExplain: (payload: {
    parcel_summary: Record<string, unknown>;
    focused_crop: unknown;
    top_recommendations: unknown[];
  }) =>
    request<SimulationExplainResponse>("/api/crop-study/explain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  cropStudyHistory: () => request<CropStudyHistoryItem[]>("/api/crop-study/history"),

  // Cuaderno Digital de Explotación Agrícola (CUE · Nivel 1 SIEX)
  cueOverview: (campaignYear?: number) =>
    request<CueOverviewResponse>(
      campaignYear ? `/api/cue/overview?campaign_year=${campaignYear}` : "/api/cue/overview"
    ),
  cueUpdateConfig: (payload: {
    rea_code?: string | null;
    campaign_year: number;
    advisor_name?: string | null;
    advisor_ropo?: string | null;
    integrated_pest_mgmt: boolean;
  }) =>
    request<CueConfig>("/api/cue/config", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  cueCreateApplicator: (payload: Record<string, unknown>) =>
    request<CueApplicator>("/api/cue/applicators", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  cueDeleteApplicator: (id: number) =>
    request<void>(`/api/cue/applicators/${id}`, { method: "DELETE" }),
  cueCreateEquipment: (payload: Record<string, unknown>) =>
    request<CueEquipment>("/api/cue/equipments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  cueDeleteEquipment: (id: number) =>
    request<void>(`/api/cue/equipments/${id}`, { method: "DELETE" }),
  cueCreateEntry: (payload: Record<string, unknown>) =>
    request<CueEntry>("/api/cue/entries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  cueDeleteEntry: (id: number) =>
    request<void>(`/api/cue/entries/${id}`, { method: "DELETE" }),
  cueExtractText: (text: string) =>
    request<CueExtractResponse>("/api/cue/extract/text", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    }),
  cueExtractMedia: (file: File, caption = "") => {
    const fd = new FormData();
    fd.append("file", file);
    if (caption) fd.append("caption", caption);
    return request<CueExtractResponse>("/api/cue/extract/media", {
      method: "POST",
      body: fd,
    });
  },
  cueDownloadExport: async (format: "json" | "csv", campaignYear?: number): Promise<void> => {
    const headers = new Headers();
    const adminCid = getStoredAdminCompanyId();
    if (adminCid) headers.set("X-Company-Id", adminCid);
    const qs = campaignYear ? `?campaign_year=${campaignYear}` : "";
    const res = await fetch(`${API_BASE}/api/cue/export/${format}${qs}`, {
      headers,
      credentials: "include",
    });
    if (!res.ok) throw new Error(`No se pudo descargar el archivo (${res.status})`);
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `CUE_${campaignYear || new Date().getFullYear()}.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },

  // Planing mensual de labores y tratamientos
  planningOverview: (params?: {
    year?: number;
    parcel_group?: string;
    include_global?: boolean;
    task_kind?: string;
    source_filter?: string;
  }) => {
    const sp = new URLSearchParams();
    if (params?.year) sp.set("year", String(params.year));
    if (params?.parcel_group) sp.set("parcel_group", params.parcel_group);
    if (params?.include_global !== undefined) {
      sp.set("include_global", params.include_global ? "true" : "false");
    }
    if (params?.task_kind && params.task_kind !== "todos") {
      sp.set("task_kind", params.task_kind);
    }
    if (params?.source_filter && params.source_filter !== "todos") {
      sp.set("source_filter", params.source_filter);
    }
    const qs = sp.toString() ? `?${sp.toString()}` : "";
    return request<PlanningOverviewResponse>(`/api/planning${qs}`);
  },
  planningCreate: (payload: {
    campaign_year: number;
    month: number;
    planned_day?: number | null;
    task_kind: PlannedTaskKind;
    title: string;
    parcel_id?: number | null;
    parcel_group_name?: string | null;
    estimated_hours?: number | null;
    product_or_detail?: string | null;
    status?: PlannedTaskStatus;
    notes?: string | null;
  }) =>
    request<PlannedTask>("/api/planning", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  planningUpdate: (
    id: number,
    payload: {
      campaign_year?: number;
      month?: number;
      planned_day?: number | null;
      task_kind?: PlannedTaskKind;
      title?: string;
      parcel_id?: number | null;
      parcel_group_name?: string | null;
      clear_parcel?: boolean;
      estimated_hours?: number | null;
      product_or_detail?: string | null;
      status?: PlannedTaskStatus;
      notes?: string | null;
    }
  ) =>
    request<PlannedTask>(`/api/planning/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  planningDelete: (id: number) =>
    request<void>(`/api/planning/${id}`, { method: "DELETE" }),
  planningSuggest: (payload: { campaign_year: number; parcel_group_name?: string | null }) =>
    request<{ created: number; campaign_year: number; message: string }>("/api/planning/suggest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
};
