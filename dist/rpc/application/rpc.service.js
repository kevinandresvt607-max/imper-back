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
Object.defineProperty(exports, "__esModule", { value: true });
exports.RpcService = void 0;
const common_1 = require("@nestjs/common");
const database_port_1 = require("../../shared/domain/ports/database.port");
const firebase_auth_service_1 = require("../../shared/infrastructure/firebase/firebase-auth.service");
const crypto = __importStar(require("node:crypto"));
const fs = __importStar(require("node:fs"));
const path = __importStar(require("node:path"));
const zlib = __importStar(require("node:zlib"));
const STATUSES = ['pendiente', 'confirmado', 'preparando', 'listo', 'entregado', 'cancelado'];
const NEXT_STATUS = {
    pendiente: ['confirmado', 'cancelado'], confirmado: ['preparando', 'cancelado'],
    preparando: ['listo', 'cancelado'], listo: ['entregado', 'cancelado'], entregado: [], cancelado: [],
};
const SETTINGS = ['business_name', 'nit', 'address', 'phone', 'city', 'invoice_prefix', 'invoice_next',
    'tax_percent', 'invoice_footer', 'invoice_format', 'sede_name'];
let RpcService = class RpcService {
    database;
    firebaseAuth;
    h;
    get db() { return this.database.handle; }
    constructor(database, firebaseAuth) {
        this.database = database;
        this.firebaseAuth = firebaseAuth;
        this.h = {
            'auth:login': (d) => this.login(d), 'auth:forgotPassword': (d) => this.forgotPassword(d),
            'auth:logout': (_d, u) => this.need(u) && true,
            'auth:me': (_d, u) => u || null, 'auth:changePassword': (d, u) => this.changePassword(d, this.need(u)),
            'backup:create': (_d, u) => { this.admin(u); return this.createBackup(); },
            'backup:list': (_d, u) => { this.admin(u); return this.backupList(); },
            'backup:restore': (d, u) => { this.admin(u); return this.restoreBackup(d); },
            'backup:exportDb': (_d, u) => { this.admin(u); return this.createBackup(); },
            'settings:get': (_d, u) => { this.need(u); return this.settings(); },
            'settings:save': (d, u) => this.saveSettings(d, this.admin(u)),
            'settings:dataDir': (_d, u) => { this.admin(u); return { path: this.database.directory }; },
            'settings:chooseDataDir': (d, u) => this.chooseDataDir(d, this.admin(u)),
            'customers:list': (d, u) => this.customerList(d, this.need(u)),
            'customers:save': (d, u) => this.saveCustomer(d, this.need(u)),
            'customers:archive': (d, u) => this.archiveCustomer(d, this.need(u)),
            'ingredients:list': (d, u) => this.ingredientList(d, this.need(u)),
            'ingredients:save': (d, u) => this.saveIngredient(d, this.admin(u)),
            'ingredients:archive': (d, u) => this.archiveIngredient(d, this.admin(u)),
            'ingredients:restore': (d, u) => this.restoreIngredient(d, this.admin(u)),
            'ingredients:adjust': (d, u) => this.adjustIngredient(d, this.need(u)),
            'ingredients:movements': (d, u) => this.ingredientMovements(d, this.need(u)),
            'ingredients:exportExcel': (d, u) => { this.need(u); return this.exportMovements(d); },
            'inventory:categories': (_d, u) => { this.need(u); return this.db.prepare('SELECT id,name FROM categories ORDER BY name').all(); },
            'inventory:saveCategory': (d, u) => this.saveCategory(d, this.admin(u)),
            'inventory:removeCategory': (d, u) => this.removeCategory(d, this.admin(u)),
            'inventory:list': (d, u) => this.inventoryList(d, this.need(u)),
            'inventory:get': (d, u) => this.inventoryGet(d, this.need(u)),
            'inventory:save': (d, u) => this.saveProduct(d, this.need(u)),
            'inventory:remove': (d, u) => this.archiveProduct(d, this.admin(u)),
            'inventory:restore': (d, u) => this.restoreProduct(d, this.admin(u)),
            'inventory:adjust': (d, u) => this.adjustProduct(d, this.need(u)),
            'inventory:movements': (d, u) => this.productMovements(d, this.need(u)),
            'inventory:lowStock': (_d, u) => this.lowStock(this.need(u)),
            'inventory:exportCsv': (_d, u) => this.exportCsv(this.need(u)),
            'recipes:get': (d, u) => this.recipeGet(d, this.need(u)),
            'recipes:save': (d, u) => this.saveRecipe(d, this.admin(u)),
            'recipes:remove': (d, u) => this.removeRecipe(d, this.admin(u)),
            'sales:products': (d, u) => this.saleProducts(d, this.need(u)),
            'sales:create': (d, u) => this.createSale(d, this.need(u)),
            'sales:list': (d, u) => this.saleList(d, this.need(u)),
            'sales:get': (d, u) => this.getSale(d, this.need(u)),
            'sales:void': (d, u) => this.voidSale(d, this.admin(u)),
            'sales:summary': (d, u) => this.saleSummary(d, this.need(u)),
            'orders:list': (d, u) => this.orderList(d, this.need(u)),
            'orders:get': (d, u) => this.getOrder(d, this.need(u)),
            'orders:create': (d, u) => this.createOrder(d, this.need(u)),
            'orders:setStatus': (d, u) => this.setOrderStatus(d, this.need(u)),
            'orders:openWhatsApp': (d, u) => this.whatsAppUrl(d, this.need(u)),
            'users:list': (_d, u) => this.userList(this.admin(u)),
            'users:create': (d, u) => this.createUser(d, this.admin(u)),
            'users:update': (d, u) => this.updateUser(d, this.admin(u)),
            'users:resetPassword': (d, u) => this.resetPassword(d, this.admin(u)),
            'invoice:kitchenPreview': (d, u) => this.invoiceHtml(d, this.need(u), true),
            'invoice:preview': (d, u) => this.invoiceHtml(d, this.need(u), false),
            'invoice:pdf': (d, u) => this.invoiceHtml(d, this.need(u), false, 'invoice:pdf'),
            'invoice:open': (d, u) => this.invoiceHtml(d, this.need(u), false, 'invoice:open'),
            'invoice:saveAs': (d, u) => this.invoiceHtml(d, this.need(u), false, 'invoice:saveAs'),
            'invoice:printKitchen': (d, u) => this.invoiceHtml(d, this.need(u), true, 'invoice:printKitchen'),
            'invoice:print': (d, u) => this.invoiceHtml(d, this.need(u), false, 'invoice:print'),
            'whatsapp:syncConfig': (_d, u) => this.syncConfig(this.need(u)),
            'whatsapp:saveSyncConfig': (d, u) => this.saveSyncConfig(d, this.admin(u)),
            'whatsapp:syncNow': (_d, u) => this.syncNow(this.need(u)),
        };
        try {
            const config = this.readConfig();
            const today = new Date().toISOString().slice(0, 10);
            if (config.lastAutoBackup !== today) {
                this.createBackup('auto');
                this.writeConfig({ lastAutoBackup: today });
            }
        }
        catch (error) {
            console.error(`El respaldo automático falló: ${error.message}`);
        }
    }
    async dispatch(channel, input, user) {
        if (typeof channel !== 'string' || !Object.prototype.hasOwnProperty.call(this.h, channel)) {
            throw new common_1.BadRequestException('La operación solicitada no está registrada.');
        }
        const data = input === undefined || input === null ? {} : input;
        if (typeof data !== 'object' || Array.isArray(data) || Object.getPrototypeOf(data) !== Object.prototype) {
            throw new common_1.BadRequestException('Los datos de la operación deben ser un objeto JSON.');
        }
        let principal = user;
        if (user && channel !== 'auth:login' && channel !== 'auth:logout') {
            const current = this.db.prepare('SELECT id,username,full_name,role,active,email FROM users WHERE id=?').get(user.id);
            if (!current || !current.active)
                throw new common_1.UnauthorizedException('La cuenta está inactiva. Inicia sesión con una cuenta habilitada.');
            principal = { id: current.id, username: current.username, full_name: current.full_name, role: current.role, email: current.email };
        }
        const response = await this.h[channel](data, principal);
        if (channel === 'auth:login')
            return { data: response, user: response };
        if (channel === 'auth:logout' || channel === 'backup:restore')
            return { data: response, user: null };
        return { data: response, user: principal || null };
    }
    need(u) { if (!u)
        throw new common_1.UnauthorizedException('Debes iniciar sesión.'); return u; }
    admin(u) { const user = this.need(u); if (user.role !== 'admin')
        throw new common_1.ForbiddenException('Se requieren permisos de administrador.'); return user; }
    id(v, label = 'Identificador') {
        const n = Number(v);
        if (!Number.isSafeInteger(n) || n < 1)
            throw new common_1.BadRequestException(`${label} no válido.`);
        return n;
    }
    num(v, label, min = 0, max = Number.MAX_SAFE_INTEGER) {
        const n = Number(v);
        if (!Number.isFinite(n) || n < min || n > max)
            throw new common_1.BadRequestException(`${label} no válido.`);
        return n;
    }
    money(v, label) { const n = this.num(v, label); if (!Number.isSafeInteger(n))
        throw new common_1.BadRequestException(`${label} debe ser un entero mayor o igual a 0.`); return n; }
    text(v, label, max = 500, required = false) {
        if (v !== undefined && v !== null && typeof v !== 'string' && typeof v !== 'number')
            throw new common_1.BadRequestException(`${label} no válido.`);
        const s = String(v ?? '').trim();
        if (required && !s)
            throw new common_1.BadRequestException(`${label} es obligatorio.`);
        if (s.length > max)
            throw new common_1.BadRequestException(`${label} supera el largo permitido.`);
        return s;
    }
    secret(v, label) {
        if (typeof v !== 'string' || v.length > 1024)
            throw new common_1.BadRequestException(`${label} no válida.`);
        return v;
    }
    limit(v, fallback, max) {
        if (v === undefined || v === null || v === '')
            return fallback;
        const n = Number(v);
        if (!Number.isInteger(n) || n < 1)
            throw new common_1.BadRequestException('El límite solicitado no es válido.');
        return Math.min(n, max);
    }
    setting(k, fallback = '') {
        return this.db.prepare('SELECT value FROM settings WHERE key = ?').get(k)?.value ?? fallback;
    }
    email(value) {
        const email = this.text(value, 'Correo', 254, true).toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
            throw new common_1.BadRequestException('Escribe un correo válido.');
        return email;
    }
    async login(d) {
        const email = this.email(d.email);
        const password = this.secret(d.password, 'Contraseña');
        if (!password)
            throw new common_1.BadRequestException('Ingresa usuario y contraseña.');
        const identity = await this.firebaseAuth.signIn(email, password);
        const firebaseEmail = this.email(identity.email || email);
        let row = this.db.prepare('SELECT * FROM users WHERE firebase_uid=?').get(identity.localId);
        if (!row)
            row = this.db.prepare('SELECT * FROM users WHERE email=? COLLATE NOCASE').get(firebaseEmail);
        if (!row && process.env.FIREBASE_BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase() === firebaseEmail) {
            const unlinkedAdmins = this.db.prepare("SELECT id FROM users WHERE role='admin' AND active=1 AND (email IS NULL OR email='') AND (firebase_uid IS NULL OR firebase_uid='')").all();
            if (unlinkedAdmins.length === 1) {
                this.db.prepare('UPDATE users SET email=?,firebase_uid=? WHERE id=?')
                    .run(firebaseEmail, identity.localId, unlinkedAdmins[0].id);
                row = this.db.prepare('SELECT * FROM users WHERE id=?').get(unlinkedAdmins[0].id);
            }
        }
        if (!row) {
            const hasAdmin = this.db.prepare("SELECT 1 FROM users WHERE role='admin' AND active=1 LIMIT 1").get();
            const role = !hasAdmin || process.env.FIREBASE_BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase() === firebaseEmail ? 'admin' : 'cajero';
            const now = this.database.now();
            const username = firebaseEmail;
            const fullName = firebaseEmail.split('@')[0] || firebaseEmail;
            const info = this.db.prepare('INSERT INTO users (username,email,firebase_uid,password_hash,full_name,role,active,created_at) VALUES (?,?,?,?,?,?,1,?)').run(username, firebaseEmail, identity.localId, 'firebase', fullName, role, now);
            row = this.db.prepare('SELECT * FROM users WHERE id=?').get(info.lastInsertRowid);
        }
        if (!row || !row.active || (row.firebase_uid && row.firebase_uid !== identity.localId)) {
            throw new common_1.UnauthorizedException('La cuenta no está vinculada a un usuario activo del sistema.');
        }
        this.db.prepare('UPDATE users SET email=?,firebase_uid=? WHERE id=?')
            .run(firebaseEmail, identity.localId, row.id);
        return { id: row.id, username: row.username, full_name: row.full_name, role: row.role, email: firebaseEmail };
    }
    async forgotPassword(d) {
        await this.firebaseAuth.sendPasswordReset(this.email(d.email));
        return { requested: true };
    }
    async changePassword(d, u) {
        const old = this.secret(d.oldPassword, 'Contraseña actual');
        const next = this.secret(d.newPassword, 'Nueva contraseña');
        if (next.length < 6)
            throw new common_1.BadRequestException('La nueva contraseña debe tener al menos 6 caracteres.');
        const row = this.db.prepare('SELECT email,firebase_uid FROM users WHERE id = ?').get(u.id);
        if (!row?.email || !row.firebase_uid)
            throw new common_1.BadRequestException('La cuenta aún no está vinculada a Firebase.');
        const updated = await this.firebaseAuth.changePassword(row.email, old, next);
        if (updated.localId !== row.firebase_uid)
            throw new common_1.UnauthorizedException('La identidad de Firebase no coincide con esta cuenta.');
        return true;
    }
    customerList(d, _u) {
        const where = [], args = [];
        if (!d.includeInactive)
            where.push('c.active = 1');
        if (d.search) {
            const q = `%${this.text(d.search, 'Búsqueda', 200)}%`;
            where.push("(c.name LIKE ? OR IFNULL(c.document,'') LIKE ? OR IFNULL(c.phone,'') LIKE ? OR IFNULL(c.email,'') LIKE ?)");
            args.push(q, q, q, q);
        }
        args.push(this.limit(d.limit, 500, 1000));
        return this.db.prepare(`SELECT c.*,(SELECT COUNT(*) FROM sales s WHERE s.customer_id=c.id) invoice_count FROM customers c ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY c.name COLLATE NOCASE LIMIT ?`).all(...args);
    }
    saveCustomer(d, _u) {
        const name = this.text(d.name, 'El nombre del cliente', 200, true);
        const fields = [name, this.text(d.document, 'Documento', 100) || null, this.text(d.phone, 'Teléfono', 50) || null,
            this.text(d.email, 'Correo', 200) || null, this.text(d.address, 'Dirección', 500) || null];
        const id = d.id ? this.id(d.id, 'Cliente') : 0;
        if (fields[1] && this.db.prepare('SELECT id FROM customers WHERE document=? AND id!=?').get(fields[1], id))
            throw new common_1.BadRequestException('Ya existe un cliente con ese documento.');
        if (id) {
            if (!this.db.prepare('SELECT id FROM customers WHERE id=?').get(id))
                throw new common_1.NotFoundException('Cliente no encontrado.');
            this.db.prepare('UPDATE customers SET name=?,document=?,phone=?,email=?,address=?,active=1 WHERE id=?').run(...fields, id);
            return { id };
        }
        return { id: Number(this.db.prepare('INSERT INTO customers(name,document,phone,email,address) VALUES(?,?,?,?,?)').run(...fields).lastInsertRowid) };
    }
    archiveCustomer(d, _u) { const r = this.db.prepare('UPDATE customers SET active=0 WHERE id=?').run(this.id(d.id, 'Cliente')); if (!r.changes)
        throw new common_1.NotFoundException('Cliente no encontrado.'); return true; }
    saveCategory(d, _u) {
        const name = this.text(d.name, 'El nombre de la categoría', 120, true), id = d.id ? this.id(d.id, 'Categoría') : 0;
        if (this.db.prepare('SELECT id FROM categories WHERE name=? COLLATE NOCASE AND id!=?').get(name, id))
            throw new common_1.BadRequestException('Ya existe una categoría con ese nombre.');
        if (id) {
            if (!this.db.prepare('SELECT id FROM categories WHERE id=?').get(id))
                throw new common_1.NotFoundException('Categoría no encontrada.');
            this.db.prepare('UPDATE categories SET name=? WHERE id=?').run(name, id);
            return { id };
        }
        try {
            return { id: Number(this.db.prepare('INSERT INTO categories(name) VALUES(?)').run(name).lastInsertRowid) };
        }
        catch (e) {
            throw new common_1.BadRequestException(e.message.includes('UNIQUE') ? 'Ya existe una categoría con ese nombre.' : e.message);
        }
    }
    removeCategory(d, _u) { const id = this.id(d.id, 'Categoría'); if (this.db.prepare('SELECT COUNT(*) c FROM products WHERE category_id=?').get(id).c)
        throw new common_1.BadRequestException('No se puede eliminar: hay productos en esta categoría.'); this.db.prepare('DELETE FROM categories WHERE id=?').run(id); return true; }
    inventoryList(d, u) {
        const w = [], a = [];
        if (!d.includeInactive)
            w.push('p.active=1');
        if (d.search) {
            const q = `%${this.text(d.search, 'Búsqueda', 200)}%`;
            w.push("(p.name LIKE ? OR IFNULL(p.sku,'') LIKE ?)");
            a.push(q, q);
        }
        if (d.categoryId) {
            w.push('p.category_id=?');
            a.push(this.id(d.categoryId, 'Categoría'));
        }
        if (d.lowStockOnly)
            w.push("p.inventory_mode='product' AND p.track_stock=1 AND p.stock<=p.min_stock");
        const rows = this.db.prepare(`SELECT p.*,c.name category_name FROM products p LEFT JOIN categories c ON c.id=p.category_id ${w.length ? `WHERE ${w.join(' AND ')}` : ''} ORDER BY p.name`).all(...a);
        return u.role === 'admin' ? rows : rows.map((r) => { const { cost, ...rest } = r; return rest; });
    }
    inventoryGet(d, u) { const row = this.db.prepare('SELECT p.*,c.name category_name FROM products p LEFT JOIN categories c ON c.id=p.category_id WHERE p.id=?').get(this.id(d.id, 'Producto')); if (!row)
        throw new common_1.NotFoundException('Producto no encontrado.'); if (u.role === 'admin')
        return row; const { cost, ...rest } = row; return rest; }
    saveProduct(d, u) {
        const id = d.id ? this.id(d.id, 'Producto') : 0;
        if (u.role !== 'admin')
            throw new common_1.ForbiddenException(id ? 'Solo el administrador puede modificar productos.' : 'Solo el administrador puede crear productos.');
        const name = this.text(d.name, 'El nombre', 200, true), price = this.money(d.price, 'El precio'), cost = this.money(d.cost ?? 0, 'El costo');
        const sku = this.text(d.sku, 'SKU', 100) || null, unit = this.text(d.unit ?? 'und', 'Unidad', 30) || 'und';
        const min = this.num(d.min_stock ?? 0, 'El stock mínimo'), hasStock = d.stock !== undefined && d.stock !== null, stock = hasStock ? this.num(d.stock, 'El stock') : 0;
        const category = d.category_id ? this.id(d.category_id, 'Categoría') : null, track = d.track_stock === 0 || d.track_stock === false ? 0 : 1, active = d.active === 0 || d.active === false ? 0 : 1;
        if (sku && this.db.prepare('SELECT id FROM products WHERE sku=? AND id!=?').get(sku, id))
            throw new common_1.BadRequestException('El SKU ya está en uso.');
        return this.database.transaction(() => {
            if (id) {
                const old = this.db.prepare('SELECT * FROM products WHERE id=?').get(id);
                if (!old)
                    throw new common_1.NotFoundException('Producto no encontrado.');
                this.db.prepare('UPDATE products SET sku=?,name=?,category_id=?,price=?,cost=?,min_stock=?,unit=?,track_stock=?,active=?,updated_at=? WHERE id=?').run(sku, name, category, price, cost, min, unit, track, active, this.database.now(), id);
                if (old.inventory_mode !== 'recipe' && hasStock && stock !== old.stock) {
                    this.db.prepare('UPDATE products SET stock=?,updated_at=? WHERE id=?').run(stock, this.database.now(), id);
                    this.db.prepare("INSERT INTO stock_movements(product_id,type,quantity,note,user_id,created_at) VALUES(?,'ajuste',?,'Existencia actualizada desde edición del plato',?,?)").run(id, stock, u.id, this.database.now());
                }
                return { id };
            }
            const info = this.db.prepare('INSERT INTO products(sku,name,category_id,price,cost,stock,min_stock,unit,track_stock,active,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(sku, name, category, price, cost, stock, min, unit, track, active, this.database.now(), this.database.now());
            const newId = Number(info.lastInsertRowid);
            if (stock > 0)
                this.db.prepare("INSERT INTO stock_movements(product_id,type,quantity,note,user_id,created_at) VALUES(?,'entrada',?,'Stock inicial',?,?)").run(newId, stock, u.id, this.database.now());
            return { id: newId };
        });
    }
    archiveProduct(d, _u) { const r = this.db.prepare('UPDATE products SET active=0,updated_at=? WHERE id=?').run(this.database.now(), this.id(d.id, 'Producto')); if (!r.changes)
        throw new common_1.NotFoundException('Producto no encontrado.'); return { archived: true }; }
    restoreProduct(d, _u) { const r = this.db.prepare('UPDATE products SET active=1,updated_at=? WHERE id=?').run(this.database.now(), this.id(d.id, 'Producto')); if (!r.changes)
        throw new common_1.NotFoundException('Producto no encontrado.'); return true; }
    adjustProduct(d, u) {
        const id = this.id(d.productId, 'Producto'), type = this.text(d.type, 'Tipo', 20), qty = this.num(d.quantity, 'La cantidad'), note = this.text(d.note, 'La nota', 500, true);
        if (!['entrada', 'salida', 'ajuste'].includes(type))
            throw new common_1.BadRequestException('Tipo de movimiento no válido.');
        if (type !== 'ajuste' && qty === 0)
            throw new common_1.BadRequestException('La cantidad debe ser mayor a 0.');
        return this.database.transaction(() => { const p = this.db.prepare('SELECT * FROM products WHERE id=?').get(id); if (!p)
            throw new common_1.NotFoundException('Producto no encontrado.'); if (p.inventory_mode === 'recipe')
            throw new common_1.BadRequestException('Este plato controla sus existencias por receta. Ajusta las materias primas.'); const next = type === 'entrada' ? p.stock + qty : type === 'salida' ? p.stock - qty : qty; if (next < 0)
            throw new common_1.BadRequestException('El stock no puede quedar negativo.'); this.db.prepare('UPDATE products SET stock=?,updated_at=? WHERE id=?').run(next, this.database.now(), id); this.db.prepare('INSERT INTO stock_movements(product_id,type,quantity,note,user_id,created_at) VALUES(?,?,?,?,?,?)').run(id, type, qty, note, u.id, this.database.now()); return true; });
    }
    productMovements(d, _u) { const limit = this.limit(d.limit, 100, 500), args = []; let where = ''; if (d.productId) {
        where = 'WHERE m.product_id=?';
        args.push(this.id(d.productId, 'Producto'));
    } args.push(limit); return this.db.prepare(`SELECT m.*,p.name product_name,u.username FROM stock_movements m JOIN products p ON p.id=m.product_id LEFT JOIN users u ON u.id=m.user_id ${where} ORDER BY m.id DESC LIMIT ?`).all(...args); }
    lowStock(_u) { return this.db.prepare("SELECT id,name,stock,min_stock,unit,'plato' type FROM products WHERE active=1 AND inventory_mode='product' AND track_stock=1 AND stock<=min_stock UNION ALL SELECT id,name,stock,min_stock,unit,'materia prima' type FROM ingredients WHERE active=1 AND stock<=min_stock ORDER BY stock").all(); }
    exportCsv(u) { const rows = this.db.prepare('SELECT p.sku,p.name,c.name category,p.price,p.cost,p.stock,p.min_stock,p.unit,p.active FROM products p LEFT JOIN categories c ON c.id=p.category_id ORDER BY p.name').all(); const headers = u.role === 'admin' ? ['sku', 'nombre', 'categoria', 'precio', 'costo', 'stock', 'stock_minimo', 'unidad', 'activo'] : ['sku', 'nombre', 'categoria', 'precio', 'stock', 'stock_minimo', 'unidad', 'activo']; const lines = [headers.join(';')]; for (const r of rows) {
        const cells = u.role === 'admin' ? [r.sku, r.name, r.category, r.price, r.cost, r.stock, r.min_stock, r.unit, r.active] : [r.sku, r.name, r.category, r.price, r.stock, r.min_stock, r.unit, r.active];
        lines.push(cells.map((v) => { let value = String(v ?? ''); if (/^[\s]*[=+\-@]/.test(value))
            value = `'${value}`; return `"${value.replace(/"/g, '""')}"`; }).join(';'));
    } return { filename: 'inventario.csv', mimeType: 'text/csv;charset=utf-8', content: `\uFEFF${lines.join('\r\n')}` }; }
    ingredientList(d, _u) { const w = [], a = []; if (!d.includeInactive)
        w.push('active=1'); if (d.search) {
        const q = `%${this.text(d.search, 'Búsqueda', 200)}%`;
        w.push("(name LIKE ? OR IFNULL(sku,'') LIKE ?)");
        a.push(q, q);
    } if (d.lowStockOnly)
        w.push('stock<=min_stock'); return this.db.prepare(`SELECT id,sku,name,stock,min_stock,unit,active FROM ingredients ${w.length ? `WHERE ${w.join(' AND ')}` : ''} ORDER BY name`).all(...a); }
    saveIngredient(d, u) {
        const name = this.text(d.name, 'El nombre de la materia prima', 200, true), has = d.stock !== undefined && d.stock !== null, stock = has ? this.num(d.stock, 'El stock') : 0, min = this.num(d.min_stock ?? 0, 'El stock mínimo'), sku = this.text(d.sku, 'SKU', 100) || null, unit = this.text(d.unit ?? 'und', 'Unidad', 30) || 'und', id = d.id ? this.id(d.id, 'Materia prima') : 0;
        if (sku && this.db.prepare('SELECT id FROM ingredients WHERE sku=? AND id!=?').get(sku, id))
            throw new common_1.BadRequestException('El código ya está en uso.');
        return this.database.transaction(() => { if (id) {
            const old = this.db.prepare('SELECT id,stock FROM ingredients WHERE id=?').get(id);
            if (!old)
                throw new common_1.NotFoundException('Materia prima no encontrada.');
            this.db.prepare('UPDATE ingredients SET sku=?,name=?,stock=?,min_stock=?,unit=?,updated_at=? WHERE id=?').run(sku, name, has ? stock : old.stock, min, unit, this.database.now(), id);
            if (has && stock !== old.stock)
                this.db.prepare("INSERT INTO ingredient_movements(ingredient_id,type,quantity,note,user_id,created_at) VALUES(?,'ajuste',?,'Existencia actualizada desde edición de materia prima',?,?)").run(id, stock, u.id, this.database.now());
            return { id };
        } const r = this.db.prepare('INSERT INTO ingredients(sku,name,stock,min_stock,unit,created_at,updated_at) VALUES(?,?,?,?,?,?,?)').run(sku, name, stock, min, unit, this.database.now(), this.database.now()); const newId = Number(r.lastInsertRowid); if (stock > 0)
            this.db.prepare("INSERT INTO ingredient_movements(ingredient_id,type,quantity,note,user_id,created_at) VALUES(?,'entrada',?,'Stock inicial',?,?)").run(newId, stock, u.id, this.database.now()); return { id: newId }; });
    }
    archiveIngredient(d, _u) { const id = this.id(d.id, 'Materia prima'); if (!this.db.prepare('SELECT id FROM ingredients WHERE id=?').get(id))
        throw new common_1.NotFoundException('Materia prima no encontrada.'); if (this.db.prepare('SELECT COUNT(*) c FROM recipe_items WHERE ingredient_id=?').get(id).c)
        throw new common_1.BadRequestException('No se puede dar de baja: quita esta materia prima de las recetas que la usan primero.'); this.db.prepare('UPDATE ingredients SET active=0,updated_at=? WHERE id=?').run(this.database.now(), id); return true; }
    restoreIngredient(d, _u) { const r = this.db.prepare('UPDATE ingredients SET active=1,updated_at=? WHERE id=?').run(this.database.now(), this.id(d.id, 'Materia prima')); if (!r.changes)
        throw new common_1.NotFoundException('Materia prima no encontrada.'); return true; }
    adjustIngredient(d, u) { const id = this.id(d.ingredientId, 'Materia prima'), type = this.text(d.type, 'Tipo', 20), qty = this.num(d.quantity, 'La cantidad'), note = this.text(d.note, 'La nota', 500, true); if (!['entrada', 'salida', 'ajuste'].includes(type))
        throw new common_1.BadRequestException('Tipo de movimiento no válido.'); if (type !== 'ajuste' && qty === 0)
        throw new common_1.BadRequestException('La cantidad debe ser mayor a 0.'); return this.database.transaction(() => { const i = this.db.prepare('SELECT * FROM ingredients WHERE id=?').get(id); if (!i)
        throw new common_1.NotFoundException('Materia prima no encontrada.'); const next = type === 'entrada' ? i.stock + qty : type === 'salida' ? i.stock - qty : qty; if (next < 0)
        throw new common_1.BadRequestException('El stock no puede quedar negativo.'); this.db.prepare('UPDATE ingredients SET stock=?,updated_at=? WHERE id=?').run(next, this.database.now(), id); this.db.prepare('INSERT INTO ingredient_movements(ingredient_id,type,quantity,note,user_id,created_at) VALUES(?,?,?,?,?,?)').run(id, type, qty, note, u.id, this.database.now()); return true; }); }
    recipeGet(d, _u) { const id = this.id(d.productId, 'Plato'), product = this.db.prepare('SELECT id,name,inventory_mode FROM products WHERE id=?').get(id); if (!product)
        throw new common_1.NotFoundException('Plato no encontrado.'); const items = this.db.prepare('SELECT ri.ingredient_id ingredientId,ri.quantity,i.name,i.unit,i.active FROM recipe_items ri JOIN ingredients i ON i.id=ri.ingredient_id WHERE ri.product_id=? ORDER BY i.name').all(id); return { product, items }; }
    saveRecipe(d, _u) { const id = this.id(d.productId, 'Plato'); if (!Array.isArray(d.items) || !d.items.length)
        throw new common_1.BadRequestException('Agrega al menos un ingrediente a la receta.'); if (d.items.length > 100)
        throw new common_1.BadRequestException('La receta supera el límite de ingredientes.'); const items = d.items.map((it) => { if (!it || typeof it !== 'object' || Array.isArray(it))
        throw new common_1.BadRequestException('Cada ingrediente debe tener una cantidad mayor a 0.'); return { id: this.id(it.ingredientId, 'Ingrediente'), qty: this.num(it.quantity, 'La cantidad', Number.MIN_VALUE) }; }); if (new Set(items.map((x) => x.id)).size !== items.length)
        throw new common_1.BadRequestException('No repitas ingredientes en la receta.'); return this.database.transaction(() => { if (!this.db.prepare('SELECT id FROM products WHERE id=?').get(id))
        throw new common_1.NotFoundException('Plato no encontrado.'); for (const i of items)
        if (!this.db.prepare('SELECT id FROM ingredients WHERE id=? AND active=1').get(i.id))
            throw new common_1.BadRequestException('Una materia prima ya no está disponible.'); this.db.prepare('DELETE FROM recipe_items WHERE product_id=?').run(id); const ins = this.db.prepare('INSERT INTO recipe_items(product_id,ingredient_id,quantity) VALUES(?,?,?)'); for (const i of items)
        ins.run(id, i.id, i.qty); this.db.prepare("UPDATE products SET inventory_mode='recipe',updated_at=? WHERE id=?").run(this.database.now(), id); return true; }); }
    removeRecipe(d, _u) { const id = this.id(d.productId, 'Plato'); return this.database.transaction(() => { if (!this.db.prepare('SELECT id FROM products WHERE id=?').get(id))
        throw new common_1.NotFoundException('Plato no encontrado.'); this.db.prepare('DELETE FROM recipe_items WHERE product_id=?').run(id); this.db.prepare("UPDATE products SET inventory_mode='product',updated_at=? WHERE id=?").run(this.database.now(), id); return true; }); }
    saleProducts(d, _u) {
        const w = ['p.active=1'], a = [];
        if (d.search) {
            const q = `%${this.text(d.search, 'Búsqueda', 200)}%`;
            w.push("(p.name LIKE ? OR IFNULL(p.sku,'') LIKE ?)");
            a.push(q, q);
        }
        if (d.categoryId) {
            w.push('p.category_id=?');
            a.push(this.id(d.categoryId, 'Categoría'));
        }
        const products = this.db.prepare(`SELECT p.id,p.name,p.price,p.stock,p.unit,p.track_stock,p.inventory_mode,p.category_id,c.name category_name FROM products p LEFT JOIN categories c ON c.id=p.category_id WHERE ${w.join(' AND ')} ORDER BY p.name`).all(...a);
        const recipes = this.db.prepare('SELECT ri.product_id,ri.quantity,i.stock,i.active FROM recipe_items ri JOIN ingredients i ON i.id=ri.ingredient_id').all(), by = new Map();
        for (const i of recipes) {
            const list = by.get(i.product_id) || [];
            list.push(i);
            by.set(i.product_id, list);
        }
        return products.map((p) => { if (p.inventory_mode !== 'recipe')
            return p; const items = by.get(p.id) || []; const stock = items.length && items.every(i => i.active) ? Math.min(...items.map(i => Math.floor(i.stock / i.quantity))) : 0; return { ...p, stock, track_stock: 1, uses_recipe: true }; });
    }
    createSale(d, u) {
        if (!Array.isArray(d.items) || !d.items.length)
            throw new common_1.BadRequestException('Agrega al menos un producto.');
        if (d.items.length > 100)
            throw new common_1.BadRequestException('La venta supera el límite de productos.');
        const method = this.text(d.paymentMethod, 'Método de pago', 20);
        if (!['efectivo', 'tarjeta', 'transferencia', 'mixto'].includes(method))
            throw new common_1.BadRequestException('Método de pago no válido.');
        const discount = this.money(d.discount ?? 0, 'El descuento'), cash = d.cashReceived == null || d.cashReceived === '' ? null : this.money(d.cashReceived, 'El valor recibido');
        const customer = d.customer && typeof d.customer === 'object' && !Array.isArray(d.customer) ? d.customer : {};
        const customerId = d.customerId ? this.id(d.customerId, 'Cliente') : 0;
        const legacyName = this.text(customer.name, 'Nombre de cliente', 200), legacyDoc = this.text(customer.document, 'Documento', 100) || null, legacyPhone = this.text(customer.phone, 'Teléfono', 50) || null, note = this.text(d.note, 'Nota', 1000) || null;
        return this.database.transaction(() => {
            let subtotal = 0;
            const lines = [], products = new Map(), ingredients = new Map();
            for (const item of d.items) {
                if (!item || typeof item !== 'object' || Array.isArray(item))
                    throw new common_1.BadRequestException('Hay un producto o una cantidad no válida.');
                const pid = this.id(item.productId, 'Producto'), qty = this.num(item.quantity, 'Cantidad', Number.MIN_VALUE, 9999);
                const p = this.db.prepare('SELECT * FROM products WHERE id=? AND active=1').get(pid);
                if (!p)
                    throw new common_1.BadRequestException('Un producto del carrito ya no está disponible.');
                if (p.inventory_mode === 'recipe') {
                    const recipe = this.db.prepare('SELECT ri.ingredient_id,ri.quantity,i.name,i.stock,i.active FROM recipe_items ri JOIN ingredients i ON i.id=ri.ingredient_id WHERE ri.product_id=?').all(pid);
                    if (!recipe.length)
                        throw new common_1.BadRequestException(`"${p.name}" no tiene una receta disponible.`);
                    const inactive = recipe.find((x) => !x.active);
                    if (inactive)
                        throw new common_1.BadRequestException(`La receta de "${p.name}" contiene "${inactive.name}", una materia prima dada de baja. Actualiza la receta antes de vender.`);
                    for (const ing of recipe)
                        ingredients.set(ing.ingredient_id, (ingredients.get(ing.ingredient_id) || 0) + ing.quantity * qty);
                }
                else if (p.track_stock)
                    products.set(pid, (products.get(pid) || 0) + qty);
                const lineTotal = Math.round(p.price * qty);
                subtotal += lineTotal;
                if (!Number.isSafeInteger(subtotal))
                    throw new common_1.BadRequestException('El total supera el límite permitido.');
                lines.push({ product: p, quantity: qty, lineTotal });
            }
            for (const [pid, qty] of products) {
                const p = this.db.prepare('SELECT name,stock FROM products WHERE id=?').get(pid);
                if (p.stock < qty)
                    throw new common_1.BadRequestException(`Stock insuficiente de "${p.name}". Disponible: ${p.stock}.`);
            }
            for (const [iid, qty] of ingredients) {
                const i = this.db.prepare('SELECT name,stock FROM ingredients WHERE id=? AND active=1').get(iid);
                if (!i || i.stock < qty)
                    throw new common_1.BadRequestException(`Materia prima insuficiente: "${i?.name || 'ingrediente'}". Disponible: ${i?.stock ?? 0}.`);
            }
            if (discount > subtotal)
                throw new common_1.BadRequestException('El descuento no puede superar el subtotal.');
            const taxPercent = Number(this.setting('tax_percent', '0'));
            if (!Number.isFinite(taxPercent) || taxPercent < 0 || taxPercent > 100)
                throw new common_1.BadRequestException('El porcentaje de impuesto configurado no es válido.');
            const tax = Math.round((subtotal - discount) * taxPercent / 100), total = subtotal - discount + tax;
            let change = null;
            if (method === 'efectivo' || method === 'mixto') {
                if (cash === null)
                    throw new common_1.BadRequestException('Indica el valor recibido.');
                if (cash < total)
                    throw new common_1.BadRequestException('El valor recibido es menor que el total.');
                change = cash - total;
            }
            let customerRow = null;
            if (customerId) {
                customerRow = this.db.prepare('SELECT id,name,document FROM customers WHERE id=? AND active=1').get(customerId);
                if (!customerRow)
                    throw new common_1.BadRequestException('El cliente seleccionado ya no está disponible.');
            }
            else if (legacyName || legacyDoc || legacyPhone) {
                if (legacyDoc)
                    customerRow = this.db.prepare('SELECT id,name,document FROM customers WHERE document=? AND active=1').get(legacyDoc);
                if (!customerRow && legacyName) {
                    const row = this.db.prepare('INSERT INTO customers(name,document,phone) VALUES(?,?,?)').run(legacyName, legacyDoc, legacyPhone);
                    customerRow = { id: Number(row.lastInsertRowid), name: legacyName, document: legacyDoc };
                }
            }
            const number = Number(this.setting('invoice_next', '1'));
            if (!Number.isSafeInteger(number) || number < 1)
                throw new common_1.BadRequestException('El consecutivo de facturación configurado no es válido.');
            const sale = this.db.prepare(`INSERT INTO sales(number,customer_id,customer_name,customer_document,user_id,subtotal,discount,tax,total,payment_method,cash_received,change_given,status,note,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,'pagada',?,?)`).run(number, customerRow?.id ?? null, customerRow?.name || 'Consumidor final', customerRow?.document || null, u.id, subtotal, discount, tax, total, method, cash, change, note, this.database.now());
            const saleId = Number(sale.lastInsertRowid), insertItem = this.db.prepare('INSERT INTO sale_items(sale_id,product_id,name,unit_price,quantity,line_total) VALUES(?,?,?,?,?,?)');
            for (const line of lines)
                insertItem.run(saleId, line.product.id, line.product.name, line.product.price, line.quantity, line.lineTotal);
            for (const [pid, qty] of products) {
                this.db.prepare('UPDATE products SET stock=stock-?,updated_at=? WHERE id=?').run(qty, this.database.now(), pid);
                this.db.prepare("INSERT INTO stock_movements(product_id,type,quantity,note,user_id,ref_sale_id,created_at) VALUES(?,'venta',?,?,?,?,?)").run(pid, qty, `Factura ${number}`, u.id, saleId, this.database.now());
            }
            for (const [iid, qty] of ingredients) {
                this.db.prepare('UPDATE ingredients SET stock=stock-?,updated_at=? WHERE id=?').run(qty, this.database.now(), iid);
                this.db.prepare("INSERT INTO ingredient_movements(ingredient_id,type,quantity,note,user_id,ref_sale_id,created_at) VALUES(?,'venta',?,?,?,?,?)").run(iid, qty, `Factura ${number}`, u.id, saleId, this.database.now());
            }
            this.db.prepare('UPDATE settings SET value=? WHERE key=?').run(String(number + 1), 'invoice_next');
            return { saleId, number: `${this.setting('invoice_prefix', 'TE')}${number}`, numberRaw: number, total, change: change ?? 0 };
        });
    }
    dateString(value, label) { if (value === undefined || value === null || value === '')
        return null; const s = this.text(value, label, 30); if (!/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(s) || Number.isNaN(Date.parse(s)))
        throw new common_1.BadRequestException(`La fecha ${label} no es válida.`); return s; }
    saleList(d, _u) {
        const w = [], a = [];
        const from = this.dateString(d.from, 'inicial'), to = this.dateString(d.to, 'final');
        if (from) {
            w.push('s.created_at>=?');
            a.push(from);
        }
        if (to) {
            w.push('s.created_at<=?');
            a.push(to);
        }
        if (d.status) {
            const s = this.text(d.status, 'Estado', 20);
            if (!['pagada', 'anulada'].includes(s))
                throw new common_1.BadRequestException('Estado de venta no válido.');
            w.push('s.status=?');
            a.push(s);
        }
        if (d.search) {
            const q = `%${this.text(d.search, 'Búsqueda', 200)}%`;
            w.push('(CAST(s.number AS TEXT) LIKE ? OR s.customer_name LIKE ?)');
            a.push(q, q);
        }
        a.push(this.limit(d.limit, 200, 1000));
        const prefix = this.setting('invoice_prefix', 'TE');
        return this.db.prepare(`SELECT s.*,u.username seller_username,u.full_name seller_name FROM sales s LEFT JOIN users u ON u.id=s.user_id ${w.length ? `WHERE ${w.join(' AND ')}` : ''} ORDER BY s.id DESC LIMIT ?`).all(...a).map((r) => ({ ...r, invoice_number: `${prefix}${r.number}` }));
    }
    getSale(d, _u) { const id = this.id(d.id, 'Venta'), s = this.db.prepare('SELECT s.*,u.username seller_username,u.full_name seller_name FROM sales s LEFT JOIN users u ON u.id=s.user_id WHERE s.id=?').get(id); if (!s)
        throw new common_1.NotFoundException('Venta no encontrada.'); return { ...s, invoice_number: `${this.setting('invoice_prefix', 'TE')}${s.number}`, items: this.db.prepare('SELECT * FROM sale_items WHERE sale_id=?').all(id) }; }
    voidSale(d, u) {
        const id = this.id(d.id, 'Venta'), reason = this.text(d.reason, 'El motivo de la anulación', 500, true);
        return this.database.transaction(() => {
            const sale = this.db.prepare('SELECT * FROM sales WHERE id=?').get(id);
            if (!sale)
                throw new common_1.NotFoundException('Venta no encontrada.');
            if (sale.status === 'anulada')
                throw new common_1.BadRequestException('La venta ya está anulada.');
            for (const m of this.db.prepare("SELECT * FROM stock_movements WHERE ref_sale_id=? AND type='venta'").all(id)) {
                this.db.prepare('UPDATE products SET stock=stock+?,updated_at=? WHERE id=?').run(m.quantity, this.database.now(), m.product_id);
                this.db.prepare("INSERT INTO stock_movements(product_id,type,quantity,note,user_id,ref_sale_id,created_at) VALUES(?,'anulacion',?,?,?,?,?)").run(m.product_id, m.quantity, reason, u.id, id, this.database.now());
            }
            for (const m of this.db.prepare("SELECT * FROM ingredient_movements WHERE ref_sale_id=? AND type='venta'").all(id)) {
                this.db.prepare('UPDATE ingredients SET stock=stock+?,updated_at=? WHERE id=?').run(m.quantity, this.database.now(), m.ingredient_id);
                this.db.prepare("INSERT INTO ingredient_movements(ingredient_id,type,quantity,note,user_id,ref_sale_id,created_at) VALUES(?,'anulacion',?,?,?,?,?)").run(m.ingredient_id, m.quantity, reason, u.id, id, this.database.now());
            }
            const note = sale.note ? `${sale.note} | Anulada: ${reason}` : `Anulada: ${reason}`;
            this.db.prepare("UPDATE sales SET status='anulada',note=? WHERE id=?").run(note, id);
            return true;
        });
    }
    saleSummary(d, _u) {
        const w = ["s.status='pagada'"], a = [];
        const from = this.dateString(d.from, 'inicial');
        if (from) {
            w.push('s.created_at>=?');
            a.push(from);
        }
        const to = this.dateString(d.toExclusive ?? d.to, 'final');
        if (to) {
            w.push(d.toExclusive ? 's.created_at<?' : 's.created_at<=?');
            a.push(to);
        }
        const clause = w.join(' AND ');
        const totals = this.db.prepare(`SELECT IFNULL(SUM(s.total),0) total,COUNT(*) count FROM sales s WHERE ${clause}`).get(...a);
        const byPayment = this.db.prepare(`SELECT s.payment_method method,IFNULL(SUM(s.total),0) total,COUNT(*) count FROM sales s WHERE ${clause} GROUP BY s.payment_method`).all(...a);
        const topProducts = this.db.prepare(`SELECT si.product_id productId,si.name,SUM(si.quantity) quantity,SUM(si.line_total) total FROM sale_items si JOIN sales s ON s.id=si.sale_id WHERE ${clause} GROUP BY si.product_id,si.name ORDER BY quantity DESC,total DESC LIMIT 8`).all(...a);
        const leastProducts = this.db.prepare(`SELECT si.product_id productId,si.name,SUM(si.quantity) quantity,SUM(si.line_total) total FROM sale_items si JOIN sales s ON s.id=si.sale_id WHERE ${clause} GROUP BY si.product_id,si.name ORDER BY quantity ASC,total ASC LIMIT 8`).all(...a);
        const byDay = this.db.prepare(`SELECT substr(s.created_at,1,10) date,IFNULL(SUM(s.total),0) total,COUNT(*) count FROM sales s WHERE ${clause} GROUP BY substr(s.created_at,1,10) ORDER BY date`).all(...a);
        return { total: totals.total, count: totals.count, byPayment, topProducts, leastProducts, byDay };
    }
    orderList(d, _u) {
        const w = [], a = [];
        if (d.status) {
            const status = this.text(d.status, 'Estado', 30);
            if (!STATUSES.includes(status))
                throw new common_1.BadRequestException('Estado de pedido no válido.');
            w.push('o.status=?');
            a.push(status);
        }
        if (d.search) {
            const q = `%${this.text(d.search, 'Búsqueda', 200)}%`;
            w.push("(CAST(o.number AS TEXT) LIKE ? OR o.customer_name LIKE ? OR o.customer_phone LIKE ?)");
            a.push(q, q, q);
        }
        a.push(this.limit(d.limit, 300, 500));
        return this.db.prepare(`SELECT o.*,(SELECT COUNT(*) FROM order_items oi WHERE oi.order_id=o.id) item_count,u.full_name seller_name FROM orders o LEFT JOIN users u ON u.id=o.user_id ${w.length ? `WHERE ${w.join(' AND ')}` : ''} ORDER BY o.id DESC LIMIT ?`).all(...a);
    }
    getOrder(d, _u) { const id = this.id(d.id, 'Pedido'), o = this.db.prepare('SELECT o.*,u.full_name seller_name FROM orders o LEFT JOIN users u ON u.id=o.user_id WHERE o.id=?').get(id); if (!o)
        throw new common_1.NotFoundException('Pedido no encontrado.'); return { ...o, items: this.db.prepare('SELECT * FROM order_items WHERE order_id=? ORDER BY id').all(id) }; }
    createOrder(d, u) {
        if (!Array.isArray(d.items) || !d.items.length)
            throw new common_1.BadRequestException('Agrega al menos un producto al pedido.');
        if (d.items.length > 100)
            throw new common_1.BadRequestException('El pedido supera el límite de productos.');
        const type = this.text(d.orderType, 'Tipo de pedido', 20);
        if (!['domicilio', 'recoger'].includes(type))
            throw new common_1.BadRequestException('Selecciona domicilio o recoger en el local.');
        const address = this.text(d.address, 'Dirección', 500) || null;
        if (type === 'domicilio' && !address)
            throw new common_1.BadRequestException('La dirección es obligatoria para pedidos a domicilio.');
        const customerId = d.customerId ? this.id(d.customerId, 'Cliente') : 0;
        let customerName = this.text(d.customerName, 'Nombre de cliente', 200), phone = this.text(d.customerPhone, 'Teléfono', 50);
        if (customerId) {
            const c = this.db.prepare('SELECT id,name,phone FROM customers WHERE id=? AND active=1').get(customerId);
            if (!c)
                throw new common_1.BadRequestException('El cliente seleccionado ya no está disponible.');
            customerName = c.name;
            phone = phone || c.phone || '';
        }
        if (!customerName)
            throw new common_1.BadRequestException('El nombre del cliente es obligatorio.');
        if (!phone)
            throw new common_1.BadRequestException('El teléfono del cliente es obligatorio para WhatsApp.');
        const note = this.text(d.note, 'Nota', 1000) || null;
        return this.database.transaction(() => {
            let subtotal = 0;
            const lines = [];
            for (const it of d.items) {
                if (!it || typeof it !== 'object' || Array.isArray(it))
                    throw new common_1.BadRequestException('Hay un producto o una cantidad no válida.');
                const productId = this.id(it.productId, 'Producto'), quantity = this.num(it.quantity, 'Cantidad', Number.MIN_VALUE, 9999);
                const p = this.db.prepare('SELECT id,name,price FROM products WHERE id=? AND active=1').get(productId);
                if (!p)
                    throw new common_1.BadRequestException('Uno de los productos ya no está disponible.');
                const lineTotal = Math.round(p.price * quantity);
                subtotal += lineTotal;
                if (!Number.isSafeInteger(subtotal))
                    throw new common_1.BadRequestException('El total del pedido supera el límite permitido.');
                lines.push({ p, quantity, lineTotal });
            }
            const number = Number(this.setting('order_next', '1'));
            if (!Number.isSafeInteger(number) || number < 1)
                throw new common_1.BadRequestException('El consecutivo de pedidos configurado no es válido.');
            const now = this.database.now(), r = this.db.prepare("INSERT INTO orders(number,customer_id,customer_name,customer_phone,order_type,address,status,subtotal,total,note,user_id,created_at,updated_at) VALUES(?,?,?,?,?,?,'pendiente',?,?,?,?,?,?)").run(number, customerId || null, customerName, phone, type, address, subtotal, subtotal, note, u.id, now, now);
            const orderId = Number(r.lastInsertRowid), ins = this.db.prepare('INSERT INTO order_items(order_id,product_id,name,unit_price,quantity,line_total) VALUES(?,?,?,?,?,?)');
            for (const line of lines)
                ins.run(orderId, line.p.id, line.p.name, line.p.price, line.quantity, line.lineTotal);
            this.db.prepare("INSERT INTO settings(key,value) VALUES('order_next',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(String(number + 1));
            return { id: orderId, number, total: subtotal };
        });
    }
    setOrderStatus(d, _u) { const id = this.id(d.id, 'Pedido'), status = this.text(d.status, 'Estado', 30); if (!STATUSES.includes(status))
        throw new common_1.BadRequestException('Pedido o estado no válido.'); const o = this.db.prepare('SELECT status FROM orders WHERE id=?').get(id); if (!o)
        throw new common_1.NotFoundException('Pedido no encontrado.'); if (!NEXT_STATUS[o.status]?.includes(status))
        throw new common_1.BadRequestException(`No se puede cambiar el pedido de "${o.status}" a "${status}".`); this.db.prepare('UPDATE orders SET status=?,updated_at=? WHERE id=?').run(status, this.database.now(), id); return { status }; }
    whatsAppUrl(d, _u) { const digits = this.text(d.phone, 'Teléfono', 50).replace(/\D/g, ''); const phone = /^3\d{9}$/.test(digits) ? `57${digits}` : digits; if (phone.length < 8 || phone.length > 15)
        throw new common_1.BadRequestException('El teléfono debe incluir el indicativo internacional (por ejemplo, +57).'); const message = this.text(d.message, 'Mensaje', 4000, true); return { url: `https://wa.me/${phone}?text=${encodeURIComponent(message)}` }; }
    userList(_u) {
        return this.db.prepare(`
      SELECT id,username,full_name,email,role,active,created_at,
        CASE WHEN firebase_uid IS NULL OR firebase_uid='' THEN 0 ELSE 1 END AS firebase_linked
      FROM users ORDER BY username
    `).all();
    }
    async createUser(d, _u) {
        const username = this.text(d.username, 'El usuario', 120, true);
        const name = this.text(d.full_name, 'El nombre completo', 200, true);
        const email = this.email(d.email);
        const password = this.secret(d.password, 'La contraseña');
        if (password.length < 6)
            throw new common_1.BadRequestException('La contraseña debe tener al menos 6 caracteres.');
        const role = d.role ?? 'cajero';
        if (!['admin', 'cajero'].includes(role))
            throw new common_1.BadRequestException('El perfil de usuario no es válido.');
        if (this.db.prepare('SELECT id FROM users WHERE username=? COLLATE NOCASE').get(username))
            throw new common_1.BadRequestException('Ese nombre de usuario ya existe.');
        if (this.db.prepare('SELECT id FROM users WHERE email=? COLLATE NOCASE').get(email))
            throw new common_1.BadRequestException('Ese correo ya está vinculado a un usuario.');
        const identity = await this.firebaseAuth.createAccount(email, password, name);
        try {
            const id = Number(this.database.transaction(() => this.db.prepare("INSERT INTO users(username,full_name,password_hash,role,active,created_at,email,firebase_uid) VALUES(?,?,'',?,1,?,?,?)").run(username, name, role, this.database.now(), email, identity.localId).lastInsertRowid));
            return { id };
        }
        catch (error) {
            try {
                await this.firebaseAuth.deleteAccount(identity.idToken);
            }
            catch (cleanupError) {
                console.error(`No se pudo revertir la cuenta Firebase creada: ${cleanupError.message}`);
            }
            throw error;
        }
    }
    updateUser(d, u) {
        const id = this.id(d.id, 'Usuario'), row = this.db.prepare('SELECT * FROM users WHERE id=?').get(id);
        if (!row)
            throw new common_1.NotFoundException('Usuario no encontrado.');
        const name = this.text(d.full_name ?? row.full_name, 'El nombre completo', 200, true), role = d.role ?? row.role;
        if (!['admin', 'cajero'].includes(role))
            throw new common_1.BadRequestException('El perfil de usuario no es válido.');
        const active = d.active === 0 || d.active === false ? 0 : 1;
        if (u.id === id && !active)
            throw new common_1.BadRequestException('No puedes desactivar tu propio usuario.');
        const email = d.email === undefined ? row.email : (this.text(d.email, 'Correo', 254) || null);
        if (email) {
            const normalizedEmail = this.email(email);
            if (row.firebase_uid && normalizedEmail !== String(row.email || '').toLowerCase()) {
                throw new common_1.BadRequestException('Para cambiar el correo, actualízalo primero en Firebase y vuelve a iniciar sesión.');
            }
            if (this.db.prepare('SELECT id FROM users WHERE email=? COLLATE NOCASE AND id!=?').get(normalizedEmail, id)) {
                throw new common_1.BadRequestException('Ese correo ya está vinculado a otro usuario.');
            }
            this.db.prepare('UPDATE users SET full_name=?,email=?,role=?,active=? WHERE id=?').run(name, normalizedEmail, role, active, id);
        }
        else {
            if (row.firebase_uid)
                throw new common_1.BadRequestException('No puedes quitar el correo de una cuenta vinculada a Firebase.');
            this.db.prepare('UPDATE users SET full_name=?,email=NULL,role=?,active=? WHERE id=?').run(name, role, active, id);
        }
        return true;
    }
    async resetPassword(d, _u) {
        const id = this.id(d.id, 'Usuario'), row = this.db.prepare('SELECT email FROM users WHERE id=?').get(id);
        if (!row)
            throw new common_1.NotFoundException('Usuario no encontrado.');
        if (!row.email)
            throw new common_1.BadRequestException('Este usuario todavía no tiene un correo vinculado.');
        await this.firebaseAuth.sendPasswordReset(this.email(row.email));
        return true;
    }
    settings() { const out = {}; for (const row of this.db.prepare('SELECT key,value FROM settings').all())
        out[row.key] = row.value; return out; }
    saveSettings(d, _u) {
        const upsert = this.db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value');
        return this.database.transaction(() => { for (const key of SETTINGS) {
            if (!Object.prototype.hasOwnProperty.call(d, key))
                continue;
            let value = d[key];
            if (typeof value === 'object' && value !== null)
                throw new common_1.BadRequestException(`Valor inválido para ${key}.`);
            if (key === 'invoice_next' || key === 'tax_percent') {
                const n = Number(value);
                if (!Number.isFinite(n) || n < 0 || !Number.isSafeInteger(key === 'invoice_next' ? n : Math.round(n * 100)))
                    throw new common_1.BadRequestException(`Valor inválido para ${key}.`);
                if (key === 'invoice_next' && !Number.isInteger(n))
                    throw new common_1.BadRequestException('El consecutivo debe ser un entero.');
                if (key === 'tax_percent' && n > 100)
                    throw new common_1.BadRequestException('El porcentaje de impuesto debe estar entre 0 y 100.');
                value = String(key === 'invoice_next' ? n : n);
            }
            if (key === 'invoice_format' && value !== 'carta' && value !== 'ticket')
                throw new common_1.BadRequestException('Formato de factura inválido.');
            if (String(value ?? '').length > 2000)
                throw new common_1.BadRequestException(`Valor demasiado largo para ${key}.`);
            upsert.run(key, String(value ?? ''));
        } return this.settings(); });
    }
    backupName(value) { const name = this.text(value, 'Respaldo', 200, true); if (name !== path.basename(name) || !/^titos-[a-z0-9-]+\.db$/i.test(name))
        throw new common_1.BadRequestException('Identificador de respaldo no válido.'); return name; }
    chooseDataDir(d, _u) {
        if (!d || typeof d.path !== 'string' || Object.keys(d).some((key) => key !== 'path')) {
            throw new common_1.BadRequestException('Envía únicamente { "path": "ruta absoluta local" }.');
        }
        const rawPath = d.path.trim();
        if (!rawPath || rawPath.length > 2000 || !path.isAbsolute(rawPath)) {
            throw new common_1.BadRequestException('La carpeta debe ser una ruta absoluta local.');
        }
        if (process.platform === 'win32' && (/^(?:\\\\|\/\/)/.test(rawPath) || /^\\\\[?.]\\/.test(rawPath))) {
            throw new common_1.BadRequestException('No se permiten rutas UNC, unidades de red ni rutas de dispositivo.');
        }
        const root = path.resolve(rawPath);
        if (root === path.parse(root).root)
            throw new common_1.BadRequestException('No se puede usar la raíz de una unidad como carpeta de datos.');
        const oldDirectory = this.database.directory;
        const oldConfig = this.readConfig();
        this.createBackup('pre-move');
        let switched = false;
        try {
            const selected = this.database.switchDirectory(root);
            switched = selected !== oldDirectory;
            const configFile = path.join(selected, 'config.json');
            if (!fs.existsSync(configFile) && Object.keys(oldConfig).length)
                this.writeConfig(oldConfig);
            this.writeConfig({ dataDir: selected });
            if (!process.env.IMPER_DATA_DIR)
                this.database.persistSelectedDirectory(selected);
            return { path: selected };
        }
        catch (error) {
            if (switched) {
                try {
                    this.database.switchDirectory(oldDirectory);
                }
                catch { }
            }
            throw new Error(`No se pudo cambiar la carpeta de datos: ${error.message}`);
        }
    }
    createBackup(label = 'manual') {
        const dir = path.join(this.database.directory, 'respaldos');
        fs.mkdirSync(dir, { recursive: true });
        if (!['manual', 'auto', 'pre-restore', 'pre-move'].includes(label))
            throw new common_1.BadRequestException('Tipo de respaldo no válido.');
        const stamp = new Date().toISOString().replace(/[:.]/g, '-'), nonce = crypto.randomBytes(3).toString('hex'), name = `titos-${label}-${stamp}-${nonce}.db`, target = path.join(dir, name);
        this.db.pragma('wal_checkpoint(TRUNCATE)');
        fs.copyFileSync(path.join(this.database.directory, 'titos.db'), target);
        this.pruneBackups(15);
        return { file: name, name, downloadUrl: `/api/backups/${encodeURIComponent(name)}/download` };
    }
    backupList() {
        const dir = path.join(this.database.directory, 'respaldos');
        if (!fs.existsSync(dir))
            return [];
        return fs.readdirSync(dir).filter((f) => /^titos-[a-z0-9-]+\.db$/i.test(f)).map((name) => { const stat = fs.statSync(path.join(dir, name)); return { file: name, name, size: stat.size, mtime: stat.mtime.toISOString(), downloadUrl: `/api/backups/${encodeURIComponent(name)}/download` }; }).sort((a, b) => b.mtime.localeCompare(a.mtime));
    }
    pruneBackups(keep) { const rows = this.backupList(); for (const row of rows.slice(keep)) {
        try {
            fs.unlinkSync(path.join(this.database.directory, 'respaldos', row.name));
        }
        catch { }
    } }
    restoreBackup(d) {
        const name = this.backupName(d.backupId ?? d.file), source = path.join(this.database.directory, 'respaldos', name);
        if (!fs.existsSync(source) || !fs.statSync(source).isFile())
            throw new common_1.NotFoundException('Archivo de respaldo no encontrado.');
        const Database = require('better-sqlite3');
        let candidate;
        try {
            candidate = new Database(source, { readonly: true, fileMustExist: true });
            const check = candidate.pragma('quick_check', { simple: true });
            if (check !== 'ok')
                throw new Error('La comprobación de integridad no pasó.');
            const tables = candidate.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name);
            if (!tables.includes('users') || !tables.includes('products') || !tables.includes('settings'))
                throw new Error('El archivo no contiene una base de datos compatible.');
        }
        catch (e) {
            try {
                candidate?.close();
            }
            catch { }
            throw new common_1.BadRequestException(`El respaldo no es válido: ${e.message}`);
        }
        finally {
            try {
                candidate?.close();
            }
            catch { }
        }
        const previous = this.createBackup('pre-restore');
        const target = path.join(this.database.directory, 'titos.db');
        const prior = path.join(this.database.directory, `titos-restore-prior-${crypto.randomBytes(8).toString('hex')}.db`);
        const staging = path.join(this.database.directory, `titos-restore-stage-${crypto.randomBytes(8).toString('hex')}.db`);
        let closed = false, movedPrior = false, installedNew = false;
        try {
            this.db.pragma('wal_checkpoint(TRUNCATE)');
            fs.copyFileSync(source, staging);
            this.db.close();
            closed = true;
            fs.renameSync(target, prior);
            movedPrior = true;
            for (const ext of ['-wal', '-shm']) {
                const f = target + ext;
                if (fs.existsSync(f))
                    fs.unlinkSync(f);
            }
            fs.renameSync(staging, target);
            installedNew = true;
            this.database.reopen();
            closed = false;
            fs.unlinkSync(prior);
            return true;
        }
        catch (e) {
            if (installedNew)
                try {
                    if (this.database.handle.open)
                        this.database.handle.close();
                }
                catch { }
            if (installedNew)
                try {
                    if (fs.existsSync(target))
                        fs.unlinkSync(target);
                }
                catch { }
            if (movedPrior)
                try {
                    if (fs.existsSync(prior))
                        fs.renameSync(prior, target);
                }
                catch { }
            try {
                if (fs.existsSync(staging))
                    fs.unlinkSync(staging);
            }
            catch { }
            if (closed || installedNew)
                try {
                    for (const ext of ['-wal', '-shm']) {
                        const f = target + ext;
                        if (fs.existsSync(f))
                            fs.unlinkSync(f);
                    }
                    this.database.reopen();
                }
                catch { }
            throw new Error(`No se pudo restaurar el respaldo${previous?.name ? ` (${previous.name} conserva los datos previos)` : ''}: ${e.message}`);
        }
    }
    async exportMovements(d) {
        const { clause, args } = this.movementFilters(d);
        const cte = `WITH movements AS (
      SELECT m.id,m.ingredient_id item_id,'ingredient' inventory_type,i.name item_name,i.sku,i.unit,i.stock current_stock,i.min_stock,i.active,m.type,m.quantity,m.note,m.ref_sale_id,m.created_at,m.user_id FROM ingredient_movements m JOIN ingredients i ON i.id=m.ingredient_id
      UNION ALL SELECT m.id,m.product_id,'product',p.name,p.sku,p.unit,p.stock,p.min_stock,p.active,m.type,m.quantity,m.note,m.ref_sale_id,m.created_at,m.user_id FROM stock_movements m JOIN products p ON p.id=m.product_id
    )`;
        const movements = this.db.prepare(`${cte} SELECT m.*,u.username,u.full_name user_name,s.number sale_number FROM movements m LEFT JOIN users u ON u.id=m.user_id LEFT JOIN sales s ON s.id=m.ref_sale_id ${clause} ORDER BY m.created_at DESC,m.id DESC`).all(...args);
        const summary = this.db.prepare(`${cte} SELECT m.item_id,m.inventory_type,m.item_name,m.sku,m.unit,MAX(m.current_stock) current_stock,SUM(CASE WHEN m.type IN('entrada','anulacion') THEN m.quantity ELSE 0 END) entries,SUM(CASE WHEN m.type IN('salida','venta') THEN m.quantity ELSE 0 END) exits,SUM(CASE WHEN m.type='ajuste' THEN 1 ELSE 0 END) adjustments,SUM(CASE WHEN m.type='ajuste' THEN m.quantity ELSE 0 END) adjusted_to FROM movements m ${clause} GROUP BY m.inventory_type,m.item_id ORDER BY m.item_name`).all(...args);
        const stocks = this.db.prepare(`SELECT 'Ingrediente' inventory_type,sku,name,stock,min_stock,unit,active FROM ingredients UNION ALL SELECT 'Producto',sku,name,stock,min_stock,unit,active FROM products ORDER BY name`).all();
        const labels = { entrada: 'Entrada', salida: 'Salida', ajuste: 'Ajuste', venta: 'Consumo por venta', anulacion: 'Reintegro por anulación' };
        const sheet1 = [['ID', 'Fecha y hora', 'Producto / ingrediente', 'Código', 'Tipo', 'Cantidad', 'Unidad', 'Factura', 'Detalle', 'Usuario'], ...movements.map((r) => [r.id, r.created_at, `${r.inventory_type === 'ingredient' ? 'Ingrediente' : 'Producto'} · ${r.item_name}`, r.sku || '', labels[r.type] || r.type, Number(r.quantity), r.unit, r.sale_number == null ? '' : `Factura ${r.sale_number}`, r.note || '', r.user_name || r.username || ''])];
        const sheet2 = [['Producto / ingrediente', 'Código', 'Entradas y reintegros', 'Salidas y ventas', 'Ajustes (conteo)', 'Cantidad fijada en ajustes', 'Existencia actual', 'Unidad'], ...summary.map((r) => [`${r.inventory_type === 'ingredient' ? 'Ingrediente' : 'Producto'} · ${r.item_name}`, r.sku || '', Number(r.entries), Number(r.exits), Number(r.adjustments), Number(r.adjusted_to), Number(r.current_stock), r.unit])];
        const sheet3 = [['Tipo', 'Código', 'Producto / ingrediente', 'Existencia', 'Existencia mínima', 'Unidad', 'Estado'], ...stocks.map((r) => [r.inventory_type, r.sku || '', r.name, Number(r.stock), Number(r.min_stock), r.unit, r.active ? 'Activo' : 'Inactivo'])];
        const buffer = this.xlsxBuffer([['Movimientos', sheet1], ['Resumen', sheet2], ['Existencias', sheet3]]);
        return { filename: `inventario-${new Date().toISOString().slice(0, 10)}.xlsx`, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', contentBase64: Buffer.from(buffer).toString('base64'), count: movements.length };
    }
    xlsxBuffer(sheets) {
        const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
        const col = (n) => { let out = ''; for (n++; n > 0; n = Math.floor((n - 1) / 26))
            out = String.fromCharCode(65 + (n - 1) % 26) + out; return out; };
        const files = [];
        files.push(['[Content_Types].xml', Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`, 'utf8')]);
        files.push(['_rels/.rels', Buffer.from('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>', 'utf8')]);
        files.push(['xl/workbook.xml', Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map(([name], i) => `<sheet name="${esc(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`, 'utf8')]);
        files.push(['xl/_rels/workbook.xml.rels', Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`, 'utf8')]);
        sheets.forEach(([, rows], idx) => { const xmlRows = rows.map((row, ri) => `<row r="${ri + 1}">${row.map((v, ci) => { const ref = `${col(ci)}${ri + 1}`; return typeof v === 'number' && Number.isFinite(v) ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`; }).join('')}</row>`).join(''); files.push([`xl/worksheets/sheet${idx + 1}.xml`, Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${xmlRows}</sheetData></worksheet>`, 'utf8')]); });
        const crc32 = (data) => { let crc = 0xffffffff; for (const byte of data) {
            crc ^= byte;
            for (let i = 0; i < 8; i++)
                crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
        } return (crc ^ 0xffffffff) >>> 0; };
        const locals = [], central = [];
        let offset = 0;
        for (const [name, data] of files) {
            const filename = Buffer.from(name, 'utf8'), compressed = zlib.deflateRawSync(data), crc = crc32(data);
            const local = Buffer.alloc(30);
            local.writeUInt32LE(0x04034b50, 0);
            local.writeUInt16LE(20, 4);
            local.writeUInt16LE(0, 6);
            local.writeUInt16LE(8, 8);
            local.writeUInt32LE(crc, 14);
            local.writeUInt32LE(compressed.length, 18);
            local.writeUInt32LE(data.length, 22);
            local.writeUInt16LE(filename.length, 26);
            local.writeUInt16LE(0, 28);
            locals.push(local, filename, compressed);
            const c = Buffer.alloc(46);
            c.writeUInt32LE(0x02014b50, 0);
            c.writeUInt16LE(20, 4);
            c.writeUInt16LE(20, 6);
            c.writeUInt16LE(0, 8);
            c.writeUInt16LE(8, 10);
            c.writeUInt32LE(crc, 16);
            c.writeUInt32LE(compressed.length, 20);
            c.writeUInt32LE(data.length, 24);
            c.writeUInt16LE(filename.length, 28);
            c.writeUInt16LE(0, 30);
            c.writeUInt16LE(0, 32);
            c.writeUInt16LE(0, 34);
            c.writeUInt16LE(0, 36);
            c.writeUInt32LE(0, 38);
            c.writeUInt32LE(offset, 42);
            central.push(c, filename);
            offset += local.length + filename.length + compressed.length;
        }
        const directory = Buffer.concat(central), end = Buffer.alloc(22);
        end.writeUInt32LE(0x06054b50, 0);
        end.writeUInt16LE(files.length, 8);
        end.writeUInt16LE(files.length, 10);
        end.writeUInt32LE(directory.length, 12);
        end.writeUInt32LE(offset, 16);
        end.writeUInt16LE(0, 20);
        return Buffer.concat([...locals, directory, end]);
    }
    movementFilters(d) {
        const w = [], args = [];
        const from = this.dateString(d.from, 'inicial'), to = this.dateString(d.to, 'final');
        if (from && to && from.slice(0, 10) > to.slice(0, 10))
            throw new common_1.BadRequestException('La fecha inicial no puede ser posterior a la fecha final.');
        if (from) {
            w.push('substr(m.created_at,1,10)>=?');
            args.push(from.slice(0, 10));
        }
        if (to) {
            w.push('substr(m.created_at,1,10)<=?');
            args.push(to.slice(0, 10));
        }
        if (d.itemKey) {
            const [type, idstr] = this.text(d.itemKey, 'Producto o ingrediente', 100).split(':');
            const id = this.id(idstr, 'Producto o ingrediente');
            if (!['ingredient', 'product'].includes(type))
                throw new common_1.BadRequestException('El producto o ingrediente seleccionado no es válido.');
            w.push('m.inventory_type=? AND m.item_id=?');
            args.push(type, id);
        }
        if (d.type && d.type !== 'todos') {
            const type = this.text(d.type, 'Tipo', 30);
            if (!['entrada', 'salida', 'ajuste', 'venta', 'anulacion'].includes(type))
                throw new common_1.BadRequestException('El tipo de movimiento no es válido.');
            w.push('m.type=?');
            args.push(type);
        }
        return { clause: w.length ? `WHERE ${w.join(' AND ')}` : '', args };
    }
    ingredientMovements(d, _u) {
        const { clause, args } = this.movementFilters(d), cte = `WITH movements AS (
      SELECT m.id,m.ingredient_id item_id,'ingredient' inventory_type,i.name item_name,i.sku,i.unit,m.type,m.quantity,m.note,m.ref_sale_id,m.created_at,m.user_id FROM ingredient_movements m JOIN ingredients i ON i.id=m.ingredient_id
      UNION ALL SELECT m.id,m.product_id,'product',p.name,p.sku,p.unit,m.type,m.quantity,m.note,m.ref_sale_id,m.created_at,m.user_id FROM stock_movements m JOIN products p ON p.id=m.product_id
    )`;
        const all = `${cte} SELECT m.id,m.item_id,m.inventory_type,m.item_name,m.sku,m.unit,m.type,m.quantity,m.note,m.ref_sale_id,m.created_at,u.username,u.full_name user_name,s.number sale_number FROM movements m LEFT JOIN users u ON u.id=m.user_id LEFT JOIN sales s ON s.id=m.ref_sale_id ${clause}`;
        const total = this.db.prepare(`${cte} SELECT COUNT(*) count FROM movements m ${clause}`).get(...args).count;
        const size = this.limit(d.pageSize, 100, 250);
        const page = d.page === undefined ? 0 : Number(d.page);
        if (!Number.isInteger(page) || page < 0 || page > 1000000)
            throw new common_1.BadRequestException('La página del historial no es válida.');
        const rows = this.db.prepare(`${all} ORDER BY m.created_at DESC,m.id DESC LIMIT ? OFFSET ?`).all(...args, size, page * size);
        const summary = this.db.prepare(`${cte} SELECT COUNT(*) movement_count,SUM(CASE WHEN m.type='entrada' THEN m.quantity ELSE 0 END) entries,SUM(CASE WHEN m.type IN('salida','venta') THEN m.quantity ELSE 0 END) exits,SUM(CASE WHEN m.type='anulacion' THEN m.quantity ELSE 0 END) returns,SUM(CASE WHEN m.type='ajuste' THEN 1 ELSE 0 END) adjustments FROM movements m ${clause}`).get(...args);
        const breakdown = this.db.prepare(`${cte} SELECT m.item_id,m.inventory_type,m.item_name,m.sku,CASE WHEN m.inventory_type='ingredient' THEN i.stock ELSE p.stock END stock,m.unit,SUM(CASE WHEN m.type IN('entrada','anulacion') THEN m.quantity ELSE 0 END) entries,SUM(CASE WHEN m.type IN('salida','venta') THEN m.quantity ELSE 0 END) exits,SUM(CASE WHEN m.type='ajuste' THEN 1 ELSE 0 END) adjustments FROM movements m LEFT JOIN ingredients i ON m.inventory_type='ingredient' AND i.id=m.item_id LEFT JOIN products p ON m.inventory_type='product' AND p.id=m.item_id ${clause} GROUP BY m.inventory_type,m.item_id ORDER BY m.item_name`).all(...args);
        return { rows, total, page, pageSize: size, summary, breakdown };
    }
    escapeHtml(value) { return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
    invoiceHtml(d, u, kitchen, action = 'invoice:preview') {
        const sale = this.getSale({ id: d.saleId }, u);
        if (kitchen && sale.status === 'anulada')
            throw new common_1.BadRequestException('No se puede previsualizar la comanda de una factura anulada.');
        const format = d.format === 'ticket' || d.format === 'carta' ? d.format : (this.setting('invoice_format', 'ticket') === 'carta' ? 'carta' : 'ticket');
        const invoiceNumber = sale.invoice_number, fmt = (n) => new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(Math.round(Number(n) || 0));
        const date = new Date(sale.created_at);
        const dateLabel = Number.isNaN(date.getTime()) ? sale.created_at : date.toLocaleString('es-CO');
        const esc = (v) => this.escapeHtml(v);
        const rows = sale.items.map((it) => kitchen ? `<tr><td>${esc(it.quantity)}</td><td>${esc(it.name)}</td></tr>` : `<tr><td>${esc(it.name)}</td><td>${esc(it.quantity)}</td><td>${fmt(it.unit_price)}</td><td>${fmt(it.line_total)}</td></tr>`).join('');
        const html = kitchen
            ? `<!doctype html><html lang="es"><meta charset="utf-8"><title>Comanda ${esc(invoiceNumber)}</title><style>body{font:16px sans-serif;max-width:80mm;margin:auto;padding:16px}h1{text-align:center}table{width:100%;border-collapse:collapse}td{padding:10px 4px;border-bottom:1px dashed #777}</style><h1>COMANDA</h1><h2>${esc(invoiceNumber)}</h2><p>Fecha: ${esc(dateLabel)}<br>Cliente: ${esc(sale.customer_name)}</p><table>${rows}</table>${sale.note ? `<p>Nota: ${esc(sale.note)}</p>` : ''}</html>`
            : `<!doctype html><html lang="es"><meta charset="utf-8"><title>Factura ${esc(invoiceNumber)}</title><style>@page{size:${format === 'ticket' ? '80mm 100mm' : 'Letter'};margin:10mm}body{font:13px Arial,sans-serif;max-width:${format === 'ticket' ? '80mm' : '210mm'};margin:auto}h1{color:#a83226}table{width:100%;border-collapse:collapse}th{background:#30261d;color:#fff;text-align:left}td,th{padding:7px 4px;border-bottom:1px solid #ddd}.right{text-align:right}.stamp{color:#b00;font-size:28px}</style>${sale.status === 'anulada' ? '<div class="stamp">ANULADA</div>' : ''}<h1>${esc(this.setting('business_name', 'El Imperio Chino'))}</h1><p>${esc(this.setting('sede_name', ''))}<br>NIT ${esc(this.setting('nit', '—'))}<br>${esc([this.setting('address'), this.setting('city'), this.setting('phone')].filter(Boolean).join(' · '))}</p><p><strong>Factura ${esc(invoiceNumber)}</strong><br>Fecha: ${esc(dateLabel)}<br>Cliente: ${esc(sale.customer_name)} ${sale.customer_document ? `· Doc. ${esc(sale.customer_document)}` : ''}<br>Facturó: ${esc(sale.seller_name || sale.seller_username || 'Usuario no disponible')}</p><table><thead><tr><th>Producto</th><th>Cant.</th><th>Precio</th><th>Total</th></tr></thead><tbody>${rows}</tbody></table><table><tr><td>Subtotal</td><td class="right">${fmt(sale.subtotal)}</td></tr><tr><td>Descuento</td><td class="right">${fmt(sale.discount)}</td></tr><tr><td>IVA</td><td class="right">${fmt(sale.tax)}</td></tr><tr><th>Total</th><th class="right">${fmt(sale.total)}</th></tr><tr><td>Pago</td><td class="right">${esc(sale.payment_method)}</td></tr>${sale.change_given != null ? `<tr><td>Cambio</td><td class="right">${fmt(sale.change_given)}</td></tr>` : ''}</table><p>${esc(this.setting('invoice_footer', 'Gracias por su compra'))}<br>Comprobante interno. No sustituye la factura electrónica DIAN.</p></html>`;
        const response = { html, format: kitchen ? 'ticket' : format, invoiceNumber, mimeType: 'text/html;charset=utf-8', downloadName: `${kitchen ? 'Comanda' : 'Factura'}-${invoiceNumber}.html` };
        if (action === 'invoice:pdf' || action === 'invoice:saveAs' || action === 'invoice:open')
            response.exportFormat = 'html';
        if (action === 'invoice:print' || action === 'invoice:printKitchen')
            response.printRequested = true;
        return response;
    }
    configPath() { return path.join(this.database.directory, 'config.json'); }
    readConfig() {
        try {
            const raw = fs.readFileSync(this.configPath(), 'utf8');
            const cfg = JSON.parse(raw);
            if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg))
                throw new Error('formato inválido');
            return cfg;
        }
        catch (e) {
            if (e.code === 'ENOENT')
                return {};
            throw new Error(`No se pudo leer la configuración local: ${e.message}`);
        }
    }
    writeConfig(partial) { const next = { ...this.readConfig(), ...partial }, target = this.configPath(), temp = `${target}.tmp-${crypto.randomBytes(6).toString('hex')}`; fs.writeFileSync(temp, JSON.stringify(next, null, 2), { mode: 0o600 }); fs.renameSync(temp, target); }
    encryptionKey() { const key = process.env.IMPER_SECRET_KEY; if (!key || key.length < 32)
        throw new Error('Configura IMPER_SECRET_KEY (mínimo 32 caracteres) para proteger el token de WhatsApp; no se guardó ningún secreto.'); return crypto.createHash('sha256').update(key, 'utf8').digest(); }
    encryptSecret(value) { const iv = crypto.randomBytes(12), cipher = crypto.createCipheriv('aes-256-gcm', this.encryptionKey(), iv), data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]); return `${iv.toString('base64')}.${cipher.getAuthTag().toString('base64')}.${data.toString('base64')}`; }
    decryptSecret(value) { try {
        const [iv, tag, data] = value.split('.');
        const decipher = crypto.createDecipheriv('aes-256-gcm', this.encryptionKey(), Buffer.from(iv, 'base64'));
        decipher.setAuthTag(Buffer.from(tag, 'base64'));
        return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
    }
    catch {
        throw new Error('No se pudo descifrar la clave de sincronización de WhatsApp. Vuelve a configurarla.');
    } }
    validateServiceUrl(value) {
        let url;
        try {
            url = new URL(this.text(value, 'URL del servicio', 2000, true));
        }
        catch {
            throw new common_1.BadRequestException('La URL del servicio de WhatsApp no es válida.');
        }
        if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
            throw new common_1.BadRequestException('La URL del servicio debe usar HTTPS y no incluir credenciales, parámetros ni fragmentos.');
        return url.origin;
    }
    syncConfig(_u) { const c = this.readConfig(); const configured = Boolean(c.whatsappSyncUrl && c.whatsappSyncTokenEncrypted); return { url: c.whatsappSyncUrl || '', configured }; }
    saveSyncConfig(d, _u) {
        const url = this.validateServiceUrl(d.url), current = this.readConfig();
        let token = this.text(d.token, 'Clave compartida', 512);
        if (!token && current.whatsappSyncTokenEncrypted)
            token = this.decryptSecret(current.whatsappSyncTokenEncrypted);
        if (token.length < 32 || token.length > 512)
            throw new common_1.BadRequestException('La clave compartida debe tener entre 32 y 512 caracteres.');
        const encrypted = this.encryptSecret(token);
        this.writeConfig({ whatsappSyncUrl: url, whatsappSyncTokenEncrypted: encrypted });
        return { url, configured: true };
    }
    async requestRemote(url, token, options = {}) {
        let response;
        try {
            response = await fetch(url, { ...options, headers: { authorization: `Bearer ${token}`, ...(options.body ? { 'content-type': 'application/json' } : {}), ...(options.headers || {}) }, signal: AbortSignal.timeout(15000), redirect: 'error' });
        }
        catch (e) {
            throw new Error(`No se pudo conectar al servicio de WhatsApp: ${e.message}`);
        }
        const body = await response.text();
        if (body.length > 8 * 1024 * 1024)
            throw new Error('La respuesta del servicio de WhatsApp supera el tamaño permitido.');
        let data;
        try {
            data = JSON.parse(body);
        }
        catch {
            throw new Error(`El servicio de WhatsApp devolvió una respuesta no válida (HTTP ${response.status}).`);
        }
        if (!response.ok)
            throw new Error(this.text(data.error, `HTTP ${response.status}`, 500) || `El servicio de WhatsApp respondió HTTP ${response.status}.`);
        return data;
    }
    importRemoteOrder(remote, userId) {
        const externalId = this.text(remote.externalId, 'Identificador externo', 100, true), name = this.text(remote.customerName, 'Cliente', 200, true), phone = this.text(remote.customerPhone, 'Teléfono', 50, true), type = this.text(remote.orderType, 'Tipo de pedido', 30), address = this.text(remote.address, 'Dirección', 500) || null, note = this.text(remote.note, 'Nota', 1000) || null;
        if (!['domicilio', 'recoger'].includes(type) || (type === 'domicilio' && !address))
            throw new common_1.BadRequestException(`El pedido ${externalId} tiene datos de entrega incompletos.`);
        if (!Array.isArray(remote.items) || !remote.items.length || remote.items.length > 100)
            throw new common_1.BadRequestException(`El pedido ${externalId} no contiene artículos válidos.`);
        const items = remote.items.map((it) => { const productId = this.id(it.productId, 'Producto'), quantity = this.num(it.quantity, 'Cantidad', Number.MIN_VALUE, 9999), unitPrice = this.money(it.unitPrice, 'Precio unitario'), lineTotal = this.money(it.lineTotal, 'Total de línea'), itemName = this.text(it.name, 'Nombre de producto', 200, true); if (lineTotal !== Math.round(unitPrice * quantity))
            throw new common_1.BadRequestException(`El pedido ${externalId} contiene un artículo no válido.`); return { productId, quantity, unitPrice, lineTotal, name: itemName }; });
        const total = items.reduce((sum, it) => sum + it.lineTotal, 0);
        if (!Number.isSafeInteger(total) || total !== Number(remote.total))
            throw new common_1.BadRequestException(`El total del pedido ${externalId} no coincide con sus artículos.`);
        return this.database.transaction(() => {
            if (this.db.prepare('SELECT id FROM orders WHERE external_id=?').get(externalId))
                return false;
            for (const it of items)
                if (!this.db.prepare('SELECT id FROM products WHERE id=?').get(it.productId))
                    throw new common_1.BadRequestException(`El producto ${it.productId} del pedido ${externalId} no existe en el catálogo local.`);
            const number = Number(this.setting('order_next', '1')), timestamp = this.database.now(), r = this.db.prepare("INSERT INTO orders(number,customer_id,customer_name,customer_phone,order_type,address,status,subtotal,total,note,user_id,created_at,updated_at,source,external_id) VALUES(?,NULL,?,?,?,?,'pendiente',?,?,?,?,?,?,'whatsapp',?)").run(number, name, phone, type, address, total, total, note, userId, timestamp, timestamp, externalId), orderId = Number(r.lastInsertRowid), insert = this.db.prepare('INSERT INTO order_items(order_id,product_id,name,unit_price,quantity,line_total) VALUES(?,?,?,?,?,?)');
            for (const it of items)
                insert.run(orderId, it.productId, it.name, it.unitPrice, it.quantity, it.lineTotal);
            this.db.prepare("INSERT INTO settings(key,value) VALUES('order_next',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(String(number + 1));
            return true;
        });
    }
    async syncNow(u) {
        const cfg = this.readConfig();
        if (!cfg.whatsappSyncUrl || !cfg.whatsappSyncTokenEncrypted)
            return { configured: false, imported: 0 };
        const base = this.validateServiceUrl(cfg.whatsappSyncUrl), token = this.decryptSecret(cfg.whatsappSyncTokenEncrypted);
        const catalog = this.db.prepare('SELECT id productId,name,price FROM products WHERE active=1 ORDER BY name').all();
        await this.requestRemote(`${base}/api/sync/catalog`, token, { method: 'PUT', body: JSON.stringify({ items: catalog }) });
        const result = await this.requestRemote(`${base}/api/sync/orders`, token);
        if (!Array.isArray(result.orders))
            throw new Error('El servicio no devolvió una lista de pedidos válida.');
        let imported = 0;
        for (const order of result.orders) {
            const id = this.id(order.id, 'Identificador remoto');
            const inserted = this.importRemoteOrder(order, u.id);
            await this.requestRemote(`${base}/api/sync/orders/${id}/ack`, token, { method: 'POST', body: '{}' });
            if (inserted)
                imported++;
        }
        return { configured: true, imported };
    }
};
exports.RpcService = RpcService;
exports.RpcService = RpcService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [database_port_1.DatabasePort, firebase_auth_service_1.FirebaseAuthService])
], RpcService);
//# sourceMappingURL=rpc.service.js.map