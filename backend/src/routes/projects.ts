import { Router } from 'express';
import { query, withTransaction } from '../db';
import { authenticate, requireRoles } from '../middleware/auth';
import { writeAudit } from '../middleware/audit';
import { assertRequired, HttpError, isDate, parsePagination, resolveProject, toNum } from '../utils/http';
import { getContractByProject, getProjectMetrics, getProjectMetricsList } from '../utils/metrics';
import { round2 } from '../utils/money';

const router = Router();

const DEFAULT_WORK_TYPES = ['混凝土地面', '内墙抹灰'];

async function saveContract(projectId: number, data: any, client: any, createOnly = false) {
  const existing = await query(
    `SELECT * FROM contracts WHERE project_id=$1 AND is_deleted=FALSE ORDER BY id DESC LIMIT 1`,
    [projectId], client
  );
  let contractId: number;
  if (existing.rows.length) {
    if (createOnly) throw new HttpError(409, '项目合同已存在，请使用修改合同接口');
    contractId = existing.rows[0].id;
    await query(
      `UPDATE contracts SET contract_no=$1, signed_date=$2, progress_pay_ratio=$3,
         completion_pay_ratio=$4, warranty_ratio=$5, warranty_months=$6, note=$7
       WHERE id=$8`,
      [
        data.contract_no || null,
        isDate(data.signed_date) ? data.signed_date : null,
        round2(toNum(data.progress_pay_ratio || 0, '进度款比例')),
        round2(toNum(data.completion_pay_ratio || 0, '竣工付款比例')),
        round2(toNum(data.warranty_ratio || 0, '质保金比例')),
        Math.round(toNum(data.warranty_months || 0, '质保期限')),
        data.note || null,
        contractId,
      ],
      client
    );
  } else {
    const r = await query(
      `INSERT INTO contracts (project_id, contract_no, signed_date, progress_pay_ratio,
         completion_pay_ratio, warranty_ratio, warranty_months, note)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [
        projectId,
        data.contract_no || null,
        isDate(data.signed_date) ? data.signed_date : null,
        round2(toNum(data.progress_pay_ratio || 0, '进度款比例')),
        round2(toNum(data.completion_pay_ratio || 0, '竣工付款比例')),
        round2(toNum(data.warranty_ratio || 0, '质保金比例')),
        Math.round(toNum(data.warranty_months || 0, '质保期限')),
        data.note || null,
      ],
      client
    );
    contractId = r.rows[0].id;
  }

  if (Array.isArray(data.items)) {
    const items = data.items.length
      ? data.items
      : DEFAULT_WORK_TYPES.map((work_type) => ({ work_type, unit_price: 0 }));
    const seen: string[] = [];
    for (const it of items) {
      assertRequired(it.work_type, '工种名称');
      const price = round2(toNum(it.unit_price ?? 0, '单价'));
      if (Number(price) < 0) throw new HttpError(400, '单价不能为负');
      const wt = String(it.work_type).trim();
      if (seen.includes(wt)) throw new HttpError(400, `工种重复：${wt}`);
      seen.push(wt);
      await query(
        `INSERT INTO contract_items (contract_id, work_type, unit_price)
         VALUES ($1,$2,$3)
         ON CONFLICT (contract_id, work_type)
         DO UPDATE SET unit_price=EXCLUDED.unit_price, is_deleted=FALSE`,
        [contractId, wt, price], client
      );
    }
    const all = await query(`SELECT id, work_type FROM contract_items WHERE contract_id=$1`, [contractId], client);
    for (const row of all.rows) {
      if (!seen.includes(row.work_type)) {
        await query(`UPDATE contract_items SET is_deleted=TRUE WHERE id=$1`, [row.id], client);
      }
    }
  } else if (existing.rows.length === 0) {
    for (const wt of DEFAULT_WORK_TYPES) {
      await query(
        `INSERT INTO contract_items (contract_id, work_type, unit_price) VALUES ($1,$2,0)
         ON CONFLICT (contract_id, work_type) DO NOTHING`,
        [contractId, wt], client
      );
    }
  }
  return contractId;
}

router.get('/', async (req, res) => {
  const { page, pageSize, offset } = parsePagination(req, 20);
  const filters: any = {};
  if (req.query.company_id) filters.company_id = Number(req.query.company_id);
  if (req.query.status) filters.status = String(req.query.status);
  if (req.query.keyword) filters.keyword = String(req.query.keyword);
  const all = await getProjectMetricsList(req, filters);
  const items = all.slice(offset, offset + pageSize);
  res.json({ items, total: all.length, page, pageSize });
});

router.post('/', requireRoles('boss', 'manager'), async (req, res) => {
  const b = req.body || {};
  assertRequired(b.name, '项目名称');
  assertRequired(b.company_id, '签约公司');
  const company = await query(`SELECT id FROM companies WHERE id=$1 AND is_deleted=FALSE`, [b.company_id]);
  if (!company.rows.length) throw new HttpError(400, '签约公司不存在');
  if (b.manager_user_id) {
    const mgr = await query(`SELECT id FROM users WHERE id=$1 AND is_deleted=FALSE`, [b.manager_user_id]);
    if (!mgr.rows.length) throw new HttpError(400, '项目负责人不存在');
  }
  const status = b.status || 'active';
  if (!['bidding', 'active', 'completed', 'settling', 'closed'].includes(status)) {
    throw new HttpError(400, '项目状态不合法');
  }
  const result = await withTransaction(async (client) => {
    const p = await query(
      `INSERT INTO projects (name, location, client_name, company_id, manager_user_id, status,
         start_date, expected_end_date, completion_date)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [
        b.name.trim(), b.location || null, b.client_name || null, b.company_id,
        b.manager_user_id || null, status,
        isDate(b.start_date) ? b.start_date : null,
        isDate(b.expected_end_date) ? b.expected_end_date : null,
        isDate(b.completion_date) ? b.completion_date : null,
      ],
      client
    );
    const project = p.rows[0];
    if (b.contract) {
      await saveContract(project.id, b.contract, client, false);
    }
    return project;
  });
  await writeAudit(req, { action: 'create', entity_type: 'project', entity_id: result.id, after: result, project_id: result.id });
  const detail = await getProjectMetrics(req, result.id);
  res.status(201).json({ ...detail, contract: await getContractByProject(result.id) });
});

