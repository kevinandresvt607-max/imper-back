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
exports.WhatsAppDatabaseService = void 0;
const common_1 = require("@nestjs/common");
const better_sqlite3_1 = __importDefault(require("better-sqlite3"));
const fs = __importStar(require("node:fs"));
const path = __importStar(require("node:path"));
const database_port_1 = require("../../../shared/domain/ports/database.port");
let WhatsAppDatabaseService = class WhatsAppDatabaseService {
    file;
    handle;
    constructor(appDatabase) {
        const configured = process.env.WHATSAPP_DB_PATH;
        if (configured && (!path.isAbsolute(configured) ||
            (process.platform === 'win32' && (/^(?:\\\\|\/\/)/.test(configured) || /^\\\\[?.]\\/.test(configured))))) {
            throw new Error('WHATSAPP_DB_PATH debe ser una ruta absoluta local.');
        }
        this.file = path.resolve(configured || path.join(appDatabase.applicationDataDirectory(), 'whatsapp', 'whatsapp.db'));
        const mainDatabase = path.resolve(this.databaseFile(appDatabase));
        if (process.platform === 'win32' ? this.file.toLowerCase() === mainDatabase.toLowerCase() : this.file === mainDatabase) {
            throw new Error('WHATSAPP_DB_PATH no puede apuntar a la base principal titos.db.');
        }
        fs.mkdirSync(path.dirname(this.file), { recursive: true });
        this.handle = new better_sqlite3_1.default(this.file);
        this.handle.pragma('journal_mode = WAL');
        this.handle.pragma('foreign_keys = ON');
        this.handle.exec(`
      CREATE TABLE IF NOT EXISTS catalog (
        product_id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        price INTEGER NOT NULL,
        active INTEGER NOT NULL DEFAULT 1
      );
      CREATE TABLE IF NOT EXISTS conversations (
        phone TEXT PRIMARY KEY,
        customer_name TEXT NOT NULL,
        stage TEXT NOT NULL,
        state_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS inbound_messages (
        message_id TEXT PRIMARY KEY,
        phone TEXT NOT NULL,
        reply TEXT NOT NULL,
        sent_at TEXT,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS remote_orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        external_id TEXT NOT NULL UNIQUE,
        payload_json TEXT NOT NULL,
        imported_at TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_remote_orders_pending ON remote_orders(imported_at, id);
      CREATE INDEX IF NOT EXISTS idx_inbound_messages_unsent ON inbound_messages(sent_at, created_at);
    `);
    }
    databaseFile(database) {
        return path.join(database.directory, 'titos.db');
    }
    onModuleDestroy() {
        if (this.handle.open) {
            this.handle.pragma('wal_checkpoint(TRUNCATE)');
            this.handle.close();
        }
    }
};
exports.WhatsAppDatabaseService = WhatsAppDatabaseService;
exports.WhatsAppDatabaseService = WhatsAppDatabaseService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [database_port_1.DatabasePort])
], WhatsAppDatabaseService);
//# sourceMappingURL=whatsapp-database.service.js.map