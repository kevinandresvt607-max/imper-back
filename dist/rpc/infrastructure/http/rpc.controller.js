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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RpcController = void 0;
const common_1 = require("@nestjs/common");
const rpc_service_1 = require("../../application/rpc.service");
const fs = __importStar(require("node:fs"));
const path = __importStar(require("node:path"));
const crypto = __importStar(require("node:crypto"));
const node_net_1 = require("node:net");
const better_sqlite3_1 = __importDefault(require("better-sqlite3"));
const database_port_1 = require("../../../shared/domain/ports/database.port");
const config_1 = require("../../../shared/config/config");
function messageOf(error) {
    const raw = error?.response?.message ?? error?.message;
    return Array.isArray(raw) ? raw.join('; ') : (typeof raw === 'string' ? raw : 'Ocurrió un error inesperado.');
}
let RpcController = class RpcController {
    rpc;
    database;
    constructor(rpc, database) {
        this.rpc = rpc;
        this.database = database;
    }
    origin(req) {
        return req.get('origin') === (0, config_1.getFrontOrigin)();
    }
    ensureLoopback(req) {
        const normalize = (address) => address.toLowerCase().replace(/^::ffff:/, '');
        const loopback = (address) => {
            const normalized = normalize(address);
            return normalized === '::1' || normalized.startsWith('127.');
        };
        const peer = normalize(req.socket.remoteAddress || '');
        const configuredProxy = process.env.IMPER_TRUSTED_PROXY;
        if (configuredProxy && peer === normalize(configuredProxy)) {
            const forwarded = req.get('x-forwarded-for')?.split(',')[0].trim();
            if (forwarded && (!(0, node_net_1.isIP)(forwarded) || !loopback(forwarded))) {
                throw new Error('Esta operación sólo está disponible desde la computadora local.');
            }
        }
        else if (!loopback(peer)) {
            throw new Error('Esta operación sólo está disponible desde la computadora local.');
        }
    }
    originOrReferer(req) {
        if (req.get('origin'))
            return this.origin(req);
        try {
            return new URL(req.get('referer') || '').origin === (0, config_1.getFrontOrigin)();
        }
        catch {
            return false;
        }
    }
    ensureOrigin(req) {
        this.ensureLoopback(req);
        if (!this.origin(req))
            throw new Error('Origen no autorizado. Comprueba IMPER_FRONT_ORIGIN y el origen de la interfaz.');
    }
    ensureAdmin(req) {
        this.ensureLoopback(req);
        if (!req.session?.user)
            throw new Error('Debes iniciar sesión.');
        const user = this.database.handle.prepare('SELECT username,full_name,role,active FROM users WHERE id=?').get(req.session.user.id);
        if (!user || !user.active)
            throw new Error('La cuenta está inactiva. Inicia sesión con una cuenta habilitada.');
        if (user.role !== 'admin')
            throw new Error('Se requieren permisos de administrador.');
        req.session.user = { ...req.session.user, ...user };
    }
    regenerate(req) {
        return new Promise((resolve, reject) => req.session.regenerate((err) => err ? reject(err) : resolve()));
    }
    destroy(req) {
        return new Promise((resolve, reject) => req.session.destroy((err) => err ? reject(err) : resolve()));
    }
    async invoke(req, body, res) {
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
            }
            else if (body.channel === 'auth:logout' || body.channel === 'backup:restore' || body.channel === 'settings:chooseDataDir') {
                await this.destroy(req);
                const secure = process.env.IMPER_COOKIE_SECURE === 'true' ? true : (process.env.IMPER_COOKIE_SECURE === 'false' ? false : req.secure);
                res.clearCookie('imper.sid', { httpOnly: true, sameSite: 'lax', secure, path: '/' });
            }
            else if (result.user)
                req.session.user = result.user;
            return { ok: true, data: result.data };
        }
        catch (error) {
            return { ok: false, error: messageOf(error) };
        }
    }
    async uploadBackup(req, body) {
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
            let candidate;
            try {
                candidate = new better_sqlite3_1.default(target, { readonly: true, fileMustExist: true });
                if (candidate.pragma('quick_check', { simple: true }) !== 'ok')
                    throw new Error('La comprobación de integridad no pasó.');
                const tables = candidate.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((row) => row.name);
                if (!tables.includes('users') || !tables.includes('products') || !tables.includes('settings'))
                    throw new Error('Faltan tablas requeridas por la aplicación.');
            }
            catch (error) {
                try {
                    candidate?.close();
                }
                catch { }
                fs.unlinkSync(target);
                throw new Error(`El respaldo no es válido: ${error.message}`);
            }
            finally {
                try {
                    candidate?.close();
                }
                catch { }
            }
            return { ok: true, data: { file: outputName, name: outputName } };
        }
        catch (error) {
            return { ok: false, error: messageOf(error) };
        }
    }
    async downloadBackup(name, req, res) {
        try {
            if (!this.originOrReferer(req))
                throw new Error('Origen no autorizado.');
            this.ensureAdmin(req);
            const safe = path.basename(name);
            if (safe !== name || !/^titos-[a-z0-9-]+\.db$/i.test(safe))
                throw new Error('Identificador de respaldo no válido.');
            const file = path.join(this.database.directory, 'respaldos', safe);
            if (!fs.existsSync(file) || !fs.statSync(file).isFile())
                throw new Error('Archivo de respaldo no encontrado.');
            res.setHeader('Content-Type', 'application/octet-stream');
            res.setHeader('Content-Disposition', `attachment; filename="${safe}"`);
            res.sendFile(file);
        }
        catch (error) {
            res.status(403).json({ ok: false, error: messageOf(error) });
        }
    }
    async printableInvoice(rawId, format, req, res) {
        try {
            this.ensureLoopback(req);
            if (!this.originOrReferer(req))
                throw new Error('Origen no autorizado.');
            const result = await this.rpc.dispatch('invoice:preview', { saleId: rawId, format }, req.session?.user);
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.setHeader('Content-Disposition', `inline; filename="${String(result.data.downloadName).replace(/[^a-zA-Z0-9_.-]/g, '_')}"`);
            res.send(result.data.html);
        }
        catch (error) {
            res.status(401).json({ ok: false, error: messageOf(error) });
        }
    }
};
exports.RpcController = RpcController;
__decorate([
    (0, common_1.Post)('rpc'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Res)({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object, Object]),
    __metadata("design:returntype", Promise)
], RpcController.prototype, "invoke", null);
__decorate([
    (0, common_1.Post)('backups/upload'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], RpcController.prototype, "uploadBackup", null);
__decorate([
    (0, common_1.Get)('backups/:name/download'),
    __param(0, (0, common_1.Param)('name')),
    __param(1, (0, common_1.Req)()),
    __param(2, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object]),
    __metadata("design:returntype", Promise)
], RpcController.prototype, "downloadBackup", null);
__decorate([
    (0, common_1.Get)('invoices/:id/print'),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Query)('format')),
    __param(2, (0, common_1.Req)()),
    __param(3, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, Object, Object]),
    __metadata("design:returntype", Promise)
], RpcController.prototype, "printableInvoice", null);
exports.RpcController = RpcController = __decorate([
    (0, common_1.Controller)('api'),
    __metadata("design:paramtypes", [rpc_service_1.RpcService, database_port_1.DatabasePort])
], RpcController);
//# sourceMappingURL=rpc.controller.js.map