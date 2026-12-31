import { Request } from 'express';
import { query } from '../db';

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function resolveProject(req: Request, projectId: number | string) {
  const id = Number(projectId);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, '无效的项目ID');
  const result = await query(
    `SELECT * FROM projects WHERE id=$1 AND is_deleted=FALSE`,
    [id]
  );
  if (!result.rows.length) throw new HttpError(404, '项目不存在');
  const project = result.rows[0];
  if (req.user?.role === 'pm' && project.manager_user_id !== req.user.id) {
    throw new HttpError(403, '无权访问该项目');
  }
  req.res!.locals.projectId = project.id;
  return project;
}

export function pmProjectFilter(req: Request, alias = 'p', startIdx = 1) {
  if (req.user?.role === 'pm') {
    return { clause: ` AND ${alias}.manager_user_id = $${startIdx}`, params: [req.user.id] };
  }
  return { clause: '', params: [] as any[] };
}

export function parsePagination(req: Request, defaultSize = 20) {
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(200, Math.max(1, Number(req.query.pageSize) || defaultSize));
  return { page, pageSize, offset: (page - 1) * pageSize };
}

export function isDate(v: any): boolean {
  if (!v) return false;
  return /^\d{4}-\d{2}-\d{2}$/.test(String(v)) && !isNaN(Date.parse(String(v)));
}

export function assertRequired(value: any, label: string) {
  if (value === undefined || value === null || String(value).trim() === '') {
    throw new HttpError(400, `${label}不能为空`);
  }
}

export function toNum(v: any, label = '数值'): number {
  const n = Number(v);
  if (!Number.isFinite(n)) throw new HttpError(400, `${label}格式不正确`);
  return n;
}
