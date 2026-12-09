// Tab-isolated Auth Storage (Strictly scoped per tab/browser session)
// Ensures users must log in upon visiting the site, prevents cross-tab session leakage,
// and prevents persistent ghost sessions (such as auto-logging into previously tested roles).

const TOKEN_KEY = 'authToken';
const ROLE_KEY = 'userRole';
const USER_KEY = 'userData';

// Actively purge any legacy persistent localStorage auth keys from browser
// to prevent stale auto-login from previous test sessions
function purgeLegacyLocalStorage() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(ROLE_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem('hse_auth_token');
    localStorage.removeItem('hse_user_role');
    localStorage.removeItem('hse_user_data');
  } catch {}
}

// Run cleanup immediately on load
purgeLegacyLocalStorage();

const LEGACY_PERMISSION_EXPANSION: Record<string, string[]> = {
  'permits.create': ['permits.request.view', 'permits.request.create', 'permits.request.edit', 'workers.data.view', 'workers.data.create', 'workers.data.edit', 'workers.data.delete'],
  'permits.view_own': ['dashboard.permits.view', 'permits.own.view', 'permits.own.manage', 'permits.history.view', 'workers.data.view'],
  'permits.view_all': ['dashboard.permits.view', 'dashboard.monitoring.view', 'permits.history.view', 'permits.history.manage', 'workers.data.view'],
  'permits.review_pic': ['review.pic.view', 'review.pic.approve'],
  'permits.review_hse': ['review.hse.view', 'review.hse.approve', 'review.close.manage'],
  'permits.review_ga_dept': ['review.ga_dept.view', 'review.ga_dept.approve'],
  'permits.review_ga_div': ['review.ga_div.view', 'review.ga_div.approve'],
  'permits.verify_qr': ['permits.qr.view'],
  'documents.upload': ['workers.docs.view', 'workers.docs.create'],
  'documents.verify': ['workers.docs.view', 'workers.docs.approve', 'workers.docs.manage'],
  'monitoring.view': ['dashboard.k3_summary.view', 'monitoring.facilities.view', 'monitoring.inspections.view', 'monitoring.capa.view', 'monitoring.gis.view'],
  'inspections.create': ['monitoring.inspections.view', 'monitoring.inspections.create', 'monitoring.inspections.approve'],
  'capa.manage': ['monitoring.capa.view', 'monitoring.capa.create', 'monitoring.capa.approve', 'monitoring.capa.manage'],
  'master.vendors': ['master.loc_vendor.view', 'master.loc_vendor.create', 'master.loc_vendor.edit', 'master.loc_vendor.delete'],
  'master.locations': ['master.loc_vendor.view', 'master.loc_vendor.create', 'master.loc_vendor.edit', 'master.loc_vendor.delete'],
  'master.permit_options': ['master.permit_types.view', 'master.permit_types.create', 'master.permit_types.edit', 'master.permit_types.delete', 'master.permit_types.manage', 'master.ppe.view', 'master.ppe.create', 'master.ppe.edit', 'master.ppe.delete'],
  'master.roles': ['rbac.users.view', 'rbac.users.create', 'rbac.users.edit', 'rbac.users.delete', 'rbac.users.manage', 'rbac.roles.view', 'rbac.roles.create', 'rbac.roles.edit', 'rbac.roles.delete', 'rbac.roles.manage'],
};

