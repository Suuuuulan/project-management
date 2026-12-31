import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../db';
import { authenticate, requireRoles } from '../middleware/auth';
import { writeAudit } from '../middleware/audit';
import { assertRequired, HttpError, parsePagination } from '../utils/http';

const router = Router();

const ROLES = ['boss', 'manager', 'technician', 'pm'];

router.get('/options', requireRoles('boss', 'manager'), async (req, res) => {
  const r = await query(
    `SELECT id, username, real_name, role FROM users WHERE is_deleted=FALSE AND is_active=TRUE ORDER BY id`
  );
  res.json({ items: r.rows });
});

router.get('/', requireRoles('boss'), async (req, res) => {
  const { pageSize, offset, page } = parsePagination(req, 50);
  const totalR = await query(`SELECT COUNT(*)::int AS c FROM users WHERE is_deleted=FALSE`);
  const r = await query(
    `SELECT id, username, real_name, role, is_active, can_view_profit, created_at
     FROM users WHERE is_deleted=FALSE ORDER BY id LIMIT $1 OFFSET $2`,
    [pageSize, offset]
  );
  res.json({ items: r.rows, total: totalR.rows[0].c, page, pageSize });
});

router.post('/', requireRoles('boss'), async (req, res) => {
  const { username, password, real_name, role, is_active, can_view_profit } = req.body || {};
  assertRequired(username, '用户名');
  assertRequired(password, '密码');
  assertRequired(real_name, '姓名');
  if (!ROLES.includes(role)) throw new HttpError(400, '角色不合法');
  if (String(password).length < 6) throw new HttpError(400, '密码至少6位');
  const exists = await query(`SELECT id FROM users WHERE username=$1`, [String(username).trim()]);
  if (exists.rows.length) throw new HttpError(409, '用户名已存在');
  const hash = await bcrypt.hash(String(password), 10);
  const r = await query(
    `INSERT INTO users (username, password_hash, real_name, role, is_active, can_view_profit)
     VALUES ($1,$2,$3,$4,$5,$6)
     RETURNING id, username, real_name, role, is_active, can_view_profit, created_at`,
    [String(username).trim(), hash, real_name, role, is_active !== false, !!can_view_profit]
  );
  await writeAudit(req, { action: 'create', entity_type: 'user', entity_id: r.rows[0].id, after: r.rows[0] });
  res.status(201).json(r.rows[0]);
});

router.put('/:id', requireRoles('boss'), async (req, res) => {
  const id = Number(req.params.id);
  const oldR = await query(`SELECT id, username, real_name, role, is_active, can_view_profit FROM users WHERE id=$1 AND is_deleted=FALSE`, [id]);
  if (!oldR.rows.length) throw new HttpError(404, '用户不存在');
  const old = oldR.rows[0];
  const { username, password, real_name, role, is_active, can_view_profit } = req.body || {};
  if (role !== undefined && !ROLES.includes(role)) throw new HttpError(400, '角色不合法');
  if (Number(id) === req.user!.id && is_active === false) throw new HttpError(400, '不能停用当前登录账号');
  const updates: string[] = [];
  const params: any[] = [];
  const push = (col: string, val: any) => {
    params.push(val);
    updates.push(`${col}=$${params.length}`);
  };
  if (username !== undefined) {
    assertRequired(username, '用户名');
    const dup = await query(`SELECT id FROM users WHERE username=$1 AND id<>$2`, [username, id]);
    if (dup.rows.length) throw new HttpError(409, '用户名已存在');
    push('username', String(username).trim());
  }
  if (real_name !== undefined) { assertRequired(real_name, '姓名'); push('real_name', real_name); }
  if (role !== undefined) push('role', role);
  if (is_active !== undefined) push('is_active', !!is_active);
  if (can_view_profit !== undefined) push('can_view_profit', !!can_view_profit);
  if (password) {
    if (String(password).length < 6) throw new HttpError(400, '密码至少6位');
    push('password_hash', await bcrypt.hash(String(password), 10));
  }
  if (!updates.length) return res.json(old);
  params.push(id);
  const r = await query(
    `UPDATE users SET ${updates.join(', ')} WHERE id=$${params.length}
     RETURNING id, username, real_name, role, is_active, can_view_profit, created_at`,
    params
  );
  await writeAudit(req, { action: 'update', entity_type: 'user', entity_id: id, before: old, after: r.rows[0] });
  res.json(r.rows[0]);
});

router.delete('/:id', requireRoles('boss'), async (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user!.id) throw new HttpError(400, '不能删除当前登录账号');
  const old = await query(`SELECT id, username, real_name, role FROM users WHERE id=$1 AND is_deleted=FALSE`, [id]);
  if (!old.rows.length) throw new HttpError(404, '用户不存在');
  await query(`UPDATE users SET is_deleted=TRUE, is_active=FALSE WHERE id=$1`, [id]);
  await writeAudit(req, { action: 'delete', entity_type: 'user', entity_id: id, before: old.rows[0], after: { is_deleted: true } });
  res.json({ ok: true });
});

export default router;
