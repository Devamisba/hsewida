import { auth } from '@/lib/auth';

// API Base URL from dynamic hostname (supports reverse proxy Nginx on production domain, localhost, and mobile LAN access)
export const API_BASE_URL = (() => {
  if (typeof window !== 'undefined' && window.location) {
    const isDev = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    const isVitePort = window.location.port === '5173' || window.location.port === '3000';
    if (isDev && isVitePort) {
      return `${window.location.protocol}//${window.location.hostname}:8000/api/v1`;
    }
    // Production on hse.widatra.com (always calls same origin /api/v1 - 100% CORS-free)
    if (!isDev) {
      return `${window.location.origin}/api/v1`;
    }
  }
  if ((import.meta as any).env?.VITE_API_BASE_URL) {
    return (import.meta as any).env.VITE_API_BASE_URL;
  }
  return 'http://localhost:8000/api/v1';
})();

// Helper for authenticated fetch
export async function apiRequest<T = any>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = auth.getToken();
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers: Record<string, string> = {
    'Accept': 'application/json',
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };

  try {
    const res = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers,
    });

    const data = await res.json();
    if (!res.ok) {
      if (res.status === 401 && !endpoint.includes('/auth/login')) {
        auth.clearSession();
        if (window.location.pathname !== '/login') {
          window.location.href = '/login';
        }
      }
      throw new Error(data.message || 'Request failed with status ' + res.status);
    }
    return data;
  } catch (err: any) {
    console.warn(`[API] Call to ${endpoint} failed, falling back if available:`, err.message);
    throw err;
  }
}

