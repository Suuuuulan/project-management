import { reactive } from 'vue';
import api from '../api/http';

const savedUser = (() => {
  try {
    return JSON.parse(localStorage.getItem('erp_user') || 'null');
  } catch {
    return null;
  }
})();

export const authState = reactive<{ token: string; user: any }>({
  token: localStorage.getItem('erp_token') || '',
  user: savedUser,
});

export async function login(username: string, password: string) {
  const res = await api.post('/auth/login', { username, password });
  authState.token = res.data.token;
  authState.user = res.data.user;
  localStorage.setItem('erp_token', res.data.token);
  localStorage.setItem('erp_user', JSON.stringify(res.data.user));
  return res.data.user;
}

export function logout() {
  authState.token = '';
  authState.user = null;
  localStorage.removeItem('erp_token');
  localStorage.removeItem('erp_user');
  location.href = '/login';
}

export async function refreshMe() {
  if (!authState.token) return null;
  const res = await api.get('/auth/me');
  authState.user = { ...authState.user, ...res.data.user };
  localStorage.setItem('erp_user', JSON.stringify(authState.user));
  return authState.user;
}

export function hasRole(...roles: string[]) {
  return !!authState.user && roles.includes(authState.user.role);
}

export function isBoss() {
  return authState.user?.role === 'boss';
}

export function canProfit() {
  return authState.user?.role === 'boss' || (authState.user?.role === 'manager' && authState.user?.can_view_profit);
}

export function canManageStructure() {
  return ['boss', 'manager', 'technician'].includes(authState.user?.role);
}

export function canWriteBusiness() {
  return ['boss', 'manager', 'pm'].includes(authState.user?.role);
}
