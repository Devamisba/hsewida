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
        if (user.role.code === 'ga_dept_head' || user.role.name === 'Head Dept HRD&GA' || user.role.name === 'Dept Head HRD&GA') {
          user.role.name = 'HRD&GA Dept Head';
        } else if (user.role.code === 'ga_div_head' || user.role.name === 'Head Division HRD&GA') {
          user.role.name = 'HRD&GA Division Head';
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
      if (user.role.code === 'ga_dept_head' || user.role.name === 'Head Dept HRD&GA' || user.role.name === 'Dept Head HRD&GA') {
        user.role.name = 'HRD&GA Dept Head';
      } else if (user.role.code === 'ga_div_head' || user.role.name === 'Head Division HRD&GA') {
        user.role.name = 'HRD&GA Division Head';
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
      if (user.role.code === 'ga_dept_head' || user.role.name === 'Head Dept HRD&GA' || user.role.name === 'Dept Head HRD&GA') {
        user.role.name = 'HRD&GA Dept Head';
      } else if (user.role.code === 'ga_div_head' || user.role.name === 'Head Division HRD&GA') {
        user.role.name = 'HRD&GA Division Head';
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
    return user.permissions.filter((p: unknown): p is string => typeof p === 'string');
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
