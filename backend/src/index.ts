import 'express-async-errors';
import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import fs from 'fs';
import multer from 'multer';
import { config } from './config';
import { query } from './db';
import { HttpError } from './utils/http';
import { authenticate } from './middleware/auth';
import { auditMiddleware } from './middleware/audit';
import authRoutes from './routes/auth';
import userRoutes from './routes/users';
import companyRoutes from './routes/companies';
import projectRoutes from './routes/projects';
import structureRoutes from './routes/structures';
import progressRoutes from './routes/progress';
import claimRoutes from './routes/claims';
import financeRoutes from './routes/finance';
import laborRoutes from './routes/labor';
import materialRoutes from './routes/materials';
import documentRoutes from './routes/documents';
import dashboardRoutes from './routes/dashboard';
import auditRoutes from './routes/audit';
import reportRoutes from './routes/reports';
import deductionRoutes from './routes/deductions';

const app = express();

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
if (config.nodeEnv !== 'test') app.use(morgan('dev'));

fs.mkdirSync(config.uploadDir, { recursive: true });

app.get('/api/health', async (_req, res) => {
  try {
    await query('SELECT 1');
    res.json({ ok: true, time: new Date().toISOString() });
  } catch (e) {
    res.status(500).json({ ok: false, error: 'database unavailable' });
  }
});

// 写操作审计兜底中间件：必须在路由前注册，finish 时读取 req.user 与 res.locals.audited
app.use('/api', auditMiddleware);
app.use('/api/auth', authRoutes);
// 除 /api/auth 外全部接口统一鉴权（支持 Authorization 头或 ?token= 用于文档预览/下载）
app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  if (req.path.startsWith('/auth/')) return next();
  return authenticate(req, res, next);
});
app.use('/api/users', userRoutes);
app.use('/api/companies', companyRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api', structureRoutes);
app.use('/api', progressRoutes);
app.use('/api', claimRoutes);
app.use('/api', financeRoutes);
app.use('/api', laborRoutes);
app.use('/api', materialRoutes);
app.use('/api', documentRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/audit-logs', auditRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api', deductionRoutes);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: '接口不存在' });
});

app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }
  if (err instanceof multer.MulterError) {
    const msg = err.code === 'LIMIT_FILE_SIZE' ? '文件过大（单文件上限 30MB）' : `文件上传失败：${err.message}`;
    return res.status(400).json({ error: msg });
  }
  if (err?.code === '23505') return res.status(409).json({ error: '数据已存在，违反唯一约束' });
  if (err?.code === '23503') return res.status(400).json({ error: '关联数据不存在' });
  if (err?.code === '22P02') return res.status(400).json({ error: '参数格式不正确' });
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON 格式不正确' });
  console.error('[ERROR]', err);
  res.status(500).json({ error: '服务器内部错误' });
});

app.listen(config.port, () => {
  console.log(`ERP backend listening on http://localhost:${config.port}`);
  console.log(`Upload dir: ${config.uploadDir}`);
});

export default app;
