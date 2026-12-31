import { Request, Response, NextFunction } from 'express';
import { query } from '../db';

export interface AuthUser {
  id: number;
  username: string;
  real_name: string;
  role: 'boss' | 'manager' | 'technician' | 'pm';
  can_view_profit: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function clientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length) return fwd.split(',')[0].trim();
  return req.ip || req.socket.remoteAddress || '';
}

export async function writeAudit(
  req: Request,
  opts: {
    action: string;
    entity_type: string;
    entity_id?: string | number | null;
    before?: any;
    after?: any;
    project_id?: number | null;
  }
) {
  try {
    await query(
      `INSERT INTO audit_logs (user_id, project_id, action, entity_type, entity_id, before_json, after_json, ip)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        req.user?.id || null,
        opts.project_id || null,
        opts.action,
        opts.entity_type,
        opts.entity_id !== undefined && opts.entity_id !== null ? String(opts.entity_id) : null,
        opts.before === undefined ? null : JSON.stringify(opts.before),
        opts.after === undefined ? null : JSON.stringify(opts.after),
        clientIp(req),
      ]
    );
    req.res!.locals.audited = true;
  } catch (e) {
    console.error('audit log failed', e);
  }
}

function sanitizeBody(body: any) {
  if (!body || typeof body !== 'object') return body;
  const clone: any = Array.isArray(body) ? [...body] : { ...body };
  for (const key of ['password', 'password_hash', 'new_password']) {
    if (key in clone) clone[key] = '***';
  }
  return clone;
}

/** 兜底审计中间件：任何写操作若路由内未手动记录详细日志，则记录通用日志 */
export function auditMiddleware(req: Request, res: Response, next: NextFunction) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  res.on('finish', () => {
    if (res.statusCode >= 400 || res.locals.audited || !req.user) return;
    writeAudit(req, {
      action: `${req.method} ${req.originalUrl}`,
      entity_type: 'http',
      before: null,
      after: sanitizeBody(req.body),
      project_id: res.locals.projectId || null,
    });
  });
  next();
}
