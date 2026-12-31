import { Router } from 'express';
import { query, withTransaction } from '../db';
import { authenticate, requireRoles } from '../middleware/auth';
import { writeAudit } from '../middleware/audit';
import { assertRequired, HttpError, isDate, parsePagination, resolveProject, toNum } from '../utils/http';
import { D, mul, round2, sum, gt } from '../utils/money';

const router = Router();

function maskIdCard(idCard: string | null, role?: string) {
  if (!idCard) return idCard;
  if (role === 'boss' || role === 'manager') return idCard;
  if (idCard.length <= 10) return idCard.replace(/.(?=.{2})/g, '*');
  return `${idCard.slice(0, 6)}********${idCard.slice(-4)}`;
}

// ================= 班组 =================
router.get('/teams', async (req, res) => {
  const { page, pageSize, offset } = parsePagination(req, 50);
  const params: any[] = [];
  let where = `WHERE t.is_deleted=FALSE`;
  if (req.query.keyword) {
    params.push(`%${req.query.keyword}%`);
    where += ` AND (t.name ILIKE $${params.length} OR t.leader_name ILIKE $${params.length})`;
  }
  const totalR = await query(`SELECT COUNT(*)::int AS c FROM teams t ${where}`, params);
  const r = await query(
    `SELECT t.*, (SELECT COUNT(*)::int FROM workers w WHERE w.team_id=t.id AND w.is_deleted=FALSE) AS worker_count
     FROM teams t ${where} ORDER BY t.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, offset]
  );
  res.json({ items: r.rows, total: totalR.rows[0].c, page, pageSize });
});

router.post('/teams', requireRoles('boss', 'manager'), async (req, res) => {
  const b = req.body || {};
  assertRequired(b.name, '班组名称');
  const r = await query(
    `INSERT INTO teams (name, leader_name, phone) VALUES ($1,$2,$3) RETURNING *`,
    [b.name.trim(), b.leader_name || null, b.phone || null]
  );
  await writeAudit(req, { action: 'create', entity_type: 'team', entity_id: r.rows[0].id, after: r.rows[0] });
  res.status(201).json(r.rows[0]);
});

router.put('/teams/:id', requireRoles('boss', 'manager'), async (req, res) => {
  const id = Number(req.params.id);
  const old = await query(`SELECT * FROM teams WHERE id=$1 AND is_deleted=FALSE`, [id]);
  if (!old.rows.length) throw new HttpError(404, '班组不存在');
  const b = req.body || {};
  assertRequired(b.name !== undefined ? b.name : old.rows[0].name, '班组名称');
  const r = await query(
    `UPDATE teams SET name=$1, leader_name=$2, phone=$3 WHERE id=$4 RETURNING *`,
    [
      b.name !== undefined ? b.name.trim() : old.rows[0].name,
      b.leader_name !== undefined ? b.leader_name : old.rows[0].leader_name,
      b.phone !== undefined ? b.phone : old.rows[0].phone,
      id,
    ]
  );
  await writeAudit(req, { action: 'update', entity_type: 'team', entity_id: id, before: old.rows[0], after: r.rows[0] });
  res.json(r.rows[0]);
});

router.delete('/teams/:id', requireRoles('boss', 'manager'), async (req, res) => {
  const id = Number(req.params.id);
  const old = await query(`SELECT * FROM teams WHERE id=$1 AND is_deleted=FALSE`, [id]);
  if (!old.rows.length) throw new HttpError(404, '班组不存在');
  await query(`UPDATE teams SET is_deleted=TRUE WHERE id=$1`, [id]);
  await writeAudit(req, { action: 'delete', entity_type: 'team', entity_id: id, before: old.rows[0], after: { is_deleted: true } });
  res.json({ ok: true });
});

// ================= 工人 =================
router.get('/workers', async (req, res) => {
  const { page, pageSize, offset } = parsePagination(req, 50);
  const params: any[] = [];
  let where = `WHERE w.is_deleted=FALSE`;
  if (req.query.team_id) {
    params.push(Number(req.query.team_id));
    where += ` AND w.team_id=$${params.length}`;
  }
  if (req.query.keyword) {
    params.push(`%${req.query.keyword}%`);
    where += ` AND (w.name ILIKE $${params.length} OR w.id_card ILIKE $${params.length})`;
  }
  const totalR = await query(`SELECT COUNT(*)::int AS c FROM workers w ${where}`, params);
  const r = await query(
    `SELECT w.*, t.name AS team_name FROM workers w LEFT JOIN teams t ON t.id=w.team_id
     ${where} ORDER BY w.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, offset]
  );
  res.json({
    items: r.rows.map((w) => ({
      ...w, id_card_masked: maskIdCard(w.id_card, req.user!.role),
      id_card: maskIdCard(w.id_card, req.user!.role),
      daily_wage: round2(w.daily_wage),
    })),
    total: totalR.rows[0].c, page, pageSize,
  });
});

