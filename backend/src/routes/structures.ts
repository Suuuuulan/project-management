import { Router } from 'express';
import { query } from '../db';
import { authenticate, requireRoles } from '../middleware/auth';
import { writeAudit } from '../middleware/audit';
import { assertRequired, HttpError, resolveProject, toNum } from '../utils/http';
import { round2, pct } from '../utils/money';

const router = Router();

async function resolveZoneProject(req: any, zoneId: number) {
  const r = await query(
    `SELECT z.*, f.building_id, b.project_id
     FROM zones z JOIN floors f ON f.id=z.floor_id JOIN buildings b ON b.id=f.building_id
     WHERE z.id=$1 AND z.is_deleted=FALSE AND f.is_deleted=FALSE AND b.is_deleted=FALSE`,
    [zoneId]
  );
  if (!r.rows.length) throw new HttpError(404, '区域不存在');
  return r.rows[0];
}

router.get('/projects/:id/structure', async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const buildings = await query(
    `SELECT * FROM buildings WHERE project_id=$1 AND is_deleted=FALSE ORDER BY id`,
    [project.id]
  );
  const floors = await query(
    `SELECT f.* FROM floors f JOIN buildings b ON b.id=f.building_id
     WHERE b.project_id=$1 AND f.is_deleted=FALSE AND b.is_deleted=FALSE
     ORDER BY f.sort, f.id`,
    [project.id]
  );
  const zones = await query(
    `SELECT z.*, t.name AS team_name,
       COALESCE(pr.completed_quantity,0) AS completed_quantity
     FROM zones z
     JOIN floors f ON f.id=z.floor_id AND f.is_deleted=FALSE
     JOIN buildings b ON b.id=f.building_id AND b.is_deleted=FALSE
     LEFT JOIN teams t ON t.id=z.team_id AND t.is_deleted=FALSE
     LEFT JOIN (
       SELECT zone_id, SUM(completed_quantity) AS completed_quantity
       FROM progress_records WHERE is_deleted=FALSE GROUP BY zone_id
     ) pr ON pr.zone_id=z.id
     WHERE b.project_id=$1 AND z.is_deleted=FALSE
     ORDER BY f.sort, z.id`,
    [project.id]
  );
  const zoneRows = zones.rows.map((z) => ({
    ...z,
    total_quantity: round2(z.total_quantity),
    completed_quantity: round2(z.completed_quantity),
    remaining_quantity: round2(Math.max(0, Number(z.total_quantity) - Number(z.completed_quantity))),
    completion_pct: pct(z.completed_quantity, z.total_quantity),
  }));
  const tree = buildings.rows.map((b) => ({
    ...b,
    floors: floors.rows
      .filter((f) => f.building_id === b.id)
      .map((f) => ({ ...f, zones: zoneRows.filter((z) => z.floor_id === f.id) })),
  }));
  res.json({ buildings: tree, zones: zoneRows });
});

router.post('/projects/:id/buildings', requireRoles('boss', 'manager', 'technician'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  assertRequired(req.body?.name, '楼栋名称');
  const r = await query(
    `INSERT INTO buildings (project_id, name) VALUES ($1,$2) RETURNING *`,
    [project.id, req.body.name.trim()]
  );
  await writeAudit(req, { action: 'create', entity_type: 'building', entity_id: r.rows[0].id, after: r.rows[0], project_id: project.id });
  res.status(201).json(r.rows[0]);
});

router.put('/projects/:id/buildings/:bid', requireRoles('boss', 'manager', 'technician'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const old = await query(`SELECT * FROM buildings WHERE id=$1 AND project_id=$2 AND is_deleted=FALSE`, [req.params.bid, project.id]);
  if (!old.rows.length) throw new HttpError(404, '楼栋不存在');
  assertRequired(req.body?.name, '楼栋名称');
  const r = await query(`UPDATE buildings SET name=$1 WHERE id=$2 RETURNING *`, [req.body.name.trim(), req.params.bid]);
  await writeAudit(req, { action: 'update', entity_type: 'building', entity_id: req.params.bid, before: old.rows[0], after: r.rows[0], project_id: project.id });
  res.json(r.rows[0]);
});

