import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import sharp from 'sharp';
import { config } from '../config';

export interface StoredFile {
  file_name: string;
  file_path: string;
  file_size: number;
  mime_type: string;
}

/**
 * 存储接口层：当前使用本地磁盘 uploads/ 目录。
 * 后续切换对象存储只需实现同样的 save/getPath/remove 方法。
 */
export interface StorageDriver {
  save(buffer: Buffer, ext: string, subDir?: string): Promise<{ file_path: string; file_size: number }>;
  getPath(filePath: string): string;
}

class LocalStorage implements StorageDriver {
  async save(buffer: Buffer, ext: string, subDir = 'documents') {
    const dir = path.join(config.uploadDir, subDir);
    await fs.mkdir(dir, { recursive: true });
    const name = `${crypto.randomUUID()}${ext}`;
    const rel = path.posix.join(subDir, name);
    const full = path.join(config.uploadDir, rel);
    await fs.writeFile(full, buffer);
    return { file_path: rel, file_size: buffer.length };
  }
  getPath(filePath: string) {
    const safe = filePath.replace(/\\/g, '/').replace(/\.\./g, '');
    return path.join(config.uploadDir, safe);
  }
}

export const storage: StorageDriver = new LocalStorage();

export function decodeOriginalName(name: string): string {
  // multer 对非 ASCII 文件名按 latin1 解码，这里修正中文文件名
  try {
    const decoded = Buffer.from(name, 'latin1').toString('utf8');
    if (decoded.includes('\uFFFD')) return name;
    return decoded;
  } catch {
    return name;
  }
}

export async function processUpload(file: Express.Multer.File): Promise<StoredFile> {
  const originalName = decodeOriginalName(file.originalname || 'file');
  const isImage = /^image\//i.test(file.mimetype || '') || /\.(jpe?g|png|webp|gif|bmp|tiff?)$/i.test(originalName);
  if (isImage) {
    const compressed = await sharp(file.buffer)
      .rotate()
      .resize({ width: 1920, height: 1920, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer();
    const saved = await storage.save(compressed, '.jpg');
    const baseName = originalName.replace(/\.[^.]+$/, '') + '.jpg';
    return {
      file_name: baseName,
      file_path: saved.file_path,
      file_size: saved.file_size,
      mime_type: 'image/jpeg',
    };
  }
  const ext = path.extname(originalName).toLowerCase().slice(0, 12) || '.bin';
  const saved = await storage.save(file.buffer, ext);
  return {
    file_name: originalName,
    file_path: saved.file_path,
    file_size: saved.file_size,
    mime_type: file.mimetype || 'application/octet-stream',
  };
}
