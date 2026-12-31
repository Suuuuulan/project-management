import { Router } from 'express';
import { query } from '../db';
import { authenticate, requireRoles } from '../middleware/auth';
import { writeAudit } from '../middleware/audit';
import { assertRequired, HttpError } from '../utils/http';

const router = Router();

router.get('/', async (req, res) => {
  const r = await query(`SELECT * FROM companies WHERE is_deleted=FALSE ORDER BY id`);
  res.json({ items: r.rows });
});

router.post('/', requireRoles('boss', 'manager'), async (req, res) => {
  const { name } = req.body || {};
  assertRequired(name, '公司名称');
  const r = await query(`INSERT INTO companies (name) VALUES ($1) RETURNING *`, [String(name).trim()]);
  await writeAudit(req, { action: 'create', entity_type: 'company', entity_id: r.rows[0].id, after: r.rows[0] });
  res.status(201).json(r.rows[0]);
});

router.put('/:id', requireRoles('boss', 'manager'), async (req, res) => {
  const id = Number(req.params.id);
  const old = await query(`SELECT * FROM companies WHERE id=$1 AND is_deleted=FALSE`, [id]);
  if (!old.rows.length) throw new HttpError(404, '公司不存在');
  assertRequired(req.body?.name, '公司名称');
  const r = await query(`UPDATE companies SET name=$1 WHERE id=$2 RETURNING *`, [req.body.name.trim(), id]);
  await writeAudit(req, { action: 'update', entity_type: 'company', entity_id: id, before: old.rows[0], after: r.rows[0] });
  res.json(r.rows[0]);
});

export default router;
