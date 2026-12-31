import { Router } from 'express';
import { query } from '../db';
import { authenticate, requireRoles } from '../middleware/auth';
import { writeAudit } from '../middleware/audit';
import { assertRequired, HttpError, isDate, parsePagination, resolveProject, toNum } from '../utils/http';
import { D, round2 } from '../utils/money';

const router = Router();

// ================= 发票 =================
router.get('/projects/:id/invoices', async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const { page, pageSize, offset } = parsePagination(req, 20);
  const totalR = await query(`SELECT COUNT(*)::int AS c FROM invoices WHERE project_id=$1 AND is_deleted=FALSE`, [project.id]);
  const r = await query(
    `SELECT i.*, oc.period_label AS claim_period, co.name AS company_name, u.real_name AS created_by_name
     FROM invoices i
     LEFT JOIN output_claims oc ON oc.id=i.claim_id
     LEFT JOIN companies co ON co.id=i.company_id
     LEFT JOIN users u ON u.id=i.created_by
     WHERE i.project_id=$1 AND i.is_deleted=FALSE
     ORDER BY i.invoice_date DESC, i.id DESC LIMIT $2 OFFSET $3`,
    [project.id, pageSize, offset]
  );
  res.json({
    items: r.rows.map((x) => ({ ...x, amount: round2(x.amount), tax_rate: round2(x.tax_rate) })),
    total: totalR.rows[0].c, page, pageSize,
  });
});

