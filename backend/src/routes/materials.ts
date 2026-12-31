import { Router } from 'express';
import { query } from '../db';
import { authenticate, requireRoles } from '../middleware/auth';
import { writeAudit } from '../middleware/audit';
import { assertRequired, HttpError, isDate, parsePagination, resolveProject, toNum } from '../utils/http';
import { round2 } from '../utils/money';

const router = Router();

router.get('/projects/:id/material-advances', async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const { page, pageSize, offset } = parsePagination(req, 20);
  const totalR = await query(
    `SELECT COUNT(*)::int AS c, COALESCE(SUM(amount),0) AS total_amount,
       COALESCE(SUM(CASE WHEN reclaimable AND NOT reclaimed THEN amount ELSE 0 END),0) AS pending_reclaim
     FROM material_advances WHERE project_id=$1 AND is_deleted=FALSE`,
    [project.id]
  );
  const r = await query(
    `SELECT ma.*, u.real_name AS created_by_name FROM material_advances ma
     LEFT JOIN users u ON u.id=ma.created_by
     WHERE ma.project_id=$1 AND ma.is_deleted=FALSE
     ORDER BY ma.advance_date DESC, ma.id DESC LIMIT $2 OFFSET $3`,
    [project.id, pageSize, offset]
  );
  res.json({
    items: r.rows.map((x) => ({ ...x, amount: round2(x.amount) })),
    total: totalR.rows[0].c,
    total_amount: round2(totalR.rows[0].total_amount),
    pending_reclaim: round2(totalR.rows[0].pending_reclaim),
    page, pageSize,
  });
});

router.post('/projects/:id/material-advances', requireRoles('boss', 'manager', 'pm'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const b = req.body || {};
  assertRequired(b.item_name, '材料名称');
  const amount = round2(toNum(b.amount, '金额'));
  if (Number(amount) < 0) throw new HttpError(400, '金额不能为负');
  const r = await query(
    `INSERT INTO material_advances (project_id, advance_date, item_name, amount, payer, reclaimable, reclaimed, note, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [
      project.id,
      isDate(b.advance_date) ? b.advance_date : new Date().toISOString().slice(0, 10),
      b.item_name.trim(), amount, b.payer || null, !!b.reclaimable, !!b.reclaimed, b.note || null, req.user!.id,
    ]
  );
  await writeAudit(req, { action: 'create', entity_type: 'material_advance', entity_id: r.rows[0].id, after: r.rows[0], project_id: project.id });
  res.status(201).json({ ...r.rows[0], amount: round2(r.rows[0].amount) });
});

router.put('/projects/:id/material-advances/:mid', requireRoles('boss', 'manager', 'pm'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const old = await query(
    `SELECT * FROM material_advances WHERE id=$1 AND project_id=$2 AND is_deleted=FALSE`,
    [req.params.mid, project.id]
  );
  if (!old.rows.length) throw new HttpError(404, '垫付记录不存在');
  const m = old.rows[0];
  const b = req.body || {};
  const amount = b.amount !== undefined ? round2(toNum(b.amount, '金额')) : round2(m.amount);
  if (Number(amount) < 0) throw new HttpError(400, '金额不能为负');
  assertRequired(b.item_name !== undefined ? b.item_name : m.item_name, '材料名称');
  const r = await query(
    `UPDATE material_advances SET advance_date=$1, item_name=$2, amount=$3, payer=$4,
       reclaimable=$5, reclaimed=$6, note=$7 WHERE id=$8 RETURNING *`,
    [
      b.advance_date !== undefined ? (isDate(b.advance_date) ? b.advance_date : null) : m.advance_date,
      b.item_name !== undefined ? b.item_name.trim() : m.item_name,
      amount,
      b.payer !== undefined ? b.payer || null : m.payer,
      b.reclaimable !== undefined ? !!b.reclaimable : m.reclaimable,
      b.reclaimed !== undefined ? !!b.reclaimed : m.reclaimed,
      b.note !== undefined ? b.note || null : m.note,
      m.id,
    ]
  );
  await writeAudit(req, { action: 'update', entity_type: 'material_advance', entity_id: m.id, before: m, after: r.rows[0], project_id: project.id });
  res.json({ ...r.rows[0], amount: round2(r.rows[0].amount) });
});

router.delete('/projects/:id/material-advances/:mid', requireRoles('boss', 'manager'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const old = await query(
    `SELECT * FROM material_advances WHERE id=$1 AND project_id=$2 AND is_deleted=FALSE`,
    [req.params.mid, project.id]
  );
  if (!old.rows.length) throw new HttpError(404, '垫付记录不存在');
  await query(`UPDATE material_advances SET is_deleted=TRUE WHERE id=$1`, [req.params.mid]);
  await writeAudit(req, { action: 'delete', entity_type: 'material_advance', entity_id: req.params.mid, before: old.rows[0], after: { is_deleted: true }, project_id: project.id });
  res.json({ ok: true });
});

export default router;