router.post('/workers', requireRoles('boss', 'manager'), async (req, res) => {
  const b = req.body || {};
  assertRequired(b.name, '工人姓名');
  if (b.team_id) {
    const t = await query(`SELECT id FROM teams WHERE id=$1 AND is_deleted=FALSE`, [b.team_id]);
    if (!t.rows.length) throw new HttpError(400, '班组不存在');
  }
  const wage = round2(toNum(b.daily_wage ?? 0, '日薪'));
  if (Number(wage) < 0) throw new HttpError(400, '日薪不能为负');
  const r = await query(
    `INSERT INTO workers (team_id, name, id_card, work_type, daily_wage, entry_date, leave_date)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [
      b.team_id || null, b.name.trim(), b.id_card || null, b.work_type || null, wage,
      isDate(b.entry_date) ? b.entry_date : null,
      isDate(b.leave_date) ? b.leave_date : null,
    ]
  );
  await writeAudit(req, { action: 'create', entity_type: 'worker', entity_id: r.rows[0].id, after: r.rows[0] });
  res.status(201).json({ ...r.rows[0], daily_wage: round2(r.rows[0].daily_wage) });
});

router.put('/workers/:id', requireRoles('boss', 'manager'), async (req, res) => {
  const id = Number(req.params.id);
  const old = await query(`SELECT * FROM workers WHERE id=$1 AND is_deleted=FALSE`, [id]);
  if (!old.rows.length) throw new HttpError(404, '工人不存在');
  const w = old.rows[0];
  const b = req.body || {};
  if (b.team_id) {
    const t = await query(`SELECT id FROM teams WHERE id=$1 AND is_deleted=FALSE`, [b.team_id]);
    if (!t.rows.length) throw new HttpError(400, '班组不存在');
  }
  const wage = b.daily_wage !== undefined ? round2(toNum(b.daily_wage, '日薪')) : round2(w.daily_wage);
  if (Number(wage) < 0) throw new HttpError(400, '日薪不能为负');
  const r = await query(
    `UPDATE workers SET team_id=$1, name=$2, id_card=$3, work_type=$4, daily_wage=$5, entry_date=$6, leave_date=$7
     WHERE id=$8 RETURNING *`,
    [
      b.team_id !== undefined ? b.team_id || null : w.team_id,
      b.name !== undefined ? b.name.trim() : w.name,
      b.id_card !== undefined ? b.id_card || null : w.id_card,
      b.work_type !== undefined ? b.work_type || null : w.work_type,
      wage,
      b.entry_date !== undefined ? (isDate(b.entry_date) ? b.entry_date : null) : w.entry_date,
      b.leave_date !== undefined ? (isDate(b.leave_date) ? b.leave_date : null) : w.leave_date,
      id,
    ]
  );
  await writeAudit(req, { action: 'update', entity_type: 'worker', entity_id: id, before: w, after: r.rows[0] });
  res.json({ ...r.rows[0], daily_wage: round2(r.rows[0].daily_wage) });
});

router.delete('/workers/:id', requireRoles('boss', 'manager'), async (req, res) => {
  const id = Number(req.params.id);
  const old = await query(`SELECT * FROM workers WHERE id=$1 AND is_deleted=FALSE`, [id]);
  if (!old.rows.length) throw new HttpError(404, '工人不存在');
  await query(`UPDATE workers SET is_deleted=TRUE WHERE id=$1`, [id]);
  await writeAudit(req, { action: 'delete', entity_type: 'worker', entity_id: id, before: old.rows[0], after: { is_deleted: true } });
  res.json({ ok: true });
});

router.get('/workers/:id', async (req, res) => {
  const id = Number(req.params.id);
  const wr = await query(
    `SELECT w.*, t.name AS team_name FROM workers w LEFT JOIN teams t ON t.id=w.team_id
     WHERE w.id=$1 AND w.is_deleted=FALSE`,
    [id]
  );
  if (!wr.rows.length) throw new HttpError(404, '工人不存在');
  const w = wr.rows[0];
  const attendance = await query(
    `SELECT a.*, p.name AS project_name, z.name AS zone_name, z.work_type,
            f.name AS floor_name, b.name AS building_name,
            (a.days * a.daily_wage) AS amount
     FROM attendance a
     LEFT JOIN projects p ON p.id=a.project_id
     LEFT JOIN zones z ON z.id=a.zone_id
     LEFT JOIN floors f ON f.id=z.floor_id
     LEFT JOIN buildings b ON b.id=f.building_id
     WHERE a.worker_id=$1 AND a.is_deleted=FALSE
     ORDER BY a.work_date DESC, a.id DESC LIMIT 500`,
    [id]
  );
  const payments = await query(
    `SELECT wp.*, p.name AS project_name, t.name AS team_name, u.real_name AS handler_name
     FROM wage_payments wp
     LEFT JOIN projects p ON p.id=wp.project_id
     LEFT JOIN teams t ON t.id=wp.team_id
     LEFT JOIN users u ON u.id=wp.handler_user_id
     WHERE wp.worker_id=$1 AND wp.is_deleted=FALSE
     ORDER BY wp.pay_date DESC, wp.id DESC LIMIT 500`,
    [id]
  );
  const dayRows = attendance.rows.map((a: any) => ({ ...a, days: round2(a.days), daily_wage: round2(a.daily_wage), amount: round2(a.amount) }));
  const payRows = payments.rows.map((p: any) => ({ ...p, amount: round2(p.amount) }));
  const dayTotal = sum(dayRows.map((a: any) => a.amount));
  const wagePaid = sum(payRows.filter((p: any) => p.pay_type === 'wage').map((p: any) => p.amount));
  const advance = sum(payRows.filter((p: any) => p.pay_type === 'advance').map((p: any) => p.amount));
  res.json({
    worker: {
      ...w,
      id_card: maskIdCard(w.id_card, req.user!.role),
      id_card_masked: maskIdCard(w.id_card, req.user!.role),
      daily_wage: round2(w.daily_wage),
    },
    attendance: dayRows,
    payments: payRows,
    summary: {
      day_work_due: round2(dayTotal),
      wage_paid: round2(wagePaid),
      advance: round2(advance),
      balance: round2(dayTotal.minus(wagePaid).minus(advance)),
      note: '包干产值按班组统一结算，未按个人拆分',
    },
  });
});

// ================= 班组包干单价（pm/technician 403） =================
router.get('/projects/:id/team-rates', requireRoles('boss', 'manager'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const r = await query(
    `SELECT tr.*, t.name AS team_name FROM team_rates tr JOIN teams t ON t.id=tr.team_id
     WHERE tr.project_id=$1 AND tr.is_deleted=FALSE ORDER BY tr.id`,
    [project.id]
  );
  res.json({ items: r.rows.map((x) => ({ ...x, unit_price: round2(x.unit_price) })) });
});

router.post('/projects/:id/team-rates', requireRoles('boss', 'manager'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const raw = Array.isArray(req.body?.rates) ? req.body.rates : [req.body || {}];
  const saved: any[] = [];
  for (const b of raw) {
    assertRequired(b.team_id, '班组');
    assertRequired(b.work_type, '工种');
    const team = await query(`SELECT id FROM teams WHERE id=$1 AND is_deleted=FALSE`, [b.team_id]);
    if (!team.rows.length) throw new HttpError(400, '班组不存在');
    const price = round2(toNum(b.unit_price, '班组单价'));
    if (Number(price) < 0) throw new HttpError(400, '班组单价不能为负');
    const r = await query(
      `INSERT INTO team_rates (project_id, team_id, work_type, unit_price)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (project_id, team_id, work_type)
       DO UPDATE SET unit_price=EXCLUDED.unit_price, is_deleted=FALSE
       RETURNING *`,
      [project.id, b.team_id, String(b.work_type).trim(), price]
    );
    saved.push(r.rows[0]);
  }
  await writeAudit(req, { action: 'save_team_rates', entity_type: 'team_rate', after: saved, project_id: project.id });
  res.status(201).json({ items: saved.map((x) => ({ ...x, unit_price: round2(x.unit_price) })) });
});

// ================= 考勤（日工） =================
router.get('/projects/:id/attendance', async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const { page, pageSize, offset } = parsePagination(req, 20);
  const params: any[] = [project.id];
  let extra = '';
  if (req.query.team_id) { params.push(Number(req.query.team_id)); extra += ` AND w.team_id=$${params.length}`; }
  if (req.query.zone_id) { params.push(Number(req.query.zone_id)); extra += ` AND a.zone_id=$${params.length}`; }
  const from = `FROM attendance a JOIN workers w ON w.id=a.worker_id
    LEFT JOIN teams t ON t.id=w.team_id
    LEFT JOIN zones z ON z.id=a.zone_id
    WHERE a.project_id=$1 AND a.is_deleted=FALSE ${extra}`;
  const totalR = await query(`SELECT COUNT(*)::int AS c, COALESCE(SUM(a.days),0) days, COALESCE(SUM(a.days*a.daily_wage),0) amount ${from}`, params);
  const r = await query(
    `SELECT a.*, w.name AS worker_name, w.team_id, t.name AS team_name, z.name AS zone_name,
            (a.days*a.daily_wage) AS amount
     ${from} ORDER BY a.work_date DESC, a.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, offset]
  );
  res.json({
    items: r.rows.map((x) => ({ ...x, days: round2(x.days), daily_wage: round2(x.daily_wage), amount: round2(x.amount) })),
    total: totalR.rows[0].c,
    total_days: round2(totalR.rows[0].days),
    total_amount: round2(totalR.rows[0].amount),
    page, pageSize,
  });
});

