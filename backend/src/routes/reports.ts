import { Router } from 'express';
import { query } from '../db';
import { authenticate, requireProfitPermission } from '../middleware/auth';
import { getProjectMetricsList } from '../utils/metrics';
import { D, pct, round2, sum } from '../utils/money';

const router = Router();

router.get('/project-profit', requireProfitPermission, async (req, res) => {
  const companyId = req.query.company_id ? Number(req.query.company_id) : undefined;
  const projects = await getProjectMetricsList(req, { company_id: companyId });

  const pkg = await query(
    `SELECT b.project_id, COALESCE(SUM(pr.completed_quantity * COALESCE(tr.unit_price,0)),0) AS cost
     FROM progress_records pr
     JOIN zones z ON z.id=pr.zone_id AND z.is_deleted=FALSE
     JOIN floors f ON f.id=z.floor_id AND f.is_deleted=FALSE
     JOIN buildings b ON b.id=f.building_id AND b.is_deleted=FALSE
     LEFT JOIN team_rates tr ON tr.project_id=b.project_id AND tr.team_id=pr.team_id
       AND tr.work_type=z.work_type AND tr.is_deleted=FALSE
     WHERE pr.is_deleted=FALSE AND pr.attendance_id IS NULL
     GROUP BY b.project_id`
  );
  const day = await query(
    `SELECT project_id, COALESCE(SUM(days*daily_wage),0) AS cost
     FROM attendance WHERE is_deleted=FALSE GROUP BY project_id`
  );
  const mat = await query(
    `SELECT project_id, COALESCE(SUM(amount),0) AS cost
     FROM material_advances WHERE is_deleted=FALSE GROUP BY project_id`
  );
  const map = (rows: any[]) => {
    const m = new Map<number, string>();
    for (const r of rows) m.set(r.project_id, r.cost);
    return m;
  };
  const pkgMap = map(pkg.rows);
  const dayMap = map(day.rows);
  const matMap = map(mat.rows);

  const items = projects.map((p) => {
    const m = p.metrics;
    const packageCost = D(pkgMap.get(p.id) || 0);
    const dayCost = D(dayMap.get(p.id) || 0);
    const materialCost = D(matMap.get(p.id) || 0);
    const totalCost = packageCost.plus(dayCost).plus(materialCost);
    const approved = D(m.approved_total);
    const deductions = D(m.deductions_total);
    const netApproved = approved.minus(deductions);
    const output = D(m.output_value);
    const profit = netApproved.minus(totalCost);
    const outputProfit = output.minus(deductions).minus(totalCost);
    return {
      project_id: p.id,
      project_name: p.name,
      company_id: p.company_id,
      company_name: p.company_name,
      status: p.status,
      contract_amount: m.contract_amount,
      output_value: m.output_value,
      approved_total: m.approved_total,
      deductions_total: m.deductions_total,
      net_approved_total: round2(netApproved),
      package_cost: round2(packageCost),
      day_cost: round2(dayCost),
      material_cost: round2(materialCost),
      total_cost: round2(totalCost),
      profit: round2(profit),
      profit_margin: pct(profit, netApproved),
      output_profit: round2(outputProfit),
      receivable: m.receivable,
      paid_total: m.paid_total,
    };
  });

  const companyMap = new Map<number, any>();
  for (const it of items) {
    if (!companyMap.has(it.company_id)) {
      companyMap.set(it.company_id, {
        company_id: it.company_id, company_name: it.company_name,
        project_count: 0, contract_amount: D(0), output_value: D(0), approved_total: D(0),
        deductions_total: D(0), net_approved_total: D(0),
        package_cost: D(0), day_cost: D(0), material_cost: D(0), total_cost: D(0),
        profit: D(0), receivable: D(0), paid_total: D(0),
      });
    }
    const c: any = companyMap.get(it.company_id);
    c.project_count += 1;
    for (const k of ['contract_amount', 'output_value', 'approved_total', 'deductions_total', 'net_approved_total', 'package_cost', 'day_cost', 'material_cost', 'total_cost', 'profit', 'receivable', 'paid_total']) {
      c[k] = c[k].plus((it as any)[k]);
    }
  }
  const companies = Array.from(companyMap.values()).map((c) => ({
    company_id: c.company_id, company_name: c.company_name, project_count: c.project_count,
    contract_amount: round2(c.contract_amount), output_value: round2(c.output_value),
    approved_total: round2(c.approved_total), deductions_total: round2(c.deductions_total),
    net_approved_total: round2(c.net_approved_total), package_cost: round2(c.package_cost),
    day_cost: round2(c.day_cost), material_cost: round2(c.material_cost),
    total_cost: round2(c.total_cost), profit: round2(c.profit),
    profit_margin: pct(c.profit, c.net_approved_total),
    receivable: round2(c.receivable), paid_total: round2(c.paid_total),
  }));
  const totalsRaw = {
    contract_amount: sum(items.map((i) => i.contract_amount)),
    output_value: sum(items.map((i) => i.output_value)),
    approved_total: sum(items.map((i) => i.approved_total)),
    deductions_total: sum(items.map((i) => i.deductions_total)),
    net_approved_total: sum(items.map((i) => i.net_approved_total)),
    package_cost: sum(items.map((i) => i.package_cost)),
    day_cost: sum(items.map((i) => i.day_cost)),
    material_cost: sum(items.map((i) => i.material_cost)),
    total_cost: sum(items.map((i) => i.total_cost)),
    profit: sum(items.map((i) => i.profit)),
    receivable: sum(items.map((i) => i.receivable)),
  };
  res.json({
    items, companies,
    totals: {
      contract_amount: round2(totalsRaw.contract_amount),
      output_value: round2(totalsRaw.output_value),
      approved_total: round2(totalsRaw.approved_total),
      deductions_total: round2(totalsRaw.deductions_total),
      net_approved_total: round2(totalsRaw.net_approved_total),
      package_cost: round2(totalsRaw.package_cost),
      day_cost: round2(totalsRaw.day_cost),
      material_cost: round2(totalsRaw.material_cost),
      total_cost: round2(totalsRaw.total_cost),
      profit: round2(totalsRaw.profit),
      profit_margin: pct(totalsRaw.profit, totalsRaw.net_approved_total),
      receivable: round2(totalsRaw.receivable),
    },
  });
});

export default router;
