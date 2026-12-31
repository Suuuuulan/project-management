import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { query } from '../db';
import { AuthUser } from './audit';

export function signToken(user: AuthUser): string {
  return jwt.sign(
    {
      id: user.id,
      username: user.username,
      real_name: user.real_name,
      role: user.role,
      can_view_profit: user.can_view_profit,
    },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn as any }
  );
}

export async function authenticate(req: Request, res: Response, next: NextFunction) {
  let header = req.headers.authorization;
  if ((!header || !header.startsWith('Bearer ')) && typeof req.query.token === 'string' && req.query.token) {
    header = `Bearer ${req.query.token}`;
  }
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: '未登录或登录已过期' });
  }
  try {
    const payload = jwt.verify(header.slice(7), config.jwtSecret) as any;
    const result = await query(
      `SELECT id, username, real_name, role, is_active, can_view_profit
       FROM users WHERE id=$1 AND is_deleted=FALSE`,
      [payload.id]
    );
    if (!result.rows.length || !result.rows[0].is_active) {
      return res.status(401).json({ error: '账号不可用' });
    }
    const u = result.rows[0];
    req.user = {
      id: u.id,
      username: u.username,
      real_name: u.real_name,
      role: u.role,
      can_view_profit: u.can_view_profit,
    };
    next();
  } catch (e) {
    return res.status(401).json({ error: '登录已过期，请重新登录' });
  }
}

export function requireRoles(...roles: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: '未登录' });
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: '当前角色无此操作权限' });
    }
    next();
  };
}

export function requireProfitPermission(req: Request, res: Response, next: NextFunction) {
  if (!req.user) return res.status(401).json({ error: '未登录' });
  if (req.user.role === 'boss') return next();
  if (req.user.role === 'manager' && req.user.can_view_profit) return next();
  return res.status(403).json({ error: '无利润数据查看权限' });
}

export function isBoss(req: Request) {
  return req.user?.role === 'boss';
}

export function canWriteBusiness(req: Request) {
  return ['boss', 'manager', 'pm'].includes(req.user?.role || '');
}
