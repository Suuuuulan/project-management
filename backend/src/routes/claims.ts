import { Router } from 'express';
import { query, withTransaction } from '../db';
import { authenticate, requireRoles } from '../middleware/auth';
import { writeAudit } from '../middleware/audit';
import { assertRequired, HttpError, isDate, parsePagination, resolveProject, toNum } from '../utils/http';
import { D, mul, round2, sum } from '../utils/money';

const router = Router();

async function getUnitPrices(projectId: number, client?: any) {
  const r = await query(
    `SELECT ci.work_type, ci.unit_price
     FROM contract_items ci JOIN contracts c ON c.id=ci.contract_id
     WHERE c.project_id=$1 AND c.is_deleted=FALSE AND ci.is_deleted=FALSE`,
    [projectId], client
  );
  const map = new Map<string, string>();
  for (const row of r.rows) map.set(row.work_type, row.unit_price);
  return map;
}

async function resolveClaimProject(req: any, claimId: number) {
  const r = await query(`SELECT * FROM output_claims WHERE id=$1 AND is_deleted=FALSE`, [claimId]);
  if (!r.rows.length) throw new HttpError(404, '提报单不存在');
  const project = await resolveProject(req, r.rows[0].project_id);
  return { claim: r.rows[0], project };
}

router.get('/projects/:id/claims', async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const { page, pageSize, offset } = parsePagination(req, 20);
  const totalR = await query(
    `SELECT COUNT(*)::int AS c FROM output_claims WHERE project_id=$1 AND is_deleted=FALSE`,
    [project.id]
  );
  const r = await query(
    `SELECT oc.*, u.real_name AS created_by_name,
       COALESCE(iv.invoiced_total,0) AS invoiced_total,
       COALESCE(py.paid_total,0) AS paid_total,
       COALESCE(dd.deduction_total,0) AS deduction_total
     FROM output_claims oc
     LEFT JOIN users u ON u.id=oc.created_by
     LEFT JOIN (SELECT claim_id, SUM(amount) invoiced_total FROM invoices WHERE is_deleted=FALSE AND claim_id IS NOT NULL GROUP BY claim_id) iv ON iv.claim_id=oc.id
     LEFT JOIN (SELECT claim_id, SUM(amount) paid_total FROM payments WHERE is_deleted=FALSE AND claim_id IS NOT NULL GROUP BY claim_id) py ON py.claim_id=oc.id
     LEFT JOIN (SELECT claim_id, SUM(amount) deduction_total FROM deductions WHERE is_deleted=FALSE AND claim_id IS NOT NULL GROUP BY claim_id) dd ON dd.claim_id=oc.id
     WHERE oc.project_id=$1 AND oc.is_deleted=FALSE
     ORDER BY oc.claim_date DESC, oc.id DESC LIMIT $2 OFFSET $3`,
    [project.id, pageSize, offset]
  );
  res.json({
    items: r.rows.map((x) => ({
      ...x,
      claimed_amount: round2(x.claimed_amount),
      approved_amount: x.approved_amount === null ? null : round2(x.approved_amount),
      deduction_total: round2(x.deduction_total),
      net_approved_amount: x.approved_amount === null ? null : round2(D(x.approved_amount).minus(D(x.deduction_total))),
      invoiced_total: round2(x.invoiced_total),
      paid_total: round2(x.paid_total),
    })),
    total: totalR.rows[0].c, page, pageSize,
  });
});

