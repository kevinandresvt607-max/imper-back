"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DatabaseService = void 0;
const common_1 = require("@nestjs/common");
const better_sqlite3_1 = __importDefault(require("better-sqlite3"));
const fs = __importStar(require("node:fs"));
const os = __importStar(require("node:os"));
const path = __importStar(require("node:path"));
const crypto = __importStar(require("node:crypto"));
const schema_1 = require("./schema");
let DatabaseService = class DatabaseService {
    directory;
    handle;
    constructor() {
        this.directory = this.resolveDirectory();
        fs.mkdirSync(this.directory, { recursive: true });
        fs.mkdirSync(path.join(this.directory, 'facturas'), { recursive: true });
        fs.mkdirSync(path.join(this.directory, 'respaldos'), { recursive: true });
        this.handle = new better_sqlite3_1.default(path.join(this.directory, 'titos.db'));
        this.handle.pragma('journal_mode = WAL');
        this.handle.pragma('foreign_keys = ON');
        (0, schema_1.migrate)(this.handle);
    }
    resolveDirectory() {
        if (process.env.IMPER_DATA_DIR)
            return path.resolve(process.env.IMPER_DATA_DIR);
        const defaultDir = this.defaultDirectory();
        try {
            const config = JSON.parse(fs.readFileSync(path.join(defaultDir, 'config.json'), 'utf8'));
            const selected = config?.dataDir;
            if (typeof selected === 'string' && this.isLocalAbsolute(selected)) {
                const resolved = path.resolve(selected);
                if (fs.statSync(resolved).isDirectory() && fs.existsSync(path.join(resolved, 'titos.db')))
                    return resolved;
            }
        }
        catch { }
        return defaultDir;
    }
    defaultDirectory() {
        if (process.platform === 'win32') {
            const fixed = 'C:\\TitosExpressData';
            try {
                fs.mkdirSync(fixed, { recursive: true });
                return fixed;
            }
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
    isLocalAbsolute(value) {
        if (!path.isAbsolute(value))
            return false;
        if (process.platform === 'win32' && (/^(?:\\\\|\/\/)/.test(value) || /^\\\\[?.]\\/.test(value)))
            return false;
        return true;
    }
    assertSwitchPath(directory) {
        if (!this.isLocalAbsolute(directory))
            throw new Error('La carpeta debe ser una ruta absoluta local; no se admiten rutas UNC o de red.');
        const resolved = path.resolve(directory);
        if (resolved === path.parse(resolved).root)
            throw new Error('No se puede usar la raíz de una unidad como carpeta de datos.');
        return resolved;
    }
    assertDatabaseFile(file) {
        const candidate = new better_sqlite3_1.default(file, { readonly: true, fileMustExist: true });
        try {
            if (candidate.pragma('quick_check', { simple: true }) !== 'ok')
                throw new Error('La base de datos no pasó la comprobación de integridad.');
            const tables = candidate.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((row) => row.name);
            if (!tables.includes('users') || !tables.includes('products') || !tables.includes('settings')) {
                throw new Error('La base de datos no tiene el esquema de Tito’s Express.');
            }
        }
        finally {
            candidate.close();
        }
    }
    cleanTemporaryCopySidecars(file) {
        for (const suffix of ['-wal', '-shm', '-journal']) {
            const sidecar = `${file}${suffix}`;
            try {
                const stat = fs.lstatSync(sidecar);
                if (!stat.isFile() || stat.isSymbolicLink()) {
                    throw new Error(`El archivo temporal SQLite ${path.basename(sidecar)} no es un archivo normal.`);
                }
                fs.unlinkSync(sidecar);
            }
            catch (error) {
                if (error.code !== 'ENOENT')
                    throw error;
            }
        }
    }
    switchDirectory(directory) {
        const target = this.assertSwitchPath(directory);
        const current = fs.realpathSync(this.directory);
        if (process.platform === 'win32' ? target.toLowerCase() === current.toLowerCase() : target === current)
            return current;
        fs.mkdirSync(target, { recursive: true });
        const canonicalTarget = fs.realpathSync(target);
        this.assertSwitchPath(canonicalTarget);
        const relativeToCurrent = path.relative(current, canonicalTarget);
        const relativeToTarget = path.relative(canonicalTarget, current);
        const isWithin = (relative) => relative === '' ||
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
            if (targetStat.isSymbolicLink() || !targetStat.isFile())
                throw new Error('La ruta titos.db de destino debe ser un archivo local normal, no un enlace.');
            this.assertDatabaseFile(targetDb);
        }
        else {
            const checkpoint = this.handle.pragma('wal_checkpoint(TRUNCATE)')[0];
            if (checkpoint?.busy)
                throw new Error('La base de datos está ocupada; inténtalo de nuevo cuando no haya operaciones activas.');
            let stage;
            do {
                stage = path.join(canonicalTarget, `titos.db.copy-${crypto.randomBytes(8).toString('hex')}`);
            } while ([stage, `${stage}-wal`, `${stage}-shm`, `${stage}-journal`].some((file) => fs.existsSync(file)));
            try {
                fs.copyFileSync(path.join(current, 'titos.db'), stage, fs.constants.COPYFILE_EXCL);
                this.assertDatabaseFile(stage);
                this.cleanTemporaryCopySidecars(stage);
                fs.renameSync(stage, targetDb);
                createdCopy = true;
            }
            catch (error) {
                try {
                    this.cleanTemporaryCopySidecars(stage);
                }
                catch { }
                try {
                    if (fs.existsSync(stage))
                        fs.unlinkSync(stage);
                }
                catch { }
                throw error;
            }
        }
        let next = null;
        try {
            next = new better_sqlite3_1.default(targetDb);
            next.pragma('journal_mode = WAL');
            next.pragma('foreign_keys = ON');
            (0, schema_1.migrate)(next);
            this.handle.close();
            this.handle = next;
            this.directory = canonicalTarget;
            return canonicalTarget;
        }
        catch (error) {
            try {
                if (next?.open)
                    next.close();
            }
            catch { }
            if (createdCopy) {
                try {
                    this.assertDatabaseFile(targetDb);
                }
                catch {
                    try {
                        fs.unlinkSync(targetDb);
                    }
                    catch { }
                }
            }
            throw error;
        }
    }
    persistSelectedDirectory(directory) {
        const anchor = this.defaultDirectory();
        const configPath = path.join(anchor, 'config.json');
        let config = {};
        try {
            config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
            if (!config || typeof config !== 'object' || Array.isArray(config))
                config = {};
        }
        catch (error) {
            if (error.code !== 'ENOENT')
                throw new Error(`No se pudo leer la configuración de carpeta: ${error.message}`);
        }
        const temporary = `${configPath}.tmp-${crypto.randomBytes(6).toString('hex')}`;
        fs.writeFileSync(temporary, JSON.stringify({ ...config, dataDir: directory }, null, 2), { mode: 0o600, flag: 'wx' });
        fs.renameSync(temporary, configPath);
    }
    applicationDataDirectory() {
        if (process.platform === 'win32') {
            return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'ImperBack');
        }
        if (process.platform === 'darwin')
            return path.join(os.homedir(), 'Library', 'Application Support', 'ImperBack');
        const xdg = process.env.XDG_DATA_HOME;
        const base = xdg && path.isAbsolute(xdg) ? xdg : path.join(os.homedir(), '.local', 'share');
        return path.join(base, 'imper-back');
    }
    now() {
        const d = new Date();
        const p = (n) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
    }
    transaction(fn) { return this.handle.transaction(fn)(); }
    reopen() {
        this.handle = new better_sqlite3_1.default(path.join(this.directory, 'titos.db'));
        this.handle.pragma('journal_mode = WAL');
        this.handle.pragma('foreign_keys = ON');
        (0, schema_1.migrate)(this.handle);
    }
    onModuleDestroy() { this.handle.close(); }
};
exports.DatabaseService = DatabaseService;
exports.DatabaseService = DatabaseService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [])
], DatabaseService);
//# sourceMappingURL=database.service.js.map