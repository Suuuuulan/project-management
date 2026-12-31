import axios from 'axios';
import { ElMessage } from 'element-plus';

const api = axios.create({ baseURL: '/api', timeout: 30000 });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('erp_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    const status = err.response?.status;
    const msg = err.response?.data?.error || err.message || '请求失败';
    if (status === 401) {
      localStorage.removeItem('erp_token');
      localStorage.removeItem('erp_user');
      if (!location.pathname.startsWith('/login')) location.href = '/login';
    }
    if (!err.config?.skipErrorMessage) {
      ElMessage.error(msg);
    }
    return Promise.reject(err);
  }
);

export default api;

export function fmtMoney(v: any): string {
  if (v === null || v === undefined || v === '') return '0.00';
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  return n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function fmtQty(v: any): string {
  return fmtMoney(v);
}

export const ROLE_LABELS: Record<string, string> = {
  boss: '老板',
  manager: '管理人员',
  technician: '技术人员',
  pm: '现场项目经理',
};

export const STATUS_LABELS: Record<string, string> = {
  bidding: '投标中',
  active: '施工中',
  completed: '已竣工',
  settling: '结算中',
  closed: '已关闭',
};

export const CLAIM_STATUS_LABELS: Record<string, string> = {
  submitted: '待核定',
  approved: '已核定',
  invoiced: '已开票',
  partial_paid: '部分收款',
  paid: '已结清',
};

export const DOC_TYPE_LABELS: Record<string, string> = {
  contract: '合同',
  agreement: '协议',
  change: '签证变更',
  drawing: '图纸',
  approval: '核定单',
  invoice: '发票',
  photo: '照片',
  other: '其他',
};

export function docUrl(id: number, inline = false): string {
  const token = localStorage.getItem('erp_token') || '';
  return `/api/documents/${id}/download?token=${encodeURIComponent(token)}${inline ? '&inline=1' : ''}`;
}