// Unified API Service for frontend components
export const api = {
  // 1. Auth API
  login: async (email: string, password: string) => {
    return apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  logout: async () => {
    try {
      return await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      return { success: true };
    }
  },

  getCurrentUser: async () => {
    return apiRequest('/auth/me');
  },

  updateProfile: async (payload: any) => {
    return apiRequest('/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  // 2. Work Permits
  submitWorkPermit: async (payload: any) => {
    return await apiRequest('/permits', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getMyRequests: async () => {
    return apiRequest('/permits/my-requests');
  },

  getReviewQueue: async (tab?: string) => {
    const query = tab ? `?tab=${encodeURIComponent(tab)}` : '';
    return apiRequest(`/permits/review-queue${query}`);
  },

  getHistory: async () => {
    return apiRequest('/permits/history');
  },

  getPermitHistory: async () => {
    return apiRequest('/permits/history');
  },

  getPermitDetail: async (id: string | number) => {
    return apiRequest(`/permits/${id}`);
  },

  getEligibleExtensions: async () => {
    return apiRequest('/permits/eligible-extensions');
  },

  checkExtendEligibility: async (id: string | number) => {
    return apiRequest(`/permits/${id}/extend`);
  },

  approvePermit: async (id: string | number, note?: string, safetyOfficerId?: number) => {
    const payload: Record<string, any> = {};
    if (note !== undefined) payload.note = note;
    if (safetyOfficerId !== undefined) payload.safety_officer_id = safetyOfficerId;
    return apiRequest(`/permits/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  rejectPermit: async (id: string | number, rejectReason: string) => {
    return apiRequest(`/permits/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reject_reason: rejectReason }),
    });
  },

  closePermit: async (id: string | number, payload?: any) => {
    return apiRequest(`/permits/${id}/close`, {
      method: 'POST',
      body: JSON.stringify(payload || { housekeeping_clean: true, tools_cleared: true }),
    });
  },

  verifyQrToken: async (token: string) => {
    return apiRequest(`/permits/verify/${token}`);
  },

  // 3. User Management (CRUD)
  getUsers: async (params?: { role?: string; search?: string }) => {
    const searchParams = new URLSearchParams();
    if (params?.role) searchParams.append('role', params.role);
    if (params?.search) searchParams.append('search', params.search);
    const qs = searchParams.toString();
    return apiRequest(`/master/users${qs ? '?' + qs : ''}`);
  },

  createUser: async (payload: any) => {
    return apiRequest('/master/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateUser: async (id: number | string, payload: any) => {
    return apiRequest(`/master/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  resetUserPassword: async (id: number | string, newPassword: string) => {
    return apiRequest(`/master/users/${id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ new_password: newPassword }),
    });
  },

  deleteUser: async (id: number | string) => {
    return apiRequest(`/master/users/${id}`, {
      method: 'DELETE',
    });
  },

  // 4. Roles & Permissions (Dynamic RBAC)
  getRoles: async () => {
    return apiRequest('/master/roles');
  },

  createRole: async (payload: any) => {
    return apiRequest('/master/roles', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateRole: async (id: number | string, payload: any) => {
    return apiRequest(`/master/roles/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteRole: async (id: number | string) => {
    return apiRequest(`/master/roles/${id}`, {
      method: 'DELETE',
    });
  },

  getPermissions: async () => {
    return apiRequest('/master/permissions');
  },

  updateRolePermissions: async (roleId: number | string, permissionIds: number[]) => {
    return apiRequest(`/master/roles/${roleId}/permissions`, {
      method: 'PUT',
      body: JSON.stringify({ permission_ids: permissionIds }),
    });
  },

  // 5. Permit Types
  getPermitTypes: async () => {
    return apiRequest('/master/permit-types');
  },

  createPermitType: async (payload: any) => {
    return apiRequest('/master/permit-types', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updatePermitType: async (id: number | string, payload: any) => {
    return apiRequest(`/master/permit-types/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  updatePermitTypePpes: async (id: number | string, ppeIds: number[]) => {
    return apiRequest(`/master/permit-types/${id}/ppes`, {
      method: 'PUT',
      body: JSON.stringify({ ppe_ids: ppeIds }),
    });
  },

  deletePermitType: async (id: number | string) => {
    return apiRequest(`/master/permit-types/${id}`, {
      method: 'DELETE',
    });
  },

  // 6. PPE Options
  getPpeOptions: async () => {
    return apiRequest('/master/ppe-options');
  },

  createPpeOption: async (payload: any) => {
    return apiRequest('/master/ppe-options', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updatePpeOption: async (id: number | string, payload: any) => {
    return apiRequest(`/master/ppe-options/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deletePpeOption: async (id: number | string) => {
    return apiRequest(`/master/ppe-options/${id}`, {
      method: 'DELETE',
    });
  },

  // 6b. Facility Checklist Templates (Master Data Parameter K3)
  getChecklistTemplates: async (category?: string) => {
    const query = category && category !== 'all' ? `?category=${encodeURIComponent(category)}` : '';
    return apiRequest(`/master/checklists${query}`);
  },

  getCategoryChecklistsPublic: async (category: string) => {
    return apiRequest(`/monitoring/checklists/${encodeURIComponent(category)}`);
  },

  createChecklistTemplate: async (payload: any) => {
    return apiRequest('/master/checklists', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateChecklistTemplate: async (id: number | string, payload: any) => {
    return apiRequest(`/master/checklists/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteChecklistTemplate: async (id: number | string) => {
    return apiRequest(`/master/checklists/${id}`, {
      method: 'DELETE',
    });
  },

  reorderChecklistTemplates: async (items: { id: number; sort_order: number }[]) => {
    return apiRequest('/master/checklists/reorder', {
      method: 'POST',
      body: JSON.stringify({ items }),
    });
  },

  // 7. Locations
  getLocations: async () => {
    return apiRequest('/master/locations');
  },

  createLocation: async (payload: any) => {
    return apiRequest('/master/locations', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateLocation: async (id: number | string, payload: any) => {
    return apiRequest(`/master/locations/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteLocation: async (id: number | string) => {
    return apiRequest(`/master/locations/${id}`, {
      method: 'DELETE',
    });
  },

  // 7b. Area Zones (Zona Kawasan)
  getAreaZones: async (params?: { active_only?: boolean }) => {
    const query = params?.active_only ? '?active_only=1' : '';
    return apiRequest(`/master/area-zones${query}`);
  },

  createAreaZone: async (payload: { name: string; description?: string; is_active?: boolean }) => {
    return apiRequest('/master/area-zones', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateAreaZone: async (id: number | string, payload: { name?: string; description?: string; is_active?: boolean }) => {
    return apiRequest(`/master/area-zones/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteAreaZone: async (id: number | string) => {
    return apiRequest(`/master/area-zones/${id}`, {
      method: 'DELETE',
    });
  },

  // 7c. Facility Locations (Lokasi Khusus Fasilitas K3)
  getFacilityLocations: async (params?: { active_only?: boolean }) => {
    const query = params?.active_only ? '?active_only=1' : '';
    return apiRequest(`/master/facility-locations${query}`);
  },

  createFacilityLocation: async (payload: { name: string; description?: string; is_active?: boolean }) => {
    return apiRequest('/master/facility-locations', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateFacilityLocation: async (id: number | string, payload: { name?: string; description?: string; is_active?: boolean }) => {
    return apiRequest(`/master/facility-locations/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteFacilityLocation: async (id: number | string) => {
    return apiRequest(`/master/facility-locations/${id}`, {
      method: 'DELETE',
    });
  },

  // 8. Vendors
  getVendors: async () => {
    return apiRequest('/vendors');
  },

  createVendor: async (payload: any) => {
    return apiRequest('/vendors', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateVendor: async (id: number | string, payload: any) => {
    return apiRequest(`/vendors/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteVendor: async (id: number | string) => {
    return apiRequest(`/vendors/${id}`, {
      method: 'DELETE',
    });
  },

  getSafetyOfficers: async (activeOnly?: boolean) => {
    return apiRequest(`/master/safety-officers${activeOnly ? '?active_only=1' : ''}`);
  },

  createSafetyOfficer: async (payload: { name: string; phone_number?: string; is_active?: boolean }) => {
    return apiRequest('/master/safety-officers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateSafetyOfficer: async (id: number | string, payload: { name?: string; phone_number?: string; is_active?: boolean }) => {
    return apiRequest(`/master/safety-officers/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteSafetyOfficer: async (id: number | string) => {
    return apiRequest(`/master/safety-officers/${id}`, {
      method: 'DELETE',
    });
  },

  // 9. Workflow Stages
  getWorkflowStages: async () => {
    return apiRequest('/master/workflow-stages');
  },

  // 9b. System & Policy Settings (Permit Policy Rules)
  getSettings: async (group?: string) => {
    return apiRequest(`/master/settings${group ? '?group=' + group : ''}`);
  },

  updateSettings: async (settings: Array<{ key: string; value: any }>) => {
    return apiRequest('/master/settings', {
      method: 'PUT',
      body: JSON.stringify({ settings }),
    });
  },

  uploadLoginImage: async (file: File) => {
    const fd = new FormData();
    fd.append('image', file);
    return apiRequest('/master/upload-login-image', {
      method: 'POST',
      body: fd,
    });
  },

  resetLoginImage: async () => {
    return apiRequest('/master/reset-login-image', {
      method: 'POST',
    });
  },

  uploadCompanyLogo: async (file: File) => {
    const fd = new FormData();
    fd.append('image', file);
    return apiRequest('/master/upload-company-logo', {
      method: 'POST',
      body: fd,
    });
  },

  resetCompanyLogo: async () => {
    return apiRequest('/master/reset-company-logo', {
      method: 'POST',
    });
  },

  // 10. Monitoring & K3
  getFacilities: async (category?: string, tipe_item?: string, search?: string, area_zone?: string, month?: string, check_month_status?: string) => {
    const params = new URLSearchParams();
    if (category) params.append('category', category);
    if (tipe_item) params.append('tipe_item', tipe_item);
    if (search) params.append('search', search);
    if (area_zone) params.append('area_zone', area_zone);
    if (month) params.append('month', month);
    if (check_month_status) params.append('check_month_status', check_month_status);
    const qs = params.toString();
    return apiRequest(`/monitoring/facilities${qs ? '?' + qs : ''}`);
  },

  getFacilityInspections: async (id: number | string) => {
    return apiRequest(`/monitoring/facilities/${id}/inspections`);
  },

  getAllInspections: async (params?: {
    category?: string;
    area_zone?: string;
    check_status?: string;
    verification_status?: string;
    result_status?: string;
    date_range?: string;
    search?: string;
    sort_by?: string;
    page?: number;
    per_page?: number;
    month?: string;
    active_only?: boolean;
  }) => {
    const q = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([key, val]) => {
        if (val !== undefined && val !== null && val !== 'ALL' && val !== 'all' && val !== '') {
          q.append(key, String(val));
        }
      });
    }
    const qs = q.toString();
    return apiRequest(`/monitoring/inspections${qs ? '?' + qs : ''}`);
  },

  getAparByScanCode: async (code: string) => {
    return apiRequest(`/monitoring/scan/${encodeURIComponent(code)}`);
  },

  submitPetugasInspection: async (code: string, payload: {
    inspector_name: string;
    notes: string;
    tbg: boolean;
    slg: boolean;
    nozz: boolean;
    sgl: boolean;
    lev: boolean;
    foto_bukti?: string;
  }) => {
    return apiRequest(`/monitoring/scan/${encodeURIComponent(code)}/petugas`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  submitPicVerification: async (code: string, payload: {
    pic_name: string;
    verification_status: 'VERIFIED' | 'REVISE' | 'REFILL_REQUESTED';
    verification_notes?: string | null;
    pic_plant_geofence_valid?: boolean;
    pic_latitude?: number | null;
    pic_longitude?: number | null;
  }) => {
    return apiRequest(`/monitoring/scan/${encodeURIComponent(code)}/pic`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getRefillSummary: async () => {
    return apiRequest('/monitoring/refill-summary');
  },

  getFacilityByQrId: async (qrCodeId: string) => {
    return apiRequest(`/monitoring/facilities/by-qr/${encodeURIComponent(qrCodeId)}`);
  },

  recordRefill: async (facilityId: number | string, payload: any) => {
    return apiRequest(`/monitoring/facilities/${facilityId}/refill`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getAlertsSummary: async () => {
    return apiRequest('/monitoring/alerts-summary');
  },

  createFacility: async (payload: any) => {
    return apiRequest('/monitoring/facilities', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  importFacilities: async (facilities: any[]) => {
    return apiRequest('/monitoring/import-facilities', {
      method: 'POST',
      body: JSON.stringify({ facilities }),
    });
  },

  updateFacility: async (id: number | string, payload: any) => {
    return apiRequest(`/monitoring/facilities/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteFacility: async (id: number | string) => {
    return apiRequest(`/monitoring/facilities/${id}`, {
      method: 'DELETE',
    });
  },

  updateFacilityCoordinates: async (id: number | string, payload: {
    latitude: number;
    longitude: number;
    area_zone?: string;
    relocation_reason?: string;
  }) => {
    return apiRequest(`/monitoring/facilities/${id}/coordinates`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  getRelocationHistories: async (params?: { facility_id?: number | string; category?: string; search?: string }) => {
    const queryParams = new URLSearchParams();
    if (params?.facility_id !== undefined) queryParams.append('facility_id', String(params.facility_id));
    if (params?.category && params.category !== 'all') queryParams.append('category', params.category);
    if (params?.search) queryParams.append('search', params.search);
    const qs = queryParams.toString();
    return apiRequest(`/monitoring/relocation-histories${qs ? `?${qs}` : ''}`);
  },

  submitInspection: async (payload: any) => {
    return apiRequest('/monitoring/inspections', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  submitCapa: async (payload: any) => {
    return apiRequest('/monitoring/capa', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Audit Report Approval Workflow
  getAuditReports: async (params?: { month?: string; category?: string; area_zone?: string; status?: string }) => {
    const q = new URLSearchParams();
    if (params?.month) q.append('month', params.month);
    if (params?.category && params.category !== 'all') q.append('category', params.category);
    if (params?.area_zone && params.area_zone !== 'ALL') q.append('area_zone', params.area_zone);
    if (params?.status && params.status !== 'ALL') q.append('status', params.status);
    const qs = q.toString();
    return apiRequest(`/monitoring/audit-reports${qs ? `?${qs}` : ''}`);
  },

  lookupAuditReport: async (params: {
    month: string;
    category: string;
    area_zone: string;
    check_status?: string;
    result_status?: string;
    tipe_item?: string;
    status_k3?: string;
    date_range?: string;
    search?: string;
  }) => {
    const q = new URLSearchParams({
      month: params.month,
      category: params.category || 'all',
      area_zone: params.area_zone || 'ALL',
    });
    if (params.check_status && params.check_status !== 'ALL') q.append('check_status', params.check_status);
    if (params.result_status && params.result_status !== 'ALL') q.append('result_status', params.result_status);
    if (params.tipe_item && params.tipe_item !== 'ALL') q.append('tipe_item', params.tipe_item);
    if (params.status_k3 && params.status_k3 !== 'ALL') q.append('status_k3', params.status_k3);
    if (params.date_range && params.date_range !== 'all') q.append('date_range', params.date_range);
    if (params.search && params.search.trim()) q.append('search', params.search.trim());
    return apiRequest(`/monitoring/audit-reports/lookup?${q.toString()}`);
  },

  getAuditReportDetail: async (id: number | string) => {
    return apiRequest(`/monitoring/audit-reports/${id}`);
  },

  submitAuditReport: async (payload: {
    report_month: string;
    category: string;
    area_zone: string;
    notes?: string;
    check_status?: string;
    result_status?: string;
    tipe_item?: string;
    status_k3?: string;
    date_range?: string;
    search?: string;
  }) => {
    return apiRequest('/monitoring/audit-reports/submit', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  approveAuditReport: async (id: number | string, notes?: string) => {
    return apiRequest(`/monitoring/audit-reports/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify({ notes: notes || undefined }),
    });
  },

  rejectAuditReport: async (id: number | string, reject_reason: string) => {
    return apiRequest(`/monitoring/audit-reports/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reject_reason }),
    });
  },

  closeCapa: async (id: number | string, notes?: string) => {
    return apiRequest(`/monitoring/capa/${id}/close`, {
      method: 'PUT',
      body: JSON.stringify({ close_notes: notes }),
    });
  },

  getSpiMetrics: async () => {
    return apiRequest('/monitoring/spi-metrics');
  },

  // 11. Real Role Dashboards
  getContractorDashboard: async (params?: { period?: string }) => {
    const query = params?.period ? `?period=${encodeURIComponent(params.period)}` : '';
    return apiRequest(`/dashboard/contractor${query}`);
  },

  getHseDashboard: async () => {
    return apiRequest('/dashboard/hse');
  },

  getGaDashboard: async (params?: { period?: string }) => {
    const query = params?.period ? `?period=${encodeURIComponent(params.period)}` : '';
    return apiRequest(`/dashboard/ga${query}`);
  },

  // 12. System Activity / Audit Logs (Admin & RBAC)
  getActivityLogs: async (params?: {
    module?: string;
    action?: string;
    user_id?: string;
    date_from?: string;
    date_to?: string;
    search?: string;
    page?: number;
    per_page?: number;
  }) => {
    const q = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '' && v !== 'all') {
          q.append(k, String(v));
        }
      });
    }
    const qs = q.toString();
    return apiRequest(`/audit-logs${qs ? '?' + qs : ''}`);
  },
};

export interface ConsumableCycle {
  id?: number;
  facility_id?: number;
  expired_at: string;
  threshold_warning_hari: number;
  status_exp?: string;
  terakhir_refill_at?: string;
}

export interface ConditionSchedule {
  id?: number;
  facility_id?: number;
  interval_pemeriksaan_hari: number;
  terakhir_diperiksa_at?: string;
  jadwal_berikutnya_at?: string;
  status_kondisi_terakhir?: string;
}

export interface SafetyFacility {
  id: number;
  code: string;
  qr_code_id?: string;
  nama_item?: string;
  name?: string;
  category: string;
  tipe_item: 'CONSUMABLE' | 'KONDISI';
  area_zone?: string;
  facility_location_id?: number | null;
  facility_location?: { id: number; name: string } | null;
  location: any;
  latitude?: number | null;
  longitude?: number | null;
  specifications?: any;
  status: string;
  calculated_status?: string;
  days_until_expired?: number | null;
  expiry_tier?: string;
  is_overdue?: boolean;
  is_checked_this_month?: boolean;
  needs_refill_queue?: boolean;
  refill_reasons?: string[];
  failed_checklist_items?: {
    id?: string | null;
    code?: string | null;
    label: string;
    jawaban: string;
    damage_description?: string | null;
  }[];
  latest_inspection_notes?: string | null;
  last_inspected_at?: string;
  consumable_cycle?: ConsumableCycle;
  condition_schedule?: ConditionSchedule;
  refill_histories?: any[];
  inspections?: any[];
  latest_inspection?: any;
}

export interface FacilityAuditReport {
  id: number;
  report_code?: string;
  report_month: string;
  category: string;
  category_label?: string;
  area_zone: string;
  filter_key?: string;
  filter_scope?: {
    check_status?: string;
    result_status?: string;
    tipe_item?: string;
    status_k3?: string;
    date_range?: string;
    search?: string;
  } | null;
  filter_summary?: string;
  submitted_by_role?: string;
  submitted_by_safety_officer?: boolean;
  status: 'PENDING_SAFETY_OFFICER' | 'PENDING_HSE_HEAD' | 'APPROVED' | 'REJECTED';
  snapshot_data?: any[];
  summary_stats?: {
    total_units: number;
    checked: number;
    unchecked: number;
    passed: number;
    findings: number;
  };
  submitted_by?: number | null;
  submitted_by_name?: string | null;
  submitted_at?: string | null;
  submit_notes?: string | null;
  safety_officer_id?: number | null;
  safety_officer_name?: string | null;
  safety_officer_approved_at?: string | null;
  safety_officer_notes?: string | null;
  section_head_id?: number | null;
  section_head_name?: string | null;
  section_head_approved_at?: string | null;
  section_head_notes?: string | null;
  rejected_by?: number | null;
  rejected_by_name?: string | null;
  rejected_stage?: string | null;
  rejected_at?: string | null;
  reject_reason?: string | null;
  created_at?: string;
}

export interface FacilityRelocationHistory {
  id: number;
  facility_id: number;
  user_id?: number | null;
  moved_by_name?: string | null;
  from_location_name?: string | null;
  to_location_name?: string | null;
  from_area_zone?: string | null;
  to_area_zone?: string | null;
  from_latitude?: number | null;
  from_longitude?: number | null;
  to_latitude?: number | null;
  to_longitude?: number | null;
  reason?: string | null;
  moved_at: string;
  facility?: SafetyFacility | null;
  user?: { id: number; name: string } | null;
}

export interface AlertsSummary {
  consumable: {
    total: number;
    aman: number;
    h_1tahun?: number;
    h_6bulan?: number;
    h_3bulan?: number;
    h_5bulan?: number;
    h_1bulan?: number;
    h30: number;
    kadaluarsa: number;
  };
  kondisi: {
    total: number;
    baik: number;
    perhatian: number;
    perlu_perhatian?: number;
    rusak: number;
    terlewat: number;
    jadwal_terlewat?: number;
  };
  alerts: any[];
}

export interface ActivityLogItem {
  id: number;
  user_id?: number | null;
  actor_name: string;
  actor_role?: string | null;
  module: string;
  action: string;
  target_type?: string | null;
  target_id?: number | null;
  target_label?: string | null;
  description: string;
  ip_address?: string | null;
  created_at: string;
}