router.delete('/projects/:id/buildings/:bid', requireRoles('boss', 'manager', 'technician'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const old = await query(`SELECT * FROM buildings WHERE id=$1 AND project_id=$2 AND is_deleted=FALSE`, [req.params.bid, project.id]);
  if (!old.rows.length) throw new HttpError(404, '楼栋不存在');
  await query(`UPDATE buildings SET is_deleted=TRUE WHERE id=$1`, [req.params.bid]);
  await query(`UPDATE floors SET is_deleted=TRUE WHERE building_id=$1`, [req.params.bid]);
  await query(`UPDATE zones SET is_deleted=TRUE WHERE floor_id IN (SELECT id FROM floors WHERE building_id=$1)`, [req.params.bid]);
  await writeAudit(req, { action: 'delete', entity_type: 'building', entity_id: req.params.bid, before: old.rows[0], after: { is_deleted: true }, project_id: project.id });
  res.json({ ok: true });
});

router.post('/projects/:id/floors', requireRoles('boss', 'manager', 'technician'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const b = req.body || {};
  assertRequired(b.building_id, '楼栋');
  assertRequired(b.name, '楼层名称');
  const bld = await query(`SELECT id FROM buildings WHERE id=$1 AND project_id=$2 AND is_deleted=FALSE`, [b.building_id, project.id]);
  if (!bld.rows.length) throw new HttpError(400, '楼栋不存在');
  const r = await query(
    `INSERT INTO floors (building_id, name, sort) VALUES ($1,$2,$3) RETURNING *`,
    [b.building_id, b.name.trim(), Number(b.sort) || 0]
  );
  await writeAudit(req, { action: 'create', entity_type: 'floor', entity_id: r.rows[0].id, after: r.rows[0], project_id: project.id });
  res.status(201).json(r.rows[0]);
});

router.put('/projects/:id/floors/:fid', requireRoles('boss', 'manager', 'technician'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const old = await query(
    `SELECT f.* FROM floors f JOIN buildings b ON b.id=f.building_id
     WHERE f.id=$1 AND b.project_id=$2 AND f.is_deleted=FALSE`,
    [req.params.fid, project.id]
  );
  if (!old.rows.length) throw new HttpError(404, '楼层不存在');
  const b = req.body || {};
  assertRequired(b.name !== undefined ? b.name : old.rows[0].name, '楼层名称');
  const r = await query(
    `UPDATE floors SET name=$1, sort=$2 WHERE id=$3 RETURNING *`,
    [b.name !== undefined ? b.name.trim() : old.rows[0].name, b.sort !== undefined ? Number(b.sort) || 0 : old.rows[0].sort, req.params.fid]
  );
  await writeAudit(req, { action: 'update', entity_type: 'floor', entity_id: req.params.fid, before: old.rows[0], after: r.rows[0], project_id: project.id });
  res.json(r.rows[0]);
});

router.delete('/projects/:id/floors/:fid', requireRoles('boss', 'manager', 'technician'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const old = await query(
    `SELECT f.* FROM floors f JOIN buildings b ON b.id=f.building_id
     WHERE f.id=$1 AND b.project_id=$2 AND f.is_deleted=FALSE`,
    [req.params.fid, project.id]
  );
  if (!old.rows.length) throw new HttpError(404, '楼层不存在');
  await query(`UPDATE floors SET is_deleted=TRUE WHERE id=$1`, [req.params.fid]);
  await query(`UPDATE zones SET is_deleted=TRUE WHERE floor_id=$1`, [req.params.fid]);
  await writeAudit(req, { action: 'delete', entity_type: 'floor', entity_id: req.params.fid, before: old.rows[0], after: { is_deleted: true }, project_id: project.id });
  res.json({ ok: true });
});