router.post('/attendance', requireRoles('boss', 'manager', 'pm'), async (req, res) => {
  const b = req.body || {};
  assertRequired(b.project_id, '项目');
  const project = await resolveProject(req, b.project_id);
  const entries: any[] = Array.isArray(b.workers)
    ? b.workers.map((w: any) => ({
        worker_id: w.worker_id, days: w.days ?? b.days, daily_wage: w.daily_wage ?? b.daily_wage,
        work_date: w.work_date || b.work_date, note: w.note ?? b.note,
      }))
    : [{ worker_id: b.worker_id, days: b.days, daily_wage: b.daily_wage, work_date: b.work_date, note: b.note }];
  if (!entries.length) throw new HttpError(400, '请选择工人');
  const workDate = b.work_date || entries[0].work_date;
  if (!isDate(workDate)) throw new HttpError(400, '出勤日期格式不正确');
  let zone: any = null;
  if (b.zone_id) {
    const zr = await query(
      `SELECT z.*, bl.project_id FROM zones z JOIN floors f ON f.id=z.floor_id JOIN buildings bl ON bl.id=f.building_id
       WHERE z.id=$1 AND bl.project_id=$2 AND z.is_deleted=FALSE`,
      [b.zone_id, project.id]
    );
    if (!zr.rows.length) throw new HttpError(400, '区域不存在或不属于该项目');
    zone = zr.rows[0];
  }
  let completedQuantity: string | null = null;
  if (b.completed_quantity !== undefined && b.completed_quantity !== null && b.completed_quantity !== '') {
    if (!zone) throw new HttpError(400, '日工同步区域进度时必须选择区域');
    completedQuantity = round2(toNum(b.completed_quantity, '区域完成面积'));
    if (Number(completedQuantity) <= 0) throw new HttpError(400, '区域完成面积必须大于0');
  }

  const result = await withTransaction(async (client) => {
    const rows: any[] = [];
    let overWarning: string | null = null;
    let firstTeamId: number | null = b.team_id || null;
    for (const e of entries) {
      assertRequired(e.worker_id, '工人');
      const wr = await query(`SELECT * FROM workers WHERE id=$1 AND is_deleted=FALSE`, [e.worker_id], client);
      if (!wr.rows.length) throw new HttpError(400, `工人 ${e.worker_id} 不存在`);
      const worker = wr.rows[0];
      if (!firstTeamId && worker.team_id) firstTeamId = worker.team_id;
      const days = toNum(e.days, '出勤天数');
      if (days <= 0) throw new HttpError(400, '出勤天数必须大于0');
      if (days > 99) throw new HttpError(400, '出勤天数超出范围');
      const dailyWage = e.daily_wage !== undefined && e.daily_wage !== null && e.daily_wage !== ''
        ? toNum(e.daily_wage, '日薪') : Number(worker.daily_wage);
      if (dailyWage < 0) throw new HttpError(400, '日薪不能为负');
      const ed = e.work_date && isDate(e.work_date) ? e.work_date : workDate;
      const ar = await query(
        `INSERT INTO attendance (worker_id, project_id, zone_id, work_date, days, daily_wage, note, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
        [worker.id, project.id, zone ? zone.id : null, ed, round2(days), round2(dailyWage), e.note || null, req.user!.id],
        client
      );
      rows.push(ar.rows[0]);
    }
    let progressRecord: any = null;
    if (completedQuantity && zone) {
      const cumR = await query(
        `SELECT COALESCE(SUM(completed_quantity),0) AS q FROM progress_records WHERE zone_id=$1 AND is_deleted=FALSE`,
        [zone.id], client
      );
      const newCum = D(cumR.rows[0].q).plus(completedQuantity);
      if (newCum.greaterThan(D(zone.total_quantity))) {
        overWarning = `区域进度累计 ${round2(newCum)} 超过图纸总量 ${round2(zone.total_quantity)} ㎡，建议核对图纸总量或办理改量`;
      }
      if (firstTeamId) {
        const team = await query(`SELECT id FROM teams WHERE id=$1 AND is_deleted=FALSE`, [firstTeamId], client);
        if (!team.rows.length) firstTeamId = null;
      }
      const teamId = firstTeamId || zone.team_id || null;
      if (!teamId) throw new HttpError(400, '日工进度同步需要指定施工班组（工人须归属班组）');
      const pr = await query(
        `INSERT INTO progress_records (zone_id, team_id, record_date, completed_quantity, reporter_user_id, note, attendance_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [zone.id, teamId, workDate, completedQuantity, req.user!.id, `日工出勤同步（${rows.length}人）`, rows[0].id],
        client
      );
      progressRecord = pr.rows[0];
    }
    return { items: rows, progress_record: progressRecord, overWarning };
  });
  await writeAudit(req, {
    action: 'create', entity_type: 'attendance', entity_id: result.items.map((x) => x.id).join(','),
    after: { items: result.items, progress_record: result.progress_record }, project_id: project.id,
  });
  res.status(201).json({
    items: result.items.map((x) => ({ ...x, days: round2(x.days), daily_wage: round2(x.daily_wage) })),
    progress_record: result.progress_record
      ? { ...result.progress_record, completed_quantity: round2(result.progress_record.completed_quantity) }
      : null,
    synced_quantity: completedQuantity,
    warning: result.overWarning,
    message: result.progress_record
      ? `已录入 ${result.items.length} 条出勤并同步区域进度 ${completedQuantity} ㎡${result.overWarning ? '（' + result.overWarning + '）' : ''}`
      : `已录入 ${result.items.length} 条出勤记录`,
  });
});

// ================= 班组结算 =================
async function computeTeamSettlement(projectId: number, teamId?: number) {
  const teamParams: any[] = [];
  let teamWhere = `WHERE t.is_deleted=FALSE`;
  if (teamId) { teamParams.push(teamId); teamWhere += ` AND t.id=$${teamParams.length}`; }
  const teams = await query(`SELECT t.* FROM teams t ${teamWhere} ORDER BY t.id`, teamParams);

  const pkg = await query(
    `SELECT pr.team_id, z.work_type, SUM(pr.completed_quantity) AS quantity
     FROM progress_records pr
     JOIN zones z ON z.id=pr.zone_id AND z.is_deleted=FALSE
     JOIN floors f ON f.id=z.floor_id AND f.is_deleted=FALSE
     JOIN buildings b ON b.id=f.building_id AND b.is_deleted=FALSE
     WHERE b.project_id=$1 AND pr.is_deleted=FALSE AND pr.attendance_id IS NULL AND pr.team_id IS NOT NULL
     GROUP BY pr.team_id, z.work_type`,
    [projectId]
  );
  const rates = await query(
    `SELECT team_id, work_type, unit_price FROM team_rates WHERE project_id=$1 AND is_deleted=FALSE`,
    [projectId]
  );
  const rateMap = new Map<string, string>();
  for (const r of rates.rows) rateMap.set(`${r.team_id}|${r.work_type}`, r.unit_price);

  const day = await query(
    `SELECT w.team_id, SUM(a.days) AS days, SUM(a.days * a.daily_wage) AS amount
     FROM attendance a JOIN workers w ON w.id=a.worker_id
     WHERE a.project_id=$1 AND a.is_deleted=FALSE AND w.is_deleted=FALSE
     GROUP BY w.team_id`,
    [projectId]
  );
  const dayMap = new Map<number, any>();
  for (const r of day.rows) dayMap.set(r.team_id, r);

  const wages = await query(
    `SELECT team_id,
       SUM(CASE WHEN pay_type='wage' THEN amount ELSE 0 END) AS wage_paid,
       SUM(CASE WHEN pay_type='advance' THEN amount ELSE 0 END) AS advance
     FROM wage_payments WHERE project_id=$1 AND is_deleted=FALSE GROUP BY team_id`,
    [projectId]
  );
  const wageMap = new Map<number, any>();
  for (const r of wages.rows) wageMap.set(r.team_id, r);

  const items = teams.rows.map((t) => {
    const packageDetails: any[] = [];
    let packageQty = D(0);
    let packageAmount = D(0);
    const missingRateWorkTypes: string[] = [];
    for (const p of pkg.rows.filter((x) => x.team_id === t.id)) {
      const rate = rateMap.get(`${t.id}|${p.work_type}`);
      const qty = D(p.quantity);
      const amount = rate ? qty.times(rate) : D(0);
      if (!rate && qty.greaterThan(0)) missingRateWorkTypes.push(p.work_type);
      packageQty = packageQty.plus(qty);
      packageAmount = packageAmount.plus(amount);
      packageDetails.push({
        work_type: p.work_type, quantity: round2(qty),
        unit_price: rate ? round2(rate) : null,
        amount: round2(amount),
      });
    }
    const d = dayMap.get(t.id);
    const dayDays = D(d?.days || 0);
    const dayAmount = D(d?.amount || 0);
    const totalDue = packageAmount.plus(dayAmount);
    const w = wageMap.get(t.id);
    const wagePaid = D(w?.wage_paid || 0);
    const advance = D(w?.advance || 0);
    const balance = totalDue.minus(wagePaid).minus(advance);
    const warnings: string[] = [];
    if (wagePaid.greaterThan(totalDue)) warnings.push(`已发工资 ${round2(wagePaid)} 超过应得 ${round2(totalDue)}`);
    else if (wagePaid.plus(advance).greaterThan(totalDue)) warnings.push(`已发+借支 ${round2(wagePaid.plus(advance))} 超过应得 ${round2(totalDue)}`);
    if (missingRateWorkTypes.length) warnings.push(`未设置班组包干单价：${missingRateWorkTypes.join('、')}`);
    return {
      team_id: t.id, team_name: t.name, leader_name: t.leader_name, phone: t.phone,
      package_quantity: round2(packageQty),
      package_amount: round2(packageAmount),
      package_details: packageDetails,
      day_days: round2(dayDays),
      day_amount: round2(dayAmount),
      total_due: round2(totalDue),
      wage_paid: round2(wagePaid),
      advance: round2(advance),
      unpaid_balance: round2(balance),
      warnings,
    };
  });
  const totals = {
    package_amount: round2(sum(items.map((i) => i.package_amount))),
    day_amount: round2(sum(items.map((i) => i.day_amount))),
    total_due: round2(sum(items.map((i) => i.total_due))),
    wage_paid: round2(sum(items.map((i) => i.wage_paid))),
    advance: round2(sum(items.map((i) => i.advance))),
    unpaid_balance: round2(sum(items.map((i) => i.unpaid_balance))),
  };
  return { items, totals };
}

router.get('/projects/:id/team-settlement', requireRoles('boss', 'manager'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const teamId = req.query.team_id ? Number(req.query.team_id) : undefined;
  const data = await computeTeamSettlement(project.id, teamId);
  res.json({ ...data, project_id: project.id });
});

// ================= 工资发放 / 借支 =================
router.get('/projects/:id/wage-payments', async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const { page, pageSize, offset } = parsePagination(req, 20);
  const params: any[] = [project.id];
  let extra = '';
  if (req.query.team_id) { params.push(Number(req.query.team_id)); extra += ` AND wp.team_id=$${params.length}`; }
  if (req.query.pay_type) { params.push(String(req.query.pay_type)); extra += ` AND wp.pay_type=$${params.length}`; }
  const totalR = await query(`SELECT COUNT(*)::int AS c FROM wage_payments wp WHERE wp.project_id=$1 AND wp.is_deleted=FALSE ${extra}`, params);
  const r = await query(
    `SELECT wp.*, t.name AS team_name, w.name AS worker_name, u.real_name AS handler_name,
            cb.real_name AS created_by_name
     FROM wage_payments wp
     LEFT JOIN teams t ON t.id=wp.team_id
     LEFT JOIN workers w ON w.id=wp.worker_id
     LEFT JOIN users u ON u.id=wp.handler_user_id
     LEFT JOIN users cb ON cb.id=wp.created_by
     WHERE wp.project_id=$1 AND wp.is_deleted=FALSE ${extra}
     ORDER BY wp.pay_date DESC, wp.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, offset]
  );
  res.json({ items: r.rows.map((x) => ({ ...x, amount: round2(x.amount) })), total: totalR.rows[0].c, page, pageSize });
});

router.post('/projects/:id/wage-payments', requireRoles('boss', 'manager', 'pm'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const b = req.body || {};
  if (!['wage', 'advance'].includes(b.pay_type)) throw new HttpError(400, '类型必须为工资或借支');
  assertRequired(b.pay_date, '发放日期');
  if (!isDate(b.pay_date)) throw new HttpError(400, '发放日期格式不正确');
  const amount = round2(toNum(b.amount, '金额'));
  if (Number(amount) <= 0) throw new HttpError(400, '金额必须大于0');
  let worker: any = null;
  if (b.worker_id) {
    const wr = await query(`SELECT * FROM workers WHERE id=$1 AND is_deleted=FALSE`, [b.worker_id]);
    if (!wr.rows.length) throw new HttpError(400, '工人不存在');
    worker = wr.rows[0];
  }
  let teamId = b.team_id || worker?.team_id || null;
  if (!teamId) throw new HttpError(400, '必须选择班组');
  const tr = await query(`SELECT id FROM teams WHERE id=$1 AND is_deleted=FALSE`, [teamId]);
  if (!tr.rows.length) throw new HttpError(400, '班组不存在');
  if (worker && worker.team_id && Number(worker.team_id) !== Number(teamId)) {
    throw new HttpError(400, '工人不属于所选班组');
  }
  const r = await query(
    `INSERT INTO wage_payments (project_id, team_id, worker_id, pay_date, amount, pay_type, method, handler_user_id, note, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [project.id, teamId, b.worker_id || null, b.pay_date, amount, b.pay_type, b.method || null,
      b.handler_user_id || req.user!.id, b.note || null, req.user!.id]
  );
  await writeAudit(req, { action: 'create', entity_type: 'wage_payment', entity_id: r.rows[0].id, after: r.rows[0], project_id: project.id });
  const settlement = await computeTeamSettlement(project.id, Number(teamId));
  const team = settlement.items[0];
  let warning: string | null = null;
  if (team && team.warnings.length) warning = team.warnings.join('；');
  res.status(201).json({ ...r.rows[0], amount: round2(r.rows[0].amount), warning, team_settlement: team });
});

router.delete('/projects/:id/wage-payments/:wid', requireRoles('boss', 'manager'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const old = await query(`SELECT * FROM wage_payments WHERE id=$1 AND project_id=$2 AND is_deleted=FALSE`, [req.params.wid, project.id]);
  if (!old.rows.length) throw new HttpError(404, '记录不存在');
  await query(`UPDATE wage_payments SET is_deleted=TRUE WHERE id=$1`, [req.params.wid]);
  await writeAudit(req, { action: 'delete', entity_type: 'wage_payment', entity_id: req.params.wid, before: old.rows[0], after: { is_deleted: true }, project_id: project.id });
  res.json({ ok: true });
});

export default router;
