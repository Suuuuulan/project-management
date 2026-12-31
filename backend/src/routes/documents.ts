import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import fs from 'fs';
import { query } from '../db';
import { authenticate } from '../middleware/auth';
import { writeAudit } from '../middleware/audit';
import { HttpError, parsePagination, resolveProject } from '../utils/http';
import { processUpload, storage } from '../utils/storage';
import jwt from 'jsonwebtoken';
import { config } from '../config';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 30 * 1024 * 1024 } });

const DOC_TYPES = ['contract', 'agreement', 'change', 'drawing', 'approval', 'invoice', 'photo', 'other'];

// 下载/预览允许通过 ?token= 传递 JWT（方便 <img>/<a> 直接访问）
function authWithQueryToken(req: Request, res: Response, next: NextFunction) {
  if (!req.headers.authorization && req.query.token) {
    req.headers.authorization = `Bearer ${req.query.token}`;
  }
  next();
}

router.get('/documents/:id/download', authWithQueryToken, authenticate, async (req, res) => {
  const id = Number(req.params.id);
  const r = await query(`SELECT * FROM documents WHERE id=$1`, [id]);
  if (!r.rows.length) throw new HttpError(404, '文档不存在');
  const doc = r.rows[0];
  await resolveProject(req, doc.project_id);
  if (doc.is_deleted && !['boss', 'manager'].includes(req.user!.role)) {
    throw new HttpError(404, '文档已删除');
  }
  const full = storage.getPath(doc.file_path);
  if (!fs.existsSync(full)) throw new HttpError(404, '文件在磁盘上不存在');
  const disposition = req.query.inline === '1' ? 'inline' : 'attachment';
  const encoded = encodeURIComponent(doc.file_name);
  res.setHeader('Content-Type', doc.mime_type || 'application/octet-stream');
  res.setHeader('Content-Disposition', `${disposition}; filename*=UTF-8''${encoded}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  fs.createReadStream(full).pipe(res);
});

router.get('/documents/:id', authenticate, async (req, res) => {
  const r = await query(
    `SELECT d.*, u.real_name AS uploaded_by_name FROM documents d LEFT JOIN users u ON u.id=d.uploaded_by WHERE d.id=$1`,
    [req.params.id]
  );
  if (!r.rows.length) throw new HttpError(404, '文档不存在');
  const doc = r.rows[0];
  await resolveProject(req, doc.project_id);
  res.json({ ...doc, file_url: `/api/documents/${doc.id}/download` });
});

router.get('/projects/:id/documents', authenticate, async (req, res) => {
  const project = await resolveProject(req, req.params.id);
  const { page, pageSize, offset } = parsePagination(req, 20);
  const params: any[] = [project.id];
  let where = `WHERE d.project_id=$1`;
  if (req.query.include_deleted === '1' || req.query.deleted === '1') {
    where += ` AND d.is_deleted=TRUE`;
  } else {
    where += ` AND d.is_deleted=FALSE`;
  }
  if (req.query.doc_type) { params.push(String(req.query.doc_type)); where += ` AND d.doc_type=$${params.length}`; }
  if (req.query.claim_id) { params.push(Number(req.query.claim_id)); where += ` AND d.claim_id=$${params.length}`; }
  if (req.query.zone_id) { params.push(Number(req.query.zone_id)); where += ` AND d.zone_id=$${params.length}`; }
  if (req.query.keyword) { params.push(`%${req.query.keyword}%`); where += ` AND d.file_name ILIKE $${params.length}`; }
  const totalR = await query(`SELECT COUNT(*)::int AS c FROM documents d ${where}`, params);
  const r = await query(
    `SELECT d.*, u.real_name AS uploaded_by_name, oc.period_label AS claim_period, z.name AS zone_name
     FROM documents d
     LEFT JOIN users u ON u.id=d.uploaded_by
     LEFT JOIN output_claims oc ON oc.id=d.claim_id
     LEFT JOIN zones z ON z.id=d.zone_id
     ${where} ORDER BY d.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, offset]
  );
  res.json({
    items: r.rows.map((d) => ({ ...d, file_url: `/api/documents/${d.id}/download` })),
    total: totalR.rows[0].c, page, pageSize,
  });
});