router.post('/projects/:id/claims', requireRoles('boss', 'manager', 'pm'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const b = req.body || {};
  const claimType = b.claim_type;
  if (!['monthly', 'node'].includes(claimType)) throw new HttpError(400, '提报类型不合法');
  assertRequired(b.period_label, '提报期间/节点名称');
  const periodLabel = String(b.period_label).trim();
  const claimDate = isDate(b.claim_date) ? b.claim_date : new Date().toISOString().slice(0, 10);
  const priceMap = await getUnitPrices(project.id);
  let items: { zone_id: number; quantity: string; unit_price: string; amount: string }[] = [];

  if (claimType === 'monthly') {
    if (!/^\d{4}-\d{2}$/.test(periodLabel)) throw new HttpError(400, '月度提报期间格式应为 YYYY-MM');
    const [y, m] = periodLabel.split('-').map(Number);
    if (m < 1 || m > 12) throw new HttpError(400, '月份不合法');
    const start = `${periodLabel}-01`;
    const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
    const monthProgress = await query(
      `SELECT pr.zone_id, z.name AS zone_name, z.work_type, SUM(pr.completed_quantity) AS quantity
       FROM progress_records pr
       JOIN zones z ON z.id=pr.zone_id AND z.is_deleted=FALSE
       JOIN floors f ON f.id=z.floor_id AND f.is_deleted=FALSE
       JOIN buildings bl ON bl.id=f.building_id AND bl.is_deleted=FALSE
       WHERE bl.project_id=$1 AND pr.is_deleted=FALSE
         AND pr.record_date >= $2 AND pr.record_date < $3
       GROUP BY pr.zone_id, z.name, z.work_type
       ORDER BY pr.zone_id`,
      [project.id, start, next]
    );
    const already = await query(
      `SELECT oci.zone_id, SUM(oci.quantity) AS quantity
       FROM output_claim_items oci
       JOIN output_claims oc ON oc.id=oci.claim_id AND oc.is_deleted=FALSE
       WHERE oc.project_id=$1 AND oc.claim_type='monthly' AND oc.period_label=$2
       GROUP BY oci.zone_id`,
      [project.id, periodLabel]
    );
    const alreadyMap = new Map<number, any>();
    for (const a of already.rows) alreadyMap.set(a.zone_id, a.quantity);
    for (const mp of monthProgress.rows) {
      const delta = D(mp.quantity).minus(D(alreadyMap.get(mp.zone_id) || 0));
      if (delta.lessThanOrEqualTo(0)) continue;
      if (!priceMap.has(mp.work_type)) {
        throw new HttpError(400, `工种「${mp.work_type}」未设置合同单价`);
      }
      const unitPrice = round2(priceMap.get(mp.work_type)!);
      const qty = round2(delta);
      items.push({
        zone_id: mp.zone_id,
        quantity: qty,
        unit_price: unitPrice,
        amount: round2(mul(qty, unitPrice)),
      });
    }
    if (!items.length) {
      throw new HttpError(400, existingMonthly(already.rows.length) ? '该月完成量已全部提报' : '该月没有已完成进度');
    }
  } else {
    if (!Array.isArray(b.items) || !b.items.length) throw new HttpError(400, '节点提报必须选择区域并填写工程量');
    for (const it of b.items) {
      assertRequired(it.zone_id, '区域');
      const zoneR = await query(
        `SELECT z.*, bl.project_id FROM zones z
         JOIN floors f ON f.id=z.floor_id JOIN buildings bl ON bl.id=f.building_id
         WHERE z.id=$1 AND bl.project_id=$2 AND z.is_deleted=FALSE`,
        [it.zone_id, project.id]
      );
      if (!zoneR.rows.length) throw new HttpError(400, `区域 ${it.zone_id} 不属于该项目`);
      const zone = zoneR.rows[0];
      const quantity = round2(toNum(it.quantity, '工程量'));
      if (Number(quantity) <= 0) throw new HttpError(400, '工程量必须大于0');
      if (!priceMap.has(zone.work_type)) throw new HttpError(400, `工种「${zone.work_type}」未设置合同单价`);
      const unitPrice = round2(priceMap.get(zone.work_type)!);
      items.push({
        zone_id: zone.id,
        quantity,
        unit_price: unitPrice,
        amount: round2(mul(quantity, unitPrice)),
      });
    }
  }

  const claimedAmount = round2(sum(items.map((i) => i.amount)));
  const created = await withTransaction(async (client) => {
    const c = await query(
      `INSERT INTO output_claims (project_id, claim_type, period_label, claim_date, claimed_amount, status, created_by)
       VALUES ($1,$2,$3,$4,$5,'submitted',$6) RETURNING *`,
      [project.id, claimType, periodLabel, claimDate, claimedAmount, req.user!.id],
      client
    );
    const claim = c.rows[0];
    for (const it of items) {
      await query(
        `INSERT INTO output_claim_items (claim_id, zone_id, quantity, unit_price, amount)
         VALUES ($1,$2,$3,$4,$5)`,
        [claim.id, it.zone_id, it.quantity, it.unit_price, it.amount],
        client
      );
    }
    return claim;
  });
  const result = { ...created, claimed_amount: round2(created.claimed_amount), items };
  await writeAudit(req, { action: 'create', entity_type: 'output_claim', entity_id: created.id, after: result, project_id: project.id });
  res.status(201).json(result);
});

