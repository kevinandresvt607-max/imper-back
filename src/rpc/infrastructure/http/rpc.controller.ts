import { Body, Controller, Get, Param, Post, Query, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { RpcService } from '../../application/rpc.service';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { isIP } from 'node:net';
import Database from 'better-sqlite3';
import { DatabasePort } from '../../../shared/domain/ports/database.port';
import { getFrontOrigin } from '../../../shared/config/config';

type SessionRequest = Request & { session: Request['session'] & { user?: any; regenerate: (cb: (err?: any) => void) => void; destroy: (cb: (err?: any) => void) => void } };

function messageOf(error: any): string {
  const raw = error?.response?.message ?? error?.message;
  return Array.isArray(raw) ? raw.join('; ') : (typeof raw === 'string' ? raw : 'Ocurrió un error inesperado.');
}

@Controller('api')
export class RpcController {
  constructor(private readonly rpc: RpcService, private readonly database: DatabasePort) {}

  private origin(req: Request): boolean {
    return req.get('origin') === getFrontOrigin();
  }
  private ensureLoopback(req: Request): void {
    const normalize = (address: string) => address.toLowerCase().replace(/^::ffff:/, '');
    const loopback = (address: string) => {
      const normalized = normalize(address);
      return normalized === '::1' || normalized.startsWith('127.');
    };
    const peer = normalize(req.socket.remoteAddress || '');
    const configuredProxy = process.env.IMPER_TRUSTED_PROXY;
    if (configuredProxy && peer === normalize(configuredProxy)) {
      const forwarded = req.get('x-forwarded-for')?.split(',')[0].trim();
      if (forwarded && (!isIP(forwarded) || !loopback(forwarded))) {
        throw new Error('Esta operación sólo está disponible desde la computadora local.');
      }
    } else if (!loopback(peer)) {
      throw new Error('Esta operación sólo está disponible desde la computadora local.');
    }
  }
  private originOrReferer(req: Request): boolean {
    if (req.get('origin')) return this.origin(req);
    try { return new URL(req.get('referer') || '').origin === getFrontOrigin(); }
    catch { return false; }
  }
  private ensureOrigin(req: Request): void {
    this.ensureLoopback(req);
    if (!this.origin(req)) throw new Error('Origen no autorizado. Comprueba IMPER_FRONT_ORIGIN y el origen de la interfaz.');
  }
  private ensureAdmin(req: SessionRequest): void {
    this.ensureLoopback(req);
    if (!req.session?.user) throw new Error('Debes iniciar sesión.');
    const user: any = this.database.handle.prepare('SELECT username,full_name,role,active FROM users WHERE id=?').get(req.session.user.id);
    if (!user || !user.active) throw new Error('La cuenta está inactiva. Inicia sesión con una cuenta habilitada.');
    if (user.role !== 'admin') throw new Error('Se requieren permisos de administrador.');
    req.session.user = { ...req.session.user, ...user };
  }
  private regenerate(req: SessionRequest): Promise<void> {
    return new Promise((resolve, reject) => req.session.regenerate((err) => err ? reject(err) : resolve()));
  }
  private destroy(req: SessionRequest): Promise<void> {
    return new Promise((resolve, reject) => req.session.destroy((err) => err ? reject(err) : resolve()));
  }

  @Post('rpc')
  async invoke(@Req() req: SessionRequest, @Body() body: any, @Res({ passthrough: true }) res: Response): Promise<any> {
    try {
      this.ensureOrigin(req);
      if (!body || typeof body !== 'object' || Array.isArray(body) ||
          Object.keys(body).some((key) => !['channel', 'data'].includes(key)) ||
          typeof body.channel !== 'string') {
        throw new Error('La solicitud RPC debe incluir un canal registrado y un objeto data.');
      }
      const current = req.session.user;
      const result = await this.rpc.dispatch(body.channel, body.data, current);
      if (body.channel === 'auth:login') {
        await this.regenerate(req);
        req.session.user = result.user;
      } else if (body.channel === 'auth:logout' || body.channel === 'backup:restore' || body.channel === 'settings:chooseDataDir') {
        await this.destroy(req);
        const secure = process.env.IMPER_COOKIE_SECURE === 'true' ? true : (process.env.IMPER_COOKIE_SECURE === 'false' ? false : req.secure);
        res.clearCookie('imper.sid', { httpOnly: true, sameSite: 'lax', secure, path: '/' });
      } else if (result.user) req.session.user = result.user;
      return { ok: true, data: result.data };
    } catch (error: any) {
      return { ok: false, error: messageOf(error) };
    }
  }

  @Post('backups/upload')
  async uploadBackup(@Req() req: SessionRequest, @Body() body: any): Promise<any> {
    try {
      this.ensureOrigin(req);
      this.ensureAdmin(req);
      if (!body || typeof body.name !== 'string' || typeof body.contentBase64 !== 'string') {
        throw new Error('Envía el nombre y el contenido base64 del respaldo.');
      }
      const name = path.basename(body.name);
      if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,100}\.db$/i.test(name) || name.includes('..')) {
        throw new Error('El nombre del archivo de respaldo no es válido.');
      }
      if (body.contentBase64.length > 40 * 1024 * 1024 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(body.contentBase64)) {
        throw new Error('El contenido del respaldo no es válido o supera el tamaño permitido (30 MB).');
      }
      const buffer = Buffer.from(body.contentBase64, 'base64');
      if (buffer.length < 100 || buffer.length > 30 * 1024 * 1024 || buffer.subarray(0, 16).toString() !== 'SQLite format 3\0') {
        throw new Error('El archivo cargado no es una base SQLite válida o supera 30 MB.');
      }
      const dir = path.join(this.database.directory, 'respaldos');
      fs.mkdirSync(dir, { recursive: true });
      const outputName = `titos-upload-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.db`;
      const target = path.join(dir, outputName);
      fs.writeFileSync(target, buffer, { flag: 'wx', mode: 0o600 });
      let candidate: any;
      try {
        candidate = new Database(target, { readonly: true, fileMustExist: true });
        if (candidate.pragma('quick_check', { simple: true }) !== 'ok') throw new Error('La comprobación de integridad no pasó.');
        const tables = candidate.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((row: any) => row.name);
        if (!tables.includes('users') || !tables.includes('products') || !tables.includes('settings')) throw new Error('Faltan tablas requeridas por la aplicación.');
      } catch (error: any) {
        try { candidate?.close(); } catch {}
        fs.unlinkSync(target);
        throw new Error(`El respaldo no es válido: ${error.message}`);
      } finally { try { candidate?.close(); } catch {} }
      return { ok: true, data: { file: outputName, name: outputName } };
    } catch (error: any) {
      return { ok: false, error: messageOf(error) };
    }
  }

  @Get('backups/:name/download')
  async downloadBackup(@Param('name') name: string, @Req() req: SessionRequest, @Res() res: Response): Promise<void> {
    try {
      if (!this.originOrReferer(req)) throw new Error('Origen no autorizado.');
      this.ensureAdmin(req);
      const safe = path.basename(name);
      if (safe !== name || !/^titos-[a-z0-9-]+\.db$/i.test(safe)) throw new Error('Identificador de respaldo no válido.');
      const file = path.join(this.database.directory, 'respaldos', safe);
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) throw new Error('Archivo de respaldo no encontrado.');
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${safe}"`);
      res.sendFile(file);
    } catch (error: any) {
      res.status(403).json({ ok: false, error: messageOf(error) });
    }
  }

  @Get('invoices/:id/print')
  async printableInvoice(@Param('id') rawId: string, @Query('format') format: string, @Req() req: SessionRequest, @Res() res: Response): Promise<void> {
    try {
      this.ensureLoopback(req);
      if (!this.originOrReferer(req)) throw new Error('Origen no autorizado.');
      const result = await this.rpc.dispatch('invoice:preview', { saleId: rawId, format }, req.session?.user);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Disposition', `inline; filename="${String(result.data.downloadName).replace(/[^a-zA-Z0-9_.-]/g, '_')}"`);
      res.send(result.data.html);
    } catch (error: any) { res.status(401).json({ ok: false, error: messageOf(error) }); }
  }
}