router.post('/documents', authenticate, upload.single('file'), async (req, res) => {
  if (!req.file) throw new HttpError(400, '请上传文件');
  const b = req.body || {};
  if (!b.project_id) throw new HttpError(400, '缺少项目ID');
  const project = await resolveProject(req, b.project_id);
  if (!DOC_TYPES.includes(b.doc_type)) throw new HttpError(400, '文档类型不合法');
  if (b.claim_id) {
    const c = await query(`SELECT id FROM output_claims WHERE id=$1 AND project_id=$2 AND is_deleted=FALSE`, [b.claim_id, project.id]);
    if (!c.rows.length) throw new HttpError(400, '提报单不存在或不属于该项目');
  }
  if (b.zone_id) {
    const z = await query(
      `SELECT z.id FROM zones z JOIN floors f ON f.id=z.floor_id JOIN buildings bl ON bl.id=f.building_id
       WHERE z.id=$1 AND bl.project_id=$2 AND z.is_deleted=FALSE`,
      [b.zone_id, project.id]
    );
    if (!z.rows.length) throw new HttpError(400, '区域不存在或不属于该项目');
  }
  const processed = await processUpload(req.file);
  const r = await query(
    `INSERT INTO documents (project_id, claim_id, zone_id, doc_type, file_name, file_path, file_size, mime_type, uploaded_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [
      project.id, b.claim_id || null, b.zone_id || null, b.doc_type,
      processed.file_name, processed.file_path, processed.file_size, processed.mime_type, req.user!.id,
    ]
  );
  const doc = r.rows[0];
  await writeAudit(req, {
    action: 'upload', entity_type: 'document', entity_id: doc.id,
    after: { ...doc, compressed: /^image\//.test(req.file.mimetype || '') && processed.mime_type === 'image/jpeg' },
    project_id: project.id,
  });
  res.status(201).json({ ...doc, file_url: `/api/documents/${doc.id}/download` });
});

router.delete('/documents/:id', authenticate, async (req, res) => {
  const id = Number(req.params.id);
  const r = await query(`SELECT * FROM documents WHERE id=$1 AND is_deleted=FALSE`, [id]);
  if (!r.rows.length) throw new HttpError(404, '文档不存在');
  const doc = r.rows[0];
  await resolveProject(req, doc.project_id);
  if (!['boss', 'manager', 'pm', 'technician'].includes(req.user!.role)) {
    throw new HttpError(403, '无删除文档权限');
  }
  await query(`UPDATE documents SET is_deleted=TRUE WHERE id=$1`, [id]);
  await writeAudit(req, { action: 'delete', entity_type: 'document', entity_id: id, before: doc, after: { is_deleted: true }, project_id: doc.project_id });
  res.json({ ok: true });
});

router.post('/documents/:id/restore', authenticate, async (req, res) => {
  if (!['boss', 'manager'].includes(req.user!.role)) throw new HttpError(403, '无恢复文档权限');
  const id = Number(req.params.id);
  const r = await query(`SELECT * FROM documents WHERE id=$1 AND is_deleted=TRUE`, [id]);
  if (!r.rows.length) throw new HttpError(404, '回收站中无此文档');
  const doc = r.rows[0];
  await resolveProject(req, doc.project_id);
  await query(`UPDATE documents SET is_deleted=FALSE WHERE id=$1`, [id]);
  await writeAudit(req, { action: 'restore', entity_type: 'document', entity_id: id, before: doc, after: { ...doc, is_deleted: false }, project_id: doc.project_id });
  res.json({ ok: true });
});

export default router;