router.post('/projects/:id/invoices', requireRoles('boss', 'manager', 'pm'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const b = req.body || {};
  assertRequired(b.invoice_no, '发票号');
  assertRequired(b.invoice_date, '开票日期');
  if (!isDate(b.invoice_date)) throw new HttpError(400, '开票日期格式不正确');
  const amount = round2(toNum(b.amount, '开票金额'));
  if (Number(amount) <= 0) throw new HttpError(400, '开票金额必须大于0');
  const taxRate = round2(toNum(b.tax_rate ?? 0, '税率'));
  let claim: any = null;
  if (b.claim_id) {
    const cr = await query(`SELECT * FROM output_claims WHERE id=$1 AND project_id=$2 AND is_deleted=FALSE`, [b.claim_id, project.id]);
    if (!cr.rows.length) throw new HttpError(400, '提报单不存在或不属于该项目');
    claim = cr.rows[0];
    if (claim.status === 'submitted' || claim.approved_amount === null) {
      throw new HttpError(400, '提报单须经甲方核定后才能开票');
    }
  }
  const appR = await query(
    `SELECT COALESCE(SUM(COALESCE(approved_amount,0)),0) AS approved FROM output_claims WHERE project_id=$1 AND is_deleted=FALSE`,
    [project.id]
  );
  const invR = await query(
    `SELECT COALESCE(SUM(amount),0) AS invoiced FROM invoices WHERE project_id=$1 AND is_deleted=FALSE`,
    [project.id]
  );
  const newTotalInvoiced = D(invR.rows[0].invoiced).plus(amount);
  const approvedTotal = D(appR.rows[0].approved);
  let overWarning = false;
  if (newTotalInvoiced.greaterThan(approvedTotal)) {
    overWarning = true;
    if (!String(b.note || '').trim()) {
      throw new HttpError(400, `累计开票 ${round2(newTotalInvoiced)} 超过累计核定 ${round2(approvedTotal)}，必须填写备注`);
    }
  }
  let companyId = b.company_id || project.company_id;
  if (b.company_id) {
    const co = await query(`SELECT id FROM companies WHERE id=$1 AND is_deleted=FALSE`, [b.company_id]);
    if (!co.rows.length) throw new HttpError(400, '公司不存在');
  }
  const r = await query(
    `INSERT INTO invoices (project_id, claim_id, invoice_no, invoice_date, amount, tax_rate, company_id, note, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [project.id, b.claim_id || null, String(b.invoice_no).trim(), b.invoice_date, amount, taxRate, companyId, b.note || null, req.user!.id]
  );
  if (claim && claim.status === 'approved') {
    await query(`UPDATE output_claims SET status='invoiced' WHERE id=$1`, [claim.id]);
  }
  const inv = r.rows[0];
  await writeAudit(req, { action: 'create', entity_type: 'invoice', entity_id: inv.id, after: inv, project_id: project.id });
  res.status(201).json({
    ...inv, amount: round2(inv.amount),
    warning: overWarning ? `累计开票 ${round2(newTotalInvoiced)} 已超过累计核定 ${round2(approvedTotal)}` : null,
  });
});

router.delete('/projects/:id/invoices/:iid', requireRoles('boss', 'manager'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const old = await query(`SELECT * FROM invoices WHERE id=$1 AND project_id=$2 AND is_deleted=FALSE`, [req.params.iid, project.id]);
  if (!old.rows.length) throw new HttpError(404, '发票不存在');
  await query(`UPDATE invoices SET is_deleted=TRUE WHERE id=$1`, [req.params.iid]);
  await writeAudit(req, { action: 'delete', entity_type: 'invoice', entity_id: req.params.iid, before: old.rows[0], after: { is_deleted: true }, project_id: project.id });
  res.json({ ok: true });
});

// ================= 收款 =================
router.get('/projects/:id/payments', async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const { page, pageSize, offset } = parsePagination(req, 20);
  const totalR = await query(`SELECT COUNT(*)::int AS c FROM payments WHERE project_id=$1 AND is_deleted=FALSE`, [project.id]);
  const r = await query(
    `SELECT py.*, oc.period_label AS claim_period, u.real_name AS created_by_name
     FROM payments py
     LEFT JOIN output_claims oc ON oc.id=py.claim_id
     LEFT JOIN users u ON u.id=py.created_by
     WHERE py.project_id=$1 AND py.is_deleted=FALSE
     ORDER BY py.pay_date DESC, py.id DESC LIMIT $2 OFFSET $3`,
    [project.id, pageSize, offset]
  );
  res.json({ items: r.rows.map((x) => ({ ...x, amount: round2(x.amount) })), total: totalR.rows[0].c, page, pageSize });
});

router.post('/projects/:id/payments', requireRoles('boss', 'manager', 'pm'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const b = req.body || {};
  assertRequired(b.pay_date, '收款日期');
  if (!isDate(b.pay_date)) throw new HttpError(400, '收款日期格式不正确');
  const amount = round2(toNum(b.amount, '收款金额'));
  if (Number(amount) <= 0) throw new HttpError(400, '收款金额必须大于0');
  let claim: any = null;
  if (b.claim_id) {
    const cr = await query(`SELECT * FROM output_claims WHERE id=$1 AND project_id=$2 AND is_deleted=FALSE`, [b.claim_id, project.id]);
    if (!cr.rows.length) throw new HttpError(400, '提报单不存在或不属于该项目');
    claim = cr.rows[0];
    if (claim.status === 'submitted' || claim.status === 'approved') {
      throw new HttpError(400, '提报单须完成开票后才能录入收款');
    }
  }
  const r = await query(
    `INSERT INTO payments (project_id, claim_id, pay_date, amount, method, note, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [project.id, b.claim_id || null, b.pay_date, amount, b.method || null, b.note || null, req.user!.id]
  );
  let warning: string | null = null;
  if (claim) {
    const paidR = await query(
      `SELECT COALESCE(SUM(amount),0) AS paid FROM payments WHERE claim_id=$1 AND is_deleted=FALSE`,
      [claim.id]
    );
    const paid = D(paidR.rows[0].paid);
    const ddR = await query(`SELECT COALESCE(SUM(amount),0) AS total FROM deductions WHERE claim_id=$1 AND is_deleted=FALSE`, [claim.id]);
    const netApproved = D(claim.approved_amount || 0).minus(D(ddR.rows[0].total));
    const status = paid.greaterThanOrEqualTo(netApproved) ? 'paid' : 'partial_paid';
    await query(`UPDATE output_claims SET status=$1 WHERE id=$2`, [status, claim.id]);
    if (paid.greaterThan(netApproved)) {
      warning = `该提报单累计收款 ${round2(paid)} 已超过扣除罚款/扣款后的净核定金额 ${round2(netApproved)}`;
    }
  }
  const pay = r.rows[0];
  await writeAudit(req, {
    action: 'create', entity_type: 'payment', entity_id: pay.id, after: pay, project_id: project.id,
  });
  res.status(201).json({ ...pay, amount: round2(pay.amount), warning });
});

router.delete('/projects/:id/payments/:pid', requireRoles('boss', 'manager'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const old = await query(`SELECT * FROM payments WHERE id=$1 AND project_id=$2 AND is_deleted=FALSE`, [req.params.pid, project.id]);
  if (!old.rows.length) throw new HttpError(404, '收款记录不存在');
  await query(`UPDATE payments SET is_deleted=TRUE WHERE id=$1`, [req.params.pid]);
  if (old.rows[0].claim_id) {
    const claimR = await query(`SELECT * FROM output_claims WHERE id=$1`, [old.rows[0].claim_id]);
    if (claimR.rows.length) {
      const c = claimR.rows[0];
      const paidR = await query(`SELECT COALESCE(SUM(amount),0) AS paid FROM payments WHERE claim_id=$1 AND is_deleted=FALSE`, [c.id]);
      const paid = D(paidR.rows[0].paid);
      const ddR = await query(`SELECT COALESCE(SUM(amount),0) AS total FROM deductions WHERE claim_id=$1 AND is_deleted=FALSE`, [c.id]);
      const netApproved = D(c.approved_amount || 0).minus(D(ddR.rows[0].total));
      const status = paid.greaterThanOrEqualTo(netApproved) ? 'paid' : paid.greaterThan(0) ? 'partial_paid' : 'invoiced';
      await query(`UPDATE output_claims SET status=$1 WHERE id=$2`, [status, c.id]);
    }
  }
  await writeAudit(req, { action: 'delete', entity_type: 'payment', entity_id: req.params.pid, before: old.rows[0], after: { is_deleted: true }, project_id: project.id });
  res.json({ ok: true });
});

export default router;