router.post('/projects/:id/zones', requireRoles('boss', 'manager', 'technician'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const b = req.body || {};
  assertRequired(b.floor_id, '楼层');
  assertRequired(b.name, '区域名称');
  assertRequired(b.work_type, '工种');
  const fl = await query(
    `SELECT f.id, b.project_id FROM floors f JOIN buildings b ON b.id=f.building_id
     WHERE f.id=$1 AND b.project_id=$2 AND f.is_deleted=FALSE AND b.is_deleted=FALSE`,
    [b.floor_id, project.id]
  );
  if (!fl.rows.length) throw new HttpError(400, '楼层不存在');
  const qty = round2(toNum(b.total_quantity ?? 0, '图纸总量'));
  if (Number(qty) < 0) throw new HttpError(400, '图纸总量不能为负');
  if (b.team_id) {
    const tm = await query(`SELECT id FROM teams WHERE id=$1 AND is_deleted=FALSE`, [b.team_id]);
    if (!tm.rows.length) throw new HttpError(400, '施工班组不存在');
  }
  const r = await query(
    `INSERT INTO zones (floor_id, name, total_quantity, work_type, team_id)
     VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [b.floor_id, b.name.trim(), qty, b.work_type.trim(), b.team_id || null]
  );
  await writeAudit(req, { action: 'create', entity_type: 'zone', entity_id: r.rows[0].id, after: r.rows[0], project_id: project.id });
  res.status(201).json(r.rows[0]);
});

router.put('/projects/:id/zones/:zid', requireRoles('boss', 'manager', 'technician'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const old = await query(
    `SELECT z.* FROM zones z JOIN floors f ON f.id=z.floor_id JOIN buildings b ON b.id=f.building_id
     WHERE z.id=$1 AND b.project_id=$2 AND z.is_deleted=FALSE`,
    [req.params.zid, project.id]
  );
  if (!old.rows.length) throw new HttpError(404, '区域不存在');
  const z = old.rows[0];
  const b = req.body || {};
  if (b.total_quantity !== undefined && Number(round2(toNum(b.total_quantity, '图纸总量'))) !== Number(old.rows[0].total_quantity)) {
    throw new HttpError(400, '修改图纸总量请使用改量接口并填写原因');
  }
  if (b.team_id) {
    const tm = await query(`SELECT id FROM teams WHERE id=$1 AND is_deleted=FALSE`, [b.team_id]);
    if (!tm.rows.length) throw new HttpError(400, '施工班组不存在');
  }
  const r = await query(
    `UPDATE zones SET name=$1, work_type=$2, team_id=$3 WHERE id=$4 RETURNING *`,
    [
      b.name !== undefined ? b.name.trim() : z.name,
      b.work_type !== undefined ? b.work_type.trim() : z.work_type,
      b.team_id !== undefined ? b.team_id || null : z.team_id,
      req.params.zid,
    ]
  );
  await writeAudit(req, { action: 'update', entity_type: 'zone', entity_id: req.params.zid, before: z, after: r.rows[0], project_id: project.id });
  res.json(r.rows[0]);
});

router.delete('/projects/:id/zones/:zid', requireRoles('boss', 'manager', 'technician'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const old = await query(
    `SELECT z.* FROM zones z JOIN floors f ON f.id=z.floor_id JOIN buildings b ON b.id=f.building_id
     WHERE z.id=$1 AND b.project_id=$2 AND z.is_deleted=FALSE`,
    [req.params.zid, project.id]
  );
  if (!old.rows.length) throw new HttpError(404, '区域不存在');
  await query(`UPDATE zones SET is_deleted=TRUE WHERE id=$1`, [req.params.zid]);
  await writeAudit(req, { action: 'delete', entity_type: 'zone', entity_id: req.params.zid, before: old.rows[0], after: { is_deleted: true }, project_id: project.id });
  res.json({ ok: true });
});

// 修改图纸总量，必须填原因
router.put('/zones/:id/quantity', requireRoles('boss', 'manager', 'technician'), async (req, res) => {
  const zoneId = Number(req.params.id);
  const zone = await resolveZoneProject(req, zoneId);
  const project = await resolveProject(req, zone.project_id);
  const reason = String(req.body?.reason || '').trim();
  if (!reason) throw new HttpError(400, '修改图纸总量必须填写原因');
  const newQty = round2(toNum(req.body?.total_quantity ?? req.body?.new_quantity, '新图纸总量'));
  if (Number(newQty) < 0) throw new HttpError(400, '图纸总量不能为负');
  const oldQty = zone.total_quantity;
  await query(`UPDATE zones SET total_quantity=$1 WHERE id=$2`, [newQty, zoneId]);
  await query(
    `INSERT INTO zone_quantity_changes (zone_id, old_quantity, new_quantity, reason, created_by)
     VALUES ($1,$2,$3,$4,$5)`,
    [zoneId, oldQty, newQty, reason, req.user!.id]
  );
  const changed = await query(`SELECT * FROM zones WHERE id=$1`, [zoneId]);
  await writeAudit(req, {
    action: 'change_zone_quantity',
    entity_type: 'zone',
    entity_id: zoneId,
    before: { total_quantity: oldQty, zone_name: zone.name },
    after: { total_quantity: newQty, zone_name: zone.name, reason },
    project_id: project.id,
  });
  res.json({ ...changed.rows[0], reason });
});

router.get('/zones/:id/quantity-changes', async (req, res) => {
  const zone = await resolveZoneProject(req, Number(req.params.id));
  const project = await resolveProject(req, zone.project_id);
  const r = await query(
    `SELECT qc.*, u.real_name AS created_by_name FROM zone_quantity_changes qc
     LEFT JOIN users u ON u.id=qc.created_by
     WHERE qc.zone_id=$1 ORDER BY qc.created_at DESC`,
    [zone.id]
  );
  res.json({ items: r.rows, project_id: project.id });
});

export default router;
