import { Router } from 'express';
import { query } from '../db';
import { authenticate } from '../middleware/auth';
import { writeAudit } from '../middleware/audit';
import { assertRequired, HttpError, isDate, parsePagination, resolveProject, toNum } from '../utils/http';
import { D, mul, round2, sum } from '../utils/money';

const router = Router();

router.post('/progress-records', async (req, res) => {
  const b = req.body || {};
  assertRequired(b.zone_id, '区域');
  assertRequired(b.team_id, '施工班组');
  const zoneR = await query(
    `SELECT z.*, f.building_id, b.project_id
     FROM zones z JOIN floors f ON f.id=z.floor_id JOIN buildings b ON b.id=f.building_id
     WHERE z.id=$1 AND z.is_deleted=FALSE AND f.is_deleted=FALSE AND b.is_deleted=FALSE`,
    [b.zone_id]
  );
  if (!zoneR.rows.length) throw new HttpError(404, '区域不存在');
  const zone = zoneR.rows[0];
  await resolveProject(req, zone.project_id);
  const teamR = await query(`SELECT * FROM teams WHERE id=$1 AND is_deleted=FALSE`, [b.team_id]);
  if (!teamR.rows.length) throw new HttpError(400, '施工班组不存在');

  let quantity: string;
  if (b.completed_quantity !== undefined && b.completed_quantity !== null && b.completed_quantity !== '') {
    quantity = round2(toNum(b.completed_quantity, '完成面积'));
  } else if (b.completed_percentage !== undefined && b.completed_percentage !== null && b.completed_percentage !== '') {
    const percentage = toNum(b.completed_percentage, '完成百分比');
    quantity = round2(mul(zone.total_quantity, D(percentage).dividedBy(100)));
  } else if (b.percent !== undefined && b.percent !== null && b.percent !== '') {
    const percentage = toNum(b.percent, '完成百分比');
    quantity = round2(mul(zone.total_quantity, D(percentage).dividedBy(100)));
  } else {
    throw new HttpError(400, '请填写完成面积或完成百分比');
  }
  if (Number(quantity) <= 0) throw new HttpError(400, '完成量必须大于0');

  const cumR = await query(
    `SELECT COALESCE(SUM(completed_quantity),0) AS q FROM progress_records WHERE zone_id=$1 AND is_deleted=FALSE`,
    [zone.id]
  );
  const newCum = D(cumR.rows[0].q).plus(quantity);
  const overWarning = newCum.greaterThan(D(zone.total_quantity))
    ? `累计完成量 ${round2(newCum)} 超过区域图纸总量 ${round2(zone.total_quantity)} ㎡，建议核对图纸总量`
    : null;
  const recordDate = isDate(b.record_date) ? b.record_date : new Date().toISOString().slice(0, 10);
  const r = await query(
    `INSERT INTO progress_records (zone_id, team_id, record_date, completed_quantity, reporter_user_id, note)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [zone.id, b.team_id, recordDate, quantity, req.user!.id, b.note || null]
  );
  const rec = r.rows[0];
  await writeAudit(req, {
    action: 'create', entity_type: 'progress_record', entity_id: rec.id,
    after: { ...rec, zone_name: zone.name, team_name: teamR.rows[0].name },
    project_id: zone.project_id,
  });
  const percent = D(zone.total_quantity).greaterThan(0)
    ? round2(D(quantity).dividedBy(zone.total_quantity).times(100))
    : '0.00';
  res.status(201).json({ ...rec, completed_quantity: round2(rec.completed_quantity), completed_percentage: percent, warning: overWarning });
});

router.get('/zones/:id/progress', async (req, res) => {
  const zoneR = await query(
    `SELECT z.*, f.name AS floor_name, b.name AS building_name, b.project_id
     FROM zones z JOIN floors f ON f.id=z.floor_id JOIN buildings b ON b.id=f.building_id
     WHERE z.id=$1 AND z.is_deleted=FALSE`,
    [req.params.id]
  );
  if (!zoneR.rows.length) throw new HttpError(404, '区域不存在');
  const zone = zoneR.rows[0];
  await resolveProject(req, zone.project_id);
  const { page, pageSize, offset } = parsePagination(req, 50);
  const totalR = await query(
    `SELECT COUNT(*)::int AS c, COALESCE(SUM(completed_quantity),0) AS total_completed
     FROM progress_records WHERE zone_id=$1 AND is_deleted=FALSE`,
    [zone.id]
  );
  const r = await query(
    `SELECT pr.*, t.name AS team_name, u.real_name AS reporter_name
     FROM progress_records pr
     LEFT JOIN teams t ON t.id=pr.team_id
     LEFT JOIN users u ON u.id=pr.reporter_user_id
     WHERE pr.zone_id=$1 AND pr.is_deleted=FALSE
     ORDER BY pr.record_date DESC, pr.id DESC LIMIT $2 OFFSET $3`,
    [zone.id, pageSize, offset]
  );
  res.json({
    zone: {
      ...zone,
      total_quantity: round2(zone.total_quantity),
      completed_quantity: round2(totalR.rows[0].total_completed),
    },
    items: r.rows.map((x) => ({ ...x, completed_quantity: round2(x.completed_quantity) })),
    total: totalR.rows[0].c,
    page,
    pageSize,
  });
});

router.get('/projects/:id/progress-records', async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const { page, pageSize, offset } = parsePagination(req, 20);
  const params: any[] = [project.id];
  let where = `WHERE b.project_id=$1 AND pr.is_deleted=FALSE AND z.is_deleted=FALSE`;
  if (req.query.zone_id) {
    params.push(Number(req.query.zone_id));
    where += ` AND pr.zone_id=$${params.length}`;
  }
  if (req.query.team_id) {
    params.push(Number(req.query.team_id));
    where += ` AND pr.team_id=$${params.length}`;
  }
  const base = `
    FROM progress_records pr
    JOIN zones z ON z.id=pr.zone_id
    JOIN floors f ON f.id=z.floor_id
    JOIN buildings b ON b.id=f.building_id
    LEFT JOIN teams t ON t.id=pr.team_id
    LEFT JOIN users u ON u.id=pr.reporter_user_id
    LEFT JOIN contracts c ON c.project_id=b.project_id AND c.is_deleted=FALSE
    LEFT JOIN contract_items ci ON ci.contract_id=c.id AND ci.work_type=z.work_type AND ci.is_deleted=FALSE
    ${where}`;
  const totalR = await query(`SELECT COUNT(*)::int AS c ${base}`, params);
  const r = await query(
    `SELECT pr.*, z.name AS zone_name, z.work_type, f.name AS floor_name, b.name AS building_name,
            t.name AS team_name, u.real_name AS reporter_name,
            COALESCE(ci.unit_price,0) AS unit_price,
            (pr.completed_quantity * COALESCE(ci.unit_price,0)) AS amount
     ${base}
     ORDER BY pr.record_date DESC, pr.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, offset]
  );
  res.json({
    items: r.rows.map((x) => ({
      ...x, completed_quantity: round2(x.completed_quantity),
      unit_price: round2(x.unit_price), amount: round2(x.amount),
    })),
    total: totalR.rows[0].c, page, pageSize,
  });
});

export default router;
