import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../db';
import { signToken, authenticate } from '../middleware/auth';
import { writeAudit } from '../middleware/audit';
import { assertRequired } from '../utils/http';

const router = Router();

router.post('/login', async (req, res) => {
  const { username, password } = req.body || {};
  assertRequired(username, '用户名');
  assertRequired(password, '密码');
  const result = await query(
    `SELECT * FROM users WHERE username=$1 AND is_deleted=FALSE`,
    [String(username).trim()]
  );
  if (!result.rows.length) return res.status(401).json({ error: '用户名或密码错误' });
  const u = result.rows[0];
  if (!u.is_active) return res.status(403).json({ error: '账号已停用' });
  const ok = await bcrypt.compare(String(password), u.password_hash);
  if (!ok) return res.status(401).json({ error: '用户名或密码错误' });
  const user = {
    id: u.id,
    username: u.username,
    real_name: u.real_name,
    role: u.role,
    can_view_profit: u.can_view_profit,
  };
  // 登录也记审计（无 req.user，直接插入）
  await query(
    `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, after_json, ip)
     VALUES ($1,'login','user',$2,$3,$4)`,
    [u.id, String(u.id), JSON.stringify({ username: u.username }), req.ip || '']
  );
  res.json({ token: signToken(user), user });
});

router.get('/me', authenticate, async (req, res) => {
  res.json({ user: req.user });
});

router.post('/change-password', authenticate, async (req, res) => {
  const { old_password, new_password } = req.body || {};
  assertRequired(old_password, '原密码');
  assertRequired(new_password, '新密码');
  if (String(new_password).length < 6) return res.status(400).json({ error: '新密码至少6位' });
  const r = await query(`SELECT password_hash FROM users WHERE id=$1`, [req.user!.id]);
  const ok = await bcrypt.compare(String(old_password), r.rows[0].password_hash);
  if (!ok) return res.status(400).json({ error: '原密码错误' });
  const hash = await bcrypt.hash(String(new_password), 10);
  await query(`UPDATE users SET password_hash=$1 WHERE id=$2`, [hash, req.user!.id]);
  await writeAudit(req, { action: 'change_password', entity_type: 'user', entity_id: req.user!.id, before: null, after: { changed: true } });
  res.json({ ok: true });
});

export default router;