export const auth = {
  getToken(): string | null {
    if (typeof window === 'undefined') return null;
    return sessionStorage.getItem(TOKEN_KEY);
  },

  getRole(): string | null {
    if (typeof window === 'undefined') return null;
    return sessionStorage.getItem(ROLE_KEY);
  },

  getUser(): any {
    if (typeof window === 'undefined') return null;
    try {
      const raw = sessionStorage.getItem(USER_KEY);
      if (!raw) return null;
      const user = JSON.parse(raw);
      if (user?.role) {
        if (user.role.code === 'ga_dept_head' || user.role.name === 'Head Dept HRD&GA' || user.role.name === 'Dept Head HRD&GA' || user.role.name === 'HRD&GA Dept Head') {
          user.role.name = 'HRD & GA Dept Head';
        } else if (user.role.code === 'ga_div_head' || user.role.name === 'Head Division HRD&GA' || user.role.name === 'HRD&GA Division Head') {
          user.role.name = 'HRD & GA Division Head';
        } else if (user.role.code === 'hse' || user.role.name === 'Tim K3 / HSE Officer' || user.role.name === 'HSE Officer') {
          user.role.name = 'Safety Officer';
        }
      }
      if (user?.name && ['Tim K3 / HSE', 'Tim K3', 'Tim K3 / HSE Lapangan'].includes(user.name)) {
        user.name = 'Ahli K3 Umum';
      }
      return user;
    } catch {
      return null;
    }
  },

  setSession(token: string, user: any) {
    if (typeof window === 'undefined') return;
    if (user?.role) {
      if (user.role.code === 'ga_dept_head' || user.role.name === 'Head Dept HRD&GA' || user.role.name === 'Dept Head HRD&GA' || user.role.name === 'HRD&GA Dept Head') {
        user.role.name = 'HRD & GA Dept Head';
      } else if (user.role.code === 'ga_div_head' || user.role.name === 'Head Division HRD&GA' || user.role.name === 'HRD&GA Division Head') {
        user.role.name = 'HRD & GA Division Head';
      } else if (user.role.code === 'hse' || user.role.name === 'Tim K3 / HSE Officer' || user.role.name === 'HSE Officer') {
        user.role.name = 'Safety Officer';
      }
    }
    if (user?.name && ['Tim K3 / HSE', 'Tim K3', 'Tim K3 / HSE Lapangan'].includes(user.name)) {
      user.name = 'Ahli K3 Umum';
    }
    const roleCode = user?.role?.code || (typeof user?.role === 'string' ? user.role : 'admin');
    
    // Save strictly to sessionStorage for the active session
    sessionStorage.setItem(TOKEN_KEY, token);
    sessionStorage.setItem(ROLE_KEY, roleCode);
    sessionStorage.setItem(USER_KEY, JSON.stringify(user));

    // Ensure localStorage never keeps residual auth keys
    purgeLegacyLocalStorage();

    window.dispatchEvent(new CustomEvent('auth:user-updated', { detail: user }));
  },

  setUser(user: any) {
    if (typeof window === 'undefined') return;
    if (user?.role) {
      if (user.role.code === 'ga_dept_head' || user.role.name === 'Head Dept HRD&GA' || user.role.name === 'Dept Head HRD&GA' || user.role.name === 'HRD&GA Dept Head') {
        user.role.name = 'HRD & GA Dept Head';
      } else if (user.role.code === 'ga_div_head' || user.role.name === 'Head Division HRD&GA' || user.role.name === 'HRD&GA Division Head') {
        user.role.name = 'HRD & GA Division Head';
      } else if (user.role.code === 'hse' || user.role.name === 'Tim K3 / HSE Officer' || user.role.name === 'HSE Officer') {
        user.role.name = 'Safety Officer';
      }
    }
    if (user?.name && ['Tim K3 / HSE', 'Tim K3', 'Tim K3 / HSE Lapangan'].includes(user.name)) {
      user.name = 'Ahli K3 Umum';
    }

    const userStr = JSON.stringify(user);
    if (user?.role?.code) {
      sessionStorage.setItem(ROLE_KEY, user.role.code);
    }
    sessionStorage.setItem(USER_KEY, userStr);
    window.dispatchEvent(new CustomEvent('auth:user-updated', { detail: user }));
  },

  getPermissions(): string[] {
    const user = this.getUser();
    if (!user || !Array.isArray(user.permissions)) return [];
    const raw = user.permissions.filter((p: unknown): p is string => typeof p === 'string');
    const expanded = new Set<string>(raw);
    for (const code of raw) {
      const mapped = LEGACY_PERMISSION_EXPANSION[code];
      if (mapped) {
        for (const m of mapped) expanded.add(m);
      }
    }
    return Array.from(expanded);
  },

  hasPermission(permissionCode: string): boolean {
    const role = (this.getRole() || '').toLowerCase();
    if (role === 'admin') return true;
    return this.getPermissions().includes(permissionCode);
  },

  hasAnyPermission(permissionCodes: string[]): boolean {
    const role = (this.getRole() || '').toLowerCase();
    if (role === 'admin') return true;
    if (!permissionCodes || permissionCodes.length === 0) return true;
    const owned = this.getPermissions();
    return permissionCodes.some((code) => owned.includes(code));
  },

  clearSession() {
    if (typeof window === 'undefined') return;
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(ROLE_KEY);
    sessionStorage.removeItem(USER_KEY);

    purgeLegacyLocalStorage();

    window.dispatchEvent(new CustomEvent('auth:user-updated', { detail: null }));
  },

  isAuthenticated(): boolean {
    return !!this.getToken() && !!this.getRole();
  },
};
