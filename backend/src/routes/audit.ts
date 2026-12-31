import { Router } from 'express';
import { query } from '../db';
import { authenticate, requireRoles } from '../middleware/auth';
import { isDate, parsePagination } from '../utils/http';

const router = Router();

router.get('/', requireRoles('boss', 'manager'), async (req, res) => {
  const { pageSize, offset, page } = parsePagination(req, 50);
  const params: any[] = [];
  let where = `WHERE 1=1`;
  if (req.query.user_id) { params.push(Number(req.query.user_id)); where += ` AND al.user_id=$${params.length}`; }
  if (req.query.project_id) { params.push(Number(req.query.project_id)); where += ` AND al.project_id=$${params.length}`; }
  if (req.query.action) { params.push(`%${req.query.action}%`); where += ` AND al.action ILIKE $${params.length}`; }
  if (req.query.entity_type) { params.push(String(req.query.entity_type)); where += ` AND al.entity_type=$${params.length}`; }
  if (req.query.from) {
    if (!isDate(req.query.from)) return res.status(400).json({ error: '开始日期格式不正确' });
    params.push(req.query.from); where += ` AND al.created_at >= $${params.length}::date`;
  }
  if (req.query.to) {
    if (!isDate(req.query.to)) return res.status(400).json({ error: '结束日期格式不正确' });
    params.push(req.query.to); where += ` AND al.created_at < ($${params.length}::date + INTERVAL '1 day')`;
  }
  const totalR = await query(`SELECT COUNT(*)::int AS c FROM audit_logs al ${where}`, params);
  const r = await query(
    `SELECT al.*, u.username, u.real_name AS user_name, p.name AS project_name
     FROM audit_logs al
     LEFT JOIN users u ON u.id=al.user_id
     LEFT JOIN projects p ON p.id=al.project_id
     ${where} ORDER BY al.created_at DESC, al.id DESC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, offset]
  );
  res.json({ items: r.rows, total: totalR.rows[0].c, page, pageSize });
});

export default router;