function existingMonthly(count: number) {
  return count > 0;
}

router.get('/claims/:id', async (req, res) => {
  const { claim } = await resolveClaimProject(req, Number(req.params.id));
  const items = await query(
    `SELECT oci.*, z.name AS zone_name, z.work_type, f.name AS floor_name, b.name AS building_name
     FROM output_claim_items oci
     JOIN zones z ON z.id=oci.zone_id
     JOIN floors f ON f.id=z.floor_id
     JOIN buildings b ON b.id=f.building_id
     WHERE oci.claim_id=$1 ORDER BY oci.id`,
    [claim.id]
  );
  const docs = await query(
    `SELECT d.*, u.real_name AS uploaded_by_name FROM documents d
     LEFT JOIN users u ON u.id=d.uploaded_by
     WHERE d.claim_id=$1 AND d.is_deleted=FALSE ORDER BY d.id DESC`,
    [claim.id]
  );
  const invoices = await query(`SELECT * FROM invoices WHERE claim_id=$1 AND is_deleted=FALSE ORDER BY id`, [claim.id]);
  const payments = await query(`SELECT * FROM payments WHERE claim_id=$1 AND is_deleted=FALSE ORDER BY id`, [claim.id]);
  const deductions = await query(
    `SELECT d.*, t.name AS team_name, COALESCE(w.name, d.person_name) AS worker_name, u.real_name AS created_by_name
     FROM deductions d
     JOIN teams t ON t.id=d.team_id
     LEFT JOIN workers w ON w.id=d.worker_id
     LEFT JOIN users u ON u.id=d.created_by
     WHERE d.claim_id=$1 AND d.is_deleted=FALSE ORDER BY d.deduct_date DESC, d.id DESC`,
    [claim.id]
  );
  const deductionTotal = sum(deductions.rows.map((x: any) => x.amount));
  res.json({
    ...claim,
    claimed_amount: round2(claim.claimed_amount),
    approved_amount: claim.approved_amount === null ? null : round2(claim.approved_amount),
    deduction_total: round2(deductionTotal),
    net_approved_amount: claim.approved_amount === null ? null : round2(D(claim.approved_amount).minus(deductionTotal)),
    items: items.rows.map((x: any) => ({ ...x, quantity: round2(x.quantity), unit_price: round2(x.unit_price), amount: round2(x.amount) })),
    documents: docs.rows,
    deductions: deductions.rows.map((x: any) => ({ ...x, amount: round2(x.amount) })),
    invoices: invoices.rows.map((x: any) => ({ ...x, amount: round2(x.amount) })),
    payments: payments.rows.map((x: any) => ({ ...x, amount: round2(x.amount) })),
  });
});

router.post('/claims/:id/approve', requireRoles('boss', 'manager'), async (req, res) => {
  const { claim, project } = await resolveClaimProject(req, Number(req.params.id));
  if (claim.status !== 'submitted') throw new HttpError(400, '仅待核定状态的提报单可以录入核定');
  const b = req.body || {};
  assertRequired(b.approved_amount, '核定金额');
  const approvedAmount = round2(toNum(b.approved_amount, '核定金额'));
  if (Number(approvedAmount) < 0) throw new HttpError(400, '核定金额不能为负');
  const approvedDate = isDate(b.approved_date) ? b.approved_date : new Date().toISOString().slice(0, 10);
  const r = await query(
    `UPDATE output_claims SET approved_amount=$1, approved_date=$2, status='approved' WHERE id=$3 RETURNING *`,
    [approvedAmount, approvedDate, claim.id]
  );
  await writeAudit(req, {
    action: 'approve', entity_type: 'output_claim', entity_id: claim.id,
    before: { status: claim.status, approved_amount: claim.approved_amount },
    after: { status: 'approved', approved_amount: approvedAmount, approved_date: approvedDate },
    project_id: project.id,
  });
  res.json({ ...r.rows[0], approved_amount: round2(r.rows[0].approved_amount) });
});

export default router;
