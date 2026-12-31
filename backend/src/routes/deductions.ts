import { Router } from 'express';
import { query } from '../db';
import { requireRoles } from '../middleware/auth';
import { writeAudit } from '../middleware/audit';
import { assertRequired, HttpError, isDate, parsePagination, resolveProject, toNum } from '../utils/http';
import { D, round2 } from '../utils/money';

const router = Router();

async function syncClaimStatus(claimId: number | null) {
  if (!claimId) return;
  const cR = await query(`SELECT * FROM output_claims WHERE id=$1 AND is_deleted=FALSE`, [claimId]);
  if (!cR.rows.length) return;
  const c = cR.rows[0];
  if (!['invoiced', 'partial_paid', 'paid'].includes(c.status)) return;
  const paidR = await query(`SELECT COALESCE(SUM(amount),0) AS paid FROM payments WHERE claim_id=$1 AND is_deleted=FALSE`, [claimId]);
  const ddR = await query(`SELECT COALESCE(SUM(amount),0) AS total FROM deductions WHERE claim_id=$1 AND is_deleted=FALSE`, [claimId]);
  const netApproved = D(c.approved_amount || 0).minus(D(ddR.rows[0].total));
  const paid = D(paidR.rows[0].paid);
  const status = paid.greaterThanOrEqualTo(netApproved) ? 'paid' : paid.greaterThan(0) ? 'partial_paid' : 'invoiced';
  await query(`UPDATE output_claims SET status=$1 WHERE id=$2`, [status, claimId]);
}

async function validateDeductionRefs(projectId: number, b: any, old?: any) {
  const teamId = b.team_id !== undefined ? b.team_id : old?.team_id;
  if (!teamId) throw new HttpError(400, '必须选择班组');
  const teamR = await query(`SELECT * FROM teams WHERE id=$1 AND is_deleted=FALSE`, [teamId]);
  if (!teamR.rows.length) throw new HttpError(400, '班组不存在');
  const team = teamR.rows[0];

  let claimId: number | null = b.claim_id !== undefined ? (b.claim_id || null) : (old?.claim_id || null);
  let claim: any = null;
  if (claimId) {
    const cr = await query(`SELECT * FROM output_claims WHERE id=$1 AND project_id=$2 AND is_deleted=FALSE`, [claimId, projectId]);
    if (!cr.rows.length) throw new HttpError(400, '关联的产值提报单不存在或不属于该项目');
    claim = cr.rows[0];
  }

  let workerId: number | null = b.worker_id !== undefined ? (b.worker_id || null) : (old?.worker_id || null);
  let worker: any = null;
  if (workerId) {
    const wr = await query(`SELECT * FROM workers WHERE id=$1 AND is_deleted=FALSE`, [workerId]);
    if (!wr.rows.length) throw new HttpError(400, '责任人（工人）不存在');
    worker = wr.rows[0];
    if (worker.team_id && Number(worker.team_id) !== Number(teamId)) {
      throw new HttpError(400, '所选工人不属于该班组');
    }
  }
  const personName = String(
    b.person_name !== undefined ? (b.person_name || '') : (old?.person_name || '')
  ).trim() || (worker ? worker.name : '');
  if (!personName) throw new HttpError(400, '必须选择工人或填写责任人姓名');

  const deductType = String(
    b.deduct_type !== undefined ? (b.deduct_type || '') : (old?.deduct_type || '罚款/扣款')
  ).trim() || '罚款/扣款';
  const reason = String(b.reason !== undefined ? (b.reason || '') : (old?.reason || '')).trim();
  if (!reason) throw new HttpError(400, '必须填写扣款原因');

  const amount = round2(toNum(b.amount !== undefined ? b.amount : old?.amount, '扣款金额'));
  if (Number(amount) <= 0) throw new HttpError(400, '扣款金额必须大于0');

  const rawDate = b.deduct_date !== undefined ? b.deduct_date : old?.deduct_date;
  const deductDate = isDate(rawDate) ? rawDate : new Date().toISOString().slice(0, 10);

  return {
    team, worker, claim, claimId, workerId, teamId: Number(teamId), personName, deductType,
    reason, amount, deductDate, note: b.note !== undefined ? (b.note || null) : (old?.note || null),
  };
}

