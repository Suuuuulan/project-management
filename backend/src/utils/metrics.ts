import { query } from '../db';
import { D, round2, pct, max0, sub, mul, div, sum } from './money';
import { HttpError } from './http';

export interface ProjectMetricRow {
  [key: string]: any;
}

function addMonths(dateStr: string | Date | null, months: number): string | null {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return null;
  d.setMonth(d.getMonth() + Number(months || 0));
  return d.toISOString().slice(0, 10);
}

function buildProjectMetrics(r: any) {
  const totalQty = D(r.total_quantity);
  const completedQty = D(r.completed_quantity);
  const outputValue = D(r.output_value);
  const contractEstimated = D(r.contract_estimated_base).plus(D(r.contract_change_amount));
  const claimed = D(r.claimed_total);
  const approved = D(r.approved_total);
  const invoiced = D(r.invoiced_total);
  const paid = D(r.paid_total);
  const deductions = D(r.deduction_total);
  const netApproved = approved.minus(deductions);
  const progressRatio = D(r.progress_pay_ratio || 0);
  const payable = netApproved.times(progressRatio).dividedBy(100);
  const outstanding = max0(payable.minus(paid));
  const receivable = netApproved.minus(paid);
  const warrantyAmount = contractEstimated.times(D(r.warranty_ratio || 0)).dividedBy(100);
  const warrantyExpiry = addMonths(
    r.completion_date || r.expected_end_date || null,
    Number(r.warranty_months || 0)
  );
  const warnings: string[] = [];
  if (Number(r.submitted_count) > 0) warnings.push(`有 ${r.submitted_count} 笔提报待甲方核定`);
  if (D(outstanding).greaterThan(0) && netApproved.greaterThan(0)) {
    warnings.push(`甲方欠付进度款 ${round2(outstanding)} 元`);
  }
  if (warrantyExpiry) {
    const days = Math.ceil(
      (new Date(warrantyExpiry).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
    );
    if (days < 0) warnings.push(`质保金已于 ${warrantyExpiry} 到期`);
    else if (days <= 60) warnings.push(`质保金将于 ${warrantyExpiry} 到期（剩余 ${days} 天）`);
  }

  return {
    contract_amount: round2(contractEstimated),
    contract_base_amount: round2(r.contract_estimated_base),
    contract_change_amount: round2(r.contract_change_amount),
    total_quantity: round2(totalQty),
    completed_quantity: round2(completedQty),
    progress_pct: pct(completedQty, totalQty),
    output_value: round2(outputValue),
    claimed_total: round2(claimed),
    approved_total: round2(approved),
    deductions_total: round2(deductions),
    net_approved_total: round2(netApproved),
    invoiced_total: round2(invoiced),
    paid_total: round2(paid),
    receivable: round2(receivable),
    payable: round2(payable),
    outstanding: round2(outstanding),
    warranty_amount: round2(warrantyAmount),
    warranty_expiry: warrantyExpiry,
    submitted_count: Number(r.submitted_count || 0),
    warnings,
  };
}

const BASE_SELECT = `
SELECT p.id, p.name, p.location, p.client_name, p.company_id, p.manager_user_id,
       p.status, p.start_date, p.expected_end_date, p.completion_date, p.created_at,
       co.name AS company_name, u.real_name AS manager_name,
       ct.contract_no, ct.signed_date, ct.progress_pay_ratio, ct.completion_pay_ratio,
       ct.warranty_ratio, ct.warranty_months,
       COALESCE(z.total_quantity,0) AS total_quantity,
       COALESCE(z.contract_estimated_base,0) AS contract_estimated_base,
       COALESCE(ch.change_amount,0) AS contract_change_amount,
       COALESCE(pr.completed_quantity,0) AS completed_quantity,
       COALESCE(pr.output_value,0) AS output_value,
       COALESCE(cl.claimed_total,0) AS claimed_total,
       COALESCE(cl.approved_total,0) AS approved_total,
       COALESCE(cl.submitted_count,0) AS submitted_count,
       COALESCE(dd.deduction_total,0) AS deduction_total,
       COALESCE(iv.invoiced_total,0) AS invoiced_total,
       COALESCE(py.paid_total,0) AS paid_total
FROM projects p
JOIN companies co ON co.id = p.company_id
LEFT JOIN users u ON u.id = p.manager_user_id
LEFT JOIN contracts ct ON ct.project_id = p.id AND ct.is_deleted = FALSE
LEFT JOIN (
  SELECT b.project_id,
         SUM(z.total_quantity) AS total_quantity,
         SUM(z.total_quantity * COALESCE(ci.unit_price,0)) AS contract_estimated_base
  FROM zones z
  JOIN floors f ON f.id = z.floor_id AND f.is_deleted = FALSE
  JOIN buildings b ON b.id = f.building_id AND b.is_deleted = FALSE
  LEFT JOIN contracts c ON c.project_id = b.project_id AND c.is_deleted = FALSE
  LEFT JOIN contract_items ci ON ci.contract_id = c.id AND ci.work_type = z.work_type AND ci.is_deleted = FALSE
  WHERE z.is_deleted = FALSE
  GROUP BY b.project_id
) z ON z.project_id = p.id
LEFT JOIN (
  SELECT c.project_id, SUM(cc.amount_delta) AS change_amount
  FROM contract_changes cc
  JOIN contracts c ON c.id = cc.contract_id
  WHERE c.is_deleted = FALSE
  GROUP BY c.project_id
) ch ON ch.project_id = p.id
LEFT JOIN (
  SELECT b.project_id,
         SUM(pr.completed_quantity) AS completed_quantity,
         SUM(pr.completed_quantity * COALESCE(ci.unit_price,0)) AS output_value
  FROM progress_records pr
  JOIN zones z ON z.id = pr.zone_id AND z.is_deleted = FALSE
  JOIN floors f ON f.id = z.floor_id AND f.is_deleted = FALSE
  JOIN buildings b ON b.id = f.building_id AND b.is_deleted = FALSE
  LEFT JOIN contracts c ON c.project_id = b.project_id AND c.is_deleted = FALSE
  LEFT JOIN contract_items ci ON ci.contract_id = c.id AND ci.work_type = z.work_type AND ci.is_deleted = FALSE
  WHERE pr.is_deleted = FALSE
  GROUP BY b.project_id
) pr ON pr.project_id = p.id
LEFT JOIN (
  SELECT oc.project_id,
         SUM(oc.claimed_amount) AS claimed_total,
         SUM(COALESCE(oc.approved_amount,0)) AS approved_total,
         COUNT(*) FILTER (WHERE oc.status = 'submitted') AS submitted_count
  FROM output_claims oc
  WHERE oc.is_deleted = FALSE
  GROUP BY oc.project_id
) cl ON cl.project_id = p.id
LEFT JOIN (
  SELECT project_id, SUM(amount) AS deduction_total FROM deductions WHERE is_deleted = FALSE GROUP BY project_id
) dd ON dd.project_id = p.id
LEFT JOIN (
  SELECT project_id, SUM(amount) AS invoiced_total FROM invoices WHERE is_deleted = FALSE GROUP BY project_id
) iv ON iv.project_id = p.id
LEFT JOIN (
  SELECT project_id, SUM(amount) AS paid_total FROM payments WHERE is_deleted = FALSE GROUP BY project_id
) py ON py.project_id = p.id
WHERE p.is_deleted = FALSE
`;

export async function getProjectMetricsList(req: any, filters?: {
  company_id?: number;
  status?: string;
  keyword?: string;
  project_id?: number;
}) {
  const params: any[] = [];
  let sql = BASE_SELECT;
  if (req.user?.role === 'pm') {
    params.push(req.user.id);
    sql += ` AND p.manager_user_id = $${params.length}`;
  }
  if (filters?.project_id) {
    params.push(filters.project_id);
    sql += ` AND p.id = $${params.length}`;
  }
  if (filters?.company_id) {
    params.push(filters.company_id);
    sql += ` AND p.company_id = $${params.length}`;
  }
  if (filters?.status) {
    params.push(filters.status);
    sql += ` AND p.status = $${params.length}`;
  }
  if (filters?.keyword) {
    params.push(`%${filters.keyword}%`);
    sql += ` AND (p.name ILIKE $${params.length} OR p.client_name ILIKE $${params.length} OR p.location ILIKE $${params.length})`;
  }
  sql += ' ORDER BY p.id DESC';
  const result = await query(sql, params);
  return result.rows.map((r) => ({ ...r, metrics: buildProjectMetrics(r) }));
}

export async function getProjectMetrics(req: any, projectId: number) {
  const list = await getProjectMetricsList(req, { project_id: projectId });
  if (!list.length) throw new HttpError(404, '项目不存在或无权访问');
  return list[0];
}

export async function getContractByProject(projectId: number, client?: any) {
  const c = await query(
    `SELECT * FROM contracts WHERE project_id=$1 AND is_deleted=FALSE ORDER BY id DESC LIMIT 1`,
    [projectId],
    client
  );
  if (!c.rows.length) return null;
  const contract = c.rows[0];
  const items = await query(
    `SELECT * FROM contract_items WHERE contract_id=$1 AND is_deleted=FALSE ORDER BY id`,
    [contract.id],
    client
  );
  const changes = await query(
    `SELECT cc.*, u.real_name AS created_by_name FROM contract_changes cc
     LEFT JOIN users u ON u.id=cc.created_by
     WHERE cc.contract_id=$1 ORDER BY cc.change_date DESC, cc.id DESC`,
    [contract.id],
    client
  );
  return { ...contract, items: items.rows, changes: changes.rows };
}
