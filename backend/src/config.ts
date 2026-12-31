import dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

export const config = {
  port: Number(process.env.PORT || 3001),
  databaseUrl:
    process.env.DATABASE_URL ||
    'postgres://erp:erp_password@localhost:5432/labor_erp',
  jwtSecret: process.env.JWT_SECRET || 'change-me-in-production-erp-secret',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  uploadDir: path.resolve(
    process.env.UPLOAD_DIR || path.resolve(__dirname, '../uploads')
  ),
  nodeEnv: process.env.NODE_ENV || 'development',
};