router.get('/projects/:id/deductions', async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const { page, pageSize, offset } = parsePagination(req, 20);
  const params: any[] = [project.id];
  let where = `WHERE d.project_id=$1 AND d.is_deleted=FALSE`;
  if (req.query.claim_id) { params.push(Number(req.query.claim_id)); where += ` AND d.claim_id=$${params.length}`; }
  if (req.query.team_id) { params.push(Number(req.query.team_id)); where += ` AND d.team_id=$${params.length}`; }
  if (req.query.worker_id) { params.push(Number(req.query.worker_id)); where += ` AND d.worker_id=$${params.length}`; }
  const countR = await query(`SELECT COUNT(*)::int AS c FROM deductions d ${where}`, params);
  const r = await query(
    `SELECT d.*, t.name AS team_name, COALESCE(w.name, d.person_name) AS worker_name,
            oc.period_label AS claim_period, u.real_name AS created_by_name
     FROM deductions d
     JOIN teams t ON t.id=d.team_id
     LEFT JOIN workers w ON w.id=d.worker_id
     LEFT JOIN output_claims oc ON oc.id=d.claim_id
     LEFT JOIN users u ON u.id=d.created_by
     ${where} ORDER BY d.deduct_date DESC, d.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, offset]
  );
  const totalR = await query(
    `SELECT COALESCE(SUM(amount),0) AS total_amount FROM deductions WHERE project_id=$1 AND is_deleted=FALSE`,
    [project.id]
  );
  const byTeam = await query(
    `SELECT d.team_id, t.name AS team_name, COUNT(*)::int AS count, SUM(d.amount) AS amount
     FROM deductions d JOIN teams t ON t.id=d.team_id
     WHERE d.project_id=$1 AND d.is_deleted=FALSE
     GROUP BY d.team_id, t.name ORDER BY amount DESC`,
    [project.id]
  );
  const byPerson = await query(
    `SELECT d.team_id, t.name AS team_name, d.worker_id,
            COALESCE(w.name, d.person_name) AS person_name,
            COUNT(*)::int AS count, SUM(d.amount) AS amount
     FROM deductions d
     JOIN teams t ON t.id=d.team_id
     LEFT JOIN workers w ON w.id=d.worker_id
     WHERE d.project_id=$1 AND d.is_deleted=FALSE
     GROUP BY d.team_id, t.name, d.worker_id, COALESCE(w.name, d.person_name)
     ORDER BY amount DESC`,
    [project.id]
  );
  res.json({
    items: r.rows.map((x) => ({ ...x, amount: round2(x.amount) })),
    total: countR.rows[0].c,
    total_amount: round2(totalR.rows[0].total_amount),
    by_team: byTeam.rows.map((x) => ({ ...x, amount: round2(x.amount) })),
    by_person: byPerson.rows.map((x) => ({ ...x, amount: round2(x.amount) })),
    page, pageSize,
  });
});

router.post('/projects/:id/deductions', requireRoles('boss', 'manager', 'pm'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const b = req.body || {};
  assertRequired(b.team_id, '班组');
  assertRequired(b.amount, '扣款金额');
  assertRequired(b.reason, '扣款原因');
  const v = await validateDeductionRefs(project.id, b);
  const r = await query(
    `INSERT INTO deductions (project_id, claim_id, team_id, worker_id, person_name, deduct_type, deduct_date, amount, reason, note, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [
      project.id, v.claimId, v.teamId, v.workerId, v.personName, v.deductType,
      v.deductDate, v.amount, v.reason, v.note, req.user!.id,
    ]
  );
  const row = { ...r.rows[0], amount: round2(r.rows[0].amount) };
  await syncClaimStatus(v.claimId);
  await writeAudit(req, {
    action: 'create', entity_type: 'deduction', entity_id: row.id,
    after: { ...row, team_name: v.team.name, worker_name: v.personName, claim_period: v.claim?.period_label || null },
    project_id: project.id,
  });
  res.status(201).json(row);
});

router.put('/projects/:id/deductions/:did', requireRoles('boss', 'manager', 'pm'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const oldR = await query(
    `SELECT * FROM deductions WHERE id=$1 AND project_id=$2 AND is_deleted=FALSE`,
    [req.params.did, project.id]
  );
  if (!oldR.rows.length) throw new HttpError(404, '罚款/扣款记录不存在');
  const old = oldR.rows[0];
  const v = await validateDeductionRefs(project.id, req.body || {}, old);
  const r = await query(
    `UPDATE deductions SET claim_id=$1, team_id=$2, worker_id=$3, person_name=$4, deduct_type=$5,
       deduct_date=$6, amount=$7, reason=$8, note=$9 WHERE id=$10 RETURNING *`,
    [v.claimId, v.teamId, v.workerId, v.personName, v.deductType, v.deductDate, v.amount, v.reason, v.note, old.id]
  );
  const row = { ...r.rows[0], amount: round2(r.rows[0].amount) };
  await syncClaimStatus(v.claimId);
  if (old.claim_id && Number(old.claim_id) !== Number(v.claimId)) await syncClaimStatus(old.claim_id);
  await writeAudit(req, {
    action: 'update', entity_type: 'deduction', entity_id: old.id,
    before: old, after: row, project_id: project.id,
  });
  res.json(row);
});

router.delete('/projects/:id/deductions/:did', requireRoles('boss', 'manager', 'pm'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const oldR = await query(
    `SELECT * FROM deductions WHERE id=$1 AND project_id=$2 AND is_deleted=FALSE`,
    [req.params.did, project.id]
  );
  if (!oldR.rows.length) throw new HttpError(404, '罚款/扣款记录不存在');
  await query(`UPDATE deductions SET is_deleted=TRUE WHERE id=$1`, [oldR.rows[0].id]);
  await syncClaimStatus(oldR.rows[0].claim_id || null);
  await writeAudit(req, {
    action: 'delete', entity_type: 'deduction', entity_id: oldR.rows[0].id,
    before: oldR.rows[0], after: { is_deleted: true }, project_id: project.id,
  });
  res.json({ ok: true });
});

export default router;
