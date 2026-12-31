import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import { getProjectMetricsList } from '../utils/metrics';
import { D, pct, round2, sum } from '../utils/money';

const router = Router();
router.use(authenticate);

router.get('/', async (req, res) => {
  const companyId = req.query.company_id ? Number(req.query.company_id) : undefined;
  const projects = await getProjectMetricsList(req, { company_id: companyId });
  const statusCounts: Record<string, number> = { bidding: 0, active: 0, completed: 0, settling: 0, closed: 0 };
  for (const p of projects) {
    statusCounts[p.status] = (statusCounts[p.status] || 0) + 1;
  }
  const totalQuantity = sum(projects.map((p) => p.metrics.total_quantity));
  const completedQuantity = sum(projects.map((p) => p.metrics.completed_quantity));
  const totals = {
    project_count: projects.length,
    contract_amount: round2(sum(projects.map((p) => p.metrics.contract_amount))),
    output_value: round2(sum(projects.map((p) => p.metrics.output_value))),
    claimed_total: round2(sum(projects.map((p) => p.metrics.claimed_total))),
    approved_total: round2(sum(projects.map((p) => p.metrics.approved_total))),
    deductions_total: round2(sum(projects.map((p) => p.metrics.deductions_total))),
    net_approved_total: round2(sum(projects.map((p) => p.metrics.net_approved_total))),
    invoiced_total: round2(sum(projects.map((p) => p.metrics.invoiced_total))),
    paid_total: round2(sum(projects.map((p) => p.metrics.paid_total))),
    receivable: round2(sum(projects.map((p) => p.metrics.receivable))),
    payable: round2(sum(projects.map((p) => p.metrics.payable))),
    outstanding: round2(sum(projects.map((p) => p.metrics.outstanding))),
    warranty_amount: round2(sum(projects.map((p) => p.metrics.warranty_amount))),
    total_quantity: round2(totalQuantity),
    completed_quantity: round2(completedQuantity),
    progress_pct: pct(completedQuantity, totalQuantity),
    submitted_count: projects.reduce((acc, p) => acc + Number(p.metrics.submitted_count || 0), 0),
    status_counts: statusCounts,
    warnings_by_type: {
      pending_approval: 0,
      outstanding: 0,
      warranty: 0,
    } as Record<string, number>,
  };
  const warnings: any[] = [];
  for (const p of projects) {
    const m = p.metrics;
    if (m.submitted_count > 0) {
      warnings.push({
        type: 'pending_approval', project_id: p.id, project_name: p.name,
        message: `有 ${m.submitted_count} 笔产值提报待甲方核定`,
      });
    }
    if (Number(m.outstanding) > 0 && Number(m.approved_total) > 0) {
      warnings.push({
        type: 'outstanding', project_id: p.id, project_name: p.name,
        message: `甲方欠付进度款 ${m.outstanding} 元（应付 ${m.payable}，已收 ${m.paid_total}）`,
      });
    }
    if (m.warranty_expiry) {
      const days = Math.ceil((new Date(m.warranty_expiry).getTime() - Date.now()) / 86400000);
      if (days <= 60) {
        warnings.push({
          type: 'warranty', project_id: p.id, project_name: p.name,
          message: days < 0
            ? `质保金已于 ${m.warranty_expiry} 到期（${m.warranty_amount} 元）`
            : `质保金将于 ${m.warranty_expiry} 到期（剩余 ${days} 天，${m.warranty_amount} 元）`,
        });
      }
    }
  }
  for (const w of warnings) {
    totals.warnings_by_type[w.type] = (totals.warnings_by_type[w.type] || 0) + 1;
  }
  res.json({ totals, warnings, projects });
});

export default router;