router.get('/:id', async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const metrics = await getProjectMetrics(req, project.id);
  const contract = await getContractByProject(project.id);
  res.json({ ...metrics, contract });
});

router.put('/:id', requireRoles('boss', 'manager', 'pm'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const b = req.body || {};
  if (b.company_id) {
    const company = await query(`SELECT id FROM companies WHERE id=$1 AND is_deleted=FALSE`, [b.company_id]);
    if (!company.rows.length) throw new HttpError(400, '签约公司不存在');
  }
  const status = b.status !== undefined ? b.status : project.status;
  if (!['bidding', 'active', 'completed', 'settling', 'closed'].includes(status)) {
    throw new HttpError(400, '项目状态不合法');
  }
  const r = await query(
    `UPDATE projects SET name=$1, location=$2, client_name=$3, company_id=$4,
       manager_user_id=$5, status=$6, start_date=$7, expected_end_date=$8, completion_date=$9
     WHERE id=$10 RETURNING *`,
    [
      b.name !== undefined ? b.name : project.name,
      b.location !== undefined ? b.location : project.location,
      b.client_name !== undefined ? b.client_name : project.client_name,
      b.company_id !== undefined ? b.company_id : project.company_id,
      b.manager_user_id !== undefined ? b.manager_user_id || null : project.manager_user_id,
      status,
      b.start_date !== undefined ? (isDate(b.start_date) ? b.start_date : null) : project.start_date,
      b.expected_end_date !== undefined ? (isDate(b.expected_end_date) ? b.expected_end_date : null) : project.expected_end_date,
      b.completion_date !== undefined ? (isDate(b.completion_date) ? b.completion_date : null) : project.completion_date,
      project.id,
    ]
  );
  await writeAudit(req, { action: 'update', entity_type: 'project', entity_id: project.id, before: project, after: r.rows[0], project_id: project.id });
  res.json(r.rows[0]);
});

router.delete('/:id', requireRoles('boss', 'manager'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  await query(`UPDATE projects SET is_deleted=TRUE WHERE id=$1`, [project.id]);
  await writeAudit(req, { action: 'delete', entity_type: 'project', entity_id: project.id, before: project, after: { is_deleted: true }, project_id: project.id });
  res.json({ ok: true });
});

router.get('/:id/contract', async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  res.json({ contract: await getContractByProject(project.id) });
});

router.post('/:id/contract', requireRoles('boss', 'manager'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const before = await getContractByProject(project.id);
  await withTransaction(async (client) => {
    await saveContract(project.id, req.body || {}, client, false);
  });
  const after = await getContractByProject(project.id);
  await writeAudit(req, { action: 'save_contract', entity_type: 'contract', entity_id: after?.id, before, after, project_id: project.id });
  res.status(201).json({ contract: after });
});

router.put('/:id/contract', requireRoles('boss', 'manager'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const before = await getContractByProject(project.id);
  await withTransaction(async (client) => {
    await saveContract(project.id, req.body || {}, client, false);
  });
  const after = await getContractByProject(project.id);
  await writeAudit(req, { action: 'update_contract', entity_type: 'contract', entity_id: after?.id, before, after, project_id: project.id });
  res.json({ contract: after });
});

router.post('/:id/contract-changes', requireRoles('boss', 'manager', 'pm'), async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const contract = await getContractByProject(project.id);
  if (!contract) throw new HttpError(400, '请先录入项目合同');
  const b = req.body || {};
  assertRequired(b.description, '变更说明');
  const r = await query(
    `INSERT INTO contract_changes (contract_id, change_date, description, amount_delta, quantity_delta, created_by)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [
      contract.id,
      isDate(b.change_date) ? b.change_date : new Date().toISOString().slice(0, 10),
      b.description.trim(),
      round2(toNum(b.amount_delta || 0, '金额变更')),
      round2(toNum(b.quantity_delta || 0, '工程量变更')),
      req.user!.id,
    ]
  );
  await writeAudit(req, { action: 'create', entity_type: 'contract_change', entity_id: r.rows[0].id, after: r.rows[0], project_id: project.id });
  res.status(201).json(r.rows[0]);
});

export default router;
