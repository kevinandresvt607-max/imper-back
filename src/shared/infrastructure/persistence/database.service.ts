import { Injectable, OnModuleDestroy } from '@nestjs/common';
import Database from 'better-sqlite3';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { migrate } from './schema';

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  directory: string;
  handle: Database.Database;

  constructor() {
    this.directory = this.resolveDirectory();
    fs.mkdirSync(this.directory, { recursive: true });
    fs.mkdirSync(path.join(this.directory, 'facturas'), { recursive: true });
    fs.mkdirSync(path.join(this.directory, 'respaldos'), { recursive: true });
    this.handle = new Database(path.join(this.directory, 'titos.db'));
    this.handle.pragma('journal_mode = WAL');
    this.handle.pragma('foreign_keys = ON');
    migrate(this.handle);
  }

  private resolveDirectory(): string {
    if (process.env.IMPER_DATA_DIR) return path.resolve(process.env.IMPER_DATA_DIR);
    const defaultDir = this.defaultDirectory();
    try {
      const config = JSON.parse(fs.readFileSync(path.join(defaultDir, 'config.json'), 'utf8'));
      const selected = config?.dataDir;
      if (typeof selected === 'string' && this.isLocalAbsolute(selected)) {
        const resolved = path.resolve(selected);
        if (fs.statSync(resolved).isDirectory() && fs.existsSync(path.join(resolved, 'titos.db'))) return resolved;
      }
    } catch { /* no hay una carpeta elegida válida; usar el destino compatible */ }
    return defaultDir;
  }

  private defaultDirectory(): string {
    if (process.platform === 'win32') {
      const fixed = 'C:\\TitosExpressData';
      try { fs.mkdirSync(fixed, { recursive: true }); return fixed; }
      catch {
        const documents = path.join(os.homedir(), 'Documents', 'TitosExpressData');
        fs.mkdirSync(documents, { recursive: true });
        return documents;
      }
    }
    const home = path.join(os.homedir(), 'TitosExpressData');
    fs.mkdirSync(home, { recursive: true });
    return home;
  }

  private isLocalAbsolute(value: string): boolean {
    if (!path.isAbsolute(value)) return false;
    if (process.platform === 'win32' && (/^(?:\\\\|\/\/)/.test(value) || /^\\\\[?.]\\/.test(value))) return false;
    return true;
  }

  private assertSwitchPath(directory: string): string {
    if (!this.isLocalAbsolute(directory)) throw new Error('La carpeta debe ser una ruta absoluta local; no se admiten rutas UNC o de red.');
    const resolved = path.resolve(directory);
    if (resolved === path.parse(resolved).root) throw new Error('No se puede usar la raíz de una unidad como carpeta de datos.');
    return resolved;
  }

  private assertDatabaseFile(file: string): void {
    const candidate = new Database(file, { readonly: true, fileMustExist: true });
    try {
      if (candidate.pragma('quick_check', { simple: true }) !== 'ok') throw new Error('La base de datos no pasó la comprobación de integridad.');
      const tables = candidate.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((row: any) => row.name);
      if (!tables.includes('users') || !tables.includes('products') || !tables.includes('settings')) {
        throw new Error('La base de datos no tiene el esquema de Tito’s Express.');
      }
    } finally { candidate.close(); }
  }

  private cleanTemporaryCopySidecars(file: string): void {
    for (const suffix of ['-wal', '-shm', '-journal']) {
      const sidecar = `${file}${suffix}`;
      try {
        const stat = fs.lstatSync(sidecar);
        if (!stat.isFile() || stat.isSymbolicLink()) {
          throw new Error(`El archivo temporal SQLite ${path.basename(sidecar)} no es un archivo normal.`);
        }
        fs.unlinkSync(sidecar);
      } catch (error: any) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
  }

  switchDirectory(directory: string): string {
    const target = this.assertSwitchPath(directory);
    const current = fs.realpathSync(this.directory);
    if (process.platform === 'win32' ? target.toLowerCase() === current.toLowerCase() : target === current) return current;
    fs.mkdirSync(target, { recursive: true });
    const canonicalTarget = fs.realpathSync(target);
    this.assertSwitchPath(canonicalTarget);
    const relativeToCurrent = path.relative(current, canonicalTarget);
    const relativeToTarget = path.relative(canonicalTarget, current);
    const isWithin = (relative: string) => relative === '' ||
      (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
    if (isWithin(relativeToCurrent) || isWithin(relativeToTarget)) {
      throw new Error('La nueva carpeta de datos no puede estar dentro de la carpeta actual ni contenerla.');
    }
    fs.mkdirSync(path.join(canonicalTarget, 'facturas'), { recursive: true });
    fs.mkdirSync(path.join(canonicalTarget, 'respaldos'), { recursive: true });
    const targetDb = path.join(canonicalTarget, 'titos.db');
    let createdCopy = false;
    if (fs.existsSync(targetDb)) {
      const targetStat = fs.lstatSync(targetDb);
      if (targetStat.isSymbolicLink() || !targetStat.isFile()) throw new Error('La ruta titos.db de destino debe ser un archivo local normal, no un enlace.');
      this.assertDatabaseFile(targetDb);
    } else {
      const checkpoint: any = (this.handle.pragma('wal_checkpoint(TRUNCATE)') as any[])[0];
      if (checkpoint?.busy) throw new Error('La base de datos está ocupada; inténtalo de nuevo cuando no haya operaciones activas.');
      let stage: string;
      do {
        stage = path.join(canonicalTarget, `titos.db.copy-${crypto.randomBytes(8).toString('hex')}`);
      } while ([stage, `${stage}-wal`, `${stage}-shm`, `${stage}-journal`].some((file) => fs.existsSync(file)));
      try {
        fs.copyFileSync(path.join(current, 'titos.db'), stage, fs.constants.COPYFILE_EXCL);
        this.assertDatabaseFile(stage);
        // SQLite sidecars keep the temporary basename; remove them before renaming the main file.
        this.cleanTemporaryCopySidecars(stage);
        fs.renameSync(stage, targetDb);
        createdCopy = true;
      } catch (error) {
        try { this.cleanTemporaryCopySidecars(stage); } catch {}
        try { if (fs.existsSync(stage)) fs.unlinkSync(stage); } catch {}
        throw error;
      }
    }

    let next: Database.Database | null = null;
    try {
      next = new Database(targetDb);
      next.pragma('journal_mode = WAL');
      next.pragma('foreign_keys = ON');
      migrate(next);
      this.handle.close();
      this.handle = next;
      this.directory = canonicalTarget;
      return canonicalTarget;
    } catch (error) {
      try { if (next?.open) next.close(); } catch {}
      // The copied database remains a valid recoverable copy even if switching failed.
      if (createdCopy) {
        try { this.assertDatabaseFile(targetDb); } catch { try { fs.unlinkSync(targetDb); } catch {} }
      }
      throw error;
    }
  }

  persistSelectedDirectory(directory: string): void {
    const anchor = this.defaultDirectory();
    const configPath = path.join(anchor, 'config.json');
    let config: any = {};
    try {
      config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      if (!config || typeof config !== 'object' || Array.isArray(config)) config = {};
    } catch (error: any) {
      if (error.code !== 'ENOENT') throw new Error(`No se pudo leer la configuración de carpeta: ${error.message}`);
    }
    const temporary = `${configPath}.tmp-${crypto.randomBytes(6).toString('hex')}`;
    fs.writeFileSync(temporary, JSON.stringify({ ...config, dataDir: directory }, null, 2), { mode: 0o600, flag: 'wx' });
    fs.renameSync(temporary, configPath);
  }

  applicationDataDirectory(): string {
    if (process.platform === 'win32') {
      return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'ImperBack');
    }
    if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'ImperBack');
    const xdg = process.env.XDG_DATA_HOME;
    const base = xdg && path.isAbsolute(xdg) ? xdg : path.join(os.homedir(), '.local', 'share');
    return path.join(base, 'imper-back');
  }

  now(): string {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  }

  transaction<T>(fn: () => T): T { return this.handle.transaction(fn)(); }
  reopen(): void {
    this.handle = new Database(path.join(this.directory, 'titos.db'));
    this.handle.pragma('journal_mode = WAL');
    this.handle.pragma('foreign_keys = ON');
    migrate(this.handle);
  }
  onModuleDestroy(): void { this.handle.close(); }
}
