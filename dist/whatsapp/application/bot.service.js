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
exports.BotService = void 0;
const common_1 = require("@nestjs/common");
const crypto = __importStar(require("node:crypto"));
const whatsapp_database_port_1 = require("../domain/ports/whatsapp-database.port");
const format_1 = require("../domain/format");
const PAGE_SIZE = 10;
let BotService = class BotService {
    storage;
    get db() { return this.storage.handle; }
    constructor(storage) {
        this.storage = storage;
    }
    now() { return new Date().toISOString(); }
    freshState() {
        return { stage: 'products', page: 0, cart: [], productId: null, orderType: null, address: '', note: '' };
    }
    saveConversation(phone, customerName, state) {
        this.db.prepare(`INSERT INTO conversations (phone, customer_name, stage, state_json, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(phone) DO UPDATE SET customer_name=excluded.customer_name,
         stage=excluded.stage, state_json=excluded.state_json, updated_at=excluded.updated_at`).run(phone, customerName, state.stage, JSON.stringify(state), this.now());
    }
    getCatalog() {
        return this.db.prepare('SELECT product_id, name, price FROM catalog WHERE active=1 ORDER BY name COLLATE NOCASE').all();
    }
    productMenu(products, state) {
        if (!products.length)
            return 'Todavía no tenemos productos disponibles. Intenta de nuevo más tarde.';
        const pageCount = Math.ceil(products.length / PAGE_SIZE);
        const page = Math.min(state.page, pageCount - 1);
        const visible = products.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
        const lines = visible.map((product, index) => `${index + 1}. ${product.name} — ${(0, format_1.formatCOP)(product.price)}`);
        lines.push('', `Página ${page + 1} de ${pageCount}. Responde con el número del producto.`);
        if (page + 1 < pageCount)
            lines.push('Escribe SIGUIENTE para ver más productos.');
        if (state.cart.length)
            lines.push('Escribe 0 para continuar con el pedido.');
        return lines.join('\n');
    }
    cartSummary(state) {
        const total = state.cart.reduce((sum, item) => sum + item.lineTotal, 0);
        return { total, items: state.cart.map((item) => `${item.quantity} x ${item.name} — ${(0, format_1.formatCOP)(item.lineTotal)}`) };
    }
    buildReply(input) {
        const phone = String(input.phone || '').replace(/\D/g, '');
        const text = String(input.text || '').trim().slice(0, 1000);
        const normalized = text.toLocaleLowerCase('es-CO');
        const customerName = String(input.customerName || '').trim().slice(0, 120) || phone;
        const previous = this.db.prepare('SELECT state_json FROM conversations WHERE phone=?').get(phone);
        let state = previous ? JSON.parse(previous.state_json) : this.freshState();
        const products = this.getCatalog();
        if (!phone || !text)
            return 'No pude leer tu mensaje. Escribe HOLA para comenzar tu pedido.';
        if (['cancelar', 'cancel', 'salir'].includes(normalized)) {
            state = { ...this.freshState(), stage: 'new' };
            this.saveConversation(phone, customerName, state);
            return 'Pedido cancelado. Cuando quieras empezar de nuevo, escribe HOLA.';
        }
        if (['hola', 'menu', 'menú', 'inicio', 'empezar'].includes(normalized) || state.stage === 'new') {
            state = this.freshState();
            this.saveConversation(phone, customerName, state);
            return `¡Hola ${customerName}! Te ayudo a armar tu pedido.\n\n${this.productMenu(products, state)}`;
        }
        if (!products.length)
            return 'En este momento no puedo consultar el menú. Intenta de nuevo en unos minutos.';
        if (state.stage === 'products') {
            if (normalized === 'siguiente') {
                const maxPage = Math.max(0, Math.ceil(products.length / PAGE_SIZE) - 1);
                if (state.page >= maxPage)
                    return `Ya estás en la última página.\n\n${this.productMenu(products, state)}`;
                state.page += 1;
                this.saveConversation(phone, customerName, state);
                return this.productMenu(products, state);
            }
            if (text === '0' && state.cart.length) {
                state.stage = 'delivery';
                this.saveConversation(phone, customerName, state);
                return '¿Cómo quieres recibir el pedido?\n1. Domicilio\n2. Recoger en el local';
            }
            const choice = Number(text);
            const visible = products.slice(state.page * PAGE_SIZE, (state.page + 1) * PAGE_SIZE);
            if (!Number.isInteger(choice) || choice < 1 || choice > visible.length) {
                return `Responde con un número del menú.${state.cart.length ? ' Escribe 0 para continuar.' : ''}\n\n${this.productMenu(products, state)}`;
            }
            state.productId = visible[choice - 1].product_id;
            state.stage = 'quantity';
            this.saveConversation(phone, customerName, state);
            return `¿Qué cantidad de "${visible[choice - 1].name}" deseas?`;
        }
        if (state.stage === 'quantity') {
            const quantity = Number(text.replace(',', '.'));
            if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 9999)
                return 'Escribe una cantidad válida, por ejemplo 2.';
            const product = this.db.prepare('SELECT product_id,name,price FROM catalog WHERE product_id=? AND active=1').get(state.productId);
            if (!product) {
                state.stage = 'products';
                state.productId = null;
                this.saveConversation(phone, customerName, state);
                return `Ese producto ya no está disponible. Elige otro.\n\n${this.productMenu(products, state)}`;
            }
            const lineTotal = Math.round(product.price * quantity);
            state.cart.push({ productId: product.product_id, name: product.name, unitPrice: product.price, quantity, lineTotal });
            state.stage = 'products';
            state.productId = null;
            this.saveConversation(phone, customerName, state);
            return `Agregado: ${quantity} x ${product.name}.\n\n${this.productMenu(products, state)}`;
        }
        if (state.stage === 'delivery') {
            if (['1', 'domicilio', 'a domicilio'].includes(normalized)) {
                state.orderType = 'domicilio';
                state.stage = 'address';
                this.saveConversation(phone, customerName, state);
                return 'Escribe la dirección completa para la entrega.';
            }
            if (['2', 'recoger', 'local', 'recoger en el local'].includes(normalized)) {
                state.orderType = 'recoger';
                state.stage = 'note';
                this.saveConversation(phone, customerName, state);
                return '¿Alguna nota para preparar el pedido? Escribe NINGUNA si no tienes notas.';
            }
            return 'Responde 1 para domicilio o 2 para recoger en el local.';
        }
        if (state.stage === 'address') {
            if (text.length < 5)
                return 'Escribe una dirección más completa para la entrega.';
            state.address = text.slice(0, 500);
            state.stage = 'note';
            this.saveConversation(phone, customerName, state);
            return '¿Alguna nota para preparar el pedido? Escribe NINGUNA si no tienes notas.';
        }
        if (state.stage === 'note') {
            state.note = ['ninguna', 'no', 'sin nota'].includes(normalized) ? '' : text.slice(0, 500);
            state.stage = 'confirm';
            const summary = this.cartSummary(state);
            const lines = [
                'Revisa tu pedido:', ...summary.items,
                `Entrega: ${state.orderType === 'domicilio' ? `Domicilio — ${state.address}` : 'Recoger en el local'}`,
                ...(state.note ? [`Nota: ${state.note}`] : []),
                `Total: ${(0, format_1.formatCOP)(summary.total)}`, '',
                'Responde CONFIRMAR para enviarlo o EDITAR para empezar de nuevo.',
            ];
            this.saveConversation(phone, customerName, state);
            return lines.join('\n');
        }
        if (state.stage === 'confirm') {
            if (normalized === 'editar') {
                state = this.freshState();
                this.saveConversation(phone, customerName, state);
                return `Empecemos de nuevo; el carrito anterior se descartó.\n\n${this.productMenu(products, state)}`;
            }
            if (normalized !== 'confirmar')
                return 'Responde CONFIRMAR para crear el pedido o EDITAR para empezar de nuevo.';
            if (!state.cart.length)
                return 'El pedido está vacío. Escribe HOLA para empezar de nuevo.';
            const externalId = crypto.randomUUID();
            const summary = this.cartSummary(state);
            const payload = {
                externalId, customerName, customerPhone: phone, orderType: state.orderType,
                address: state.address || null, note: state.note || null, total: summary.total, items: state.cart,
            };
            this.db.prepare('INSERT INTO remote_orders(external_id,payload_json,created_at) VALUES(?,?,?)')
                .run(externalId, JSON.stringify(payload), this.now());
            state = { ...this.freshState(), stage: 'new' };
            this.saveConversation(phone, customerName, state);
            return '¡Pedido recibido! El equipo revisará disponibilidad y continuará con tu pedido.';
        }
        state = this.freshState();
        this.saveConversation(phone, customerName, state);
        return `Volvamos al menú.\n\n${this.productMenu(products, state)}`;
    }
    processIncoming(input) {
        const messageId = String(input.messageId || '');
        if (!messageId)
            throw new Error('El mensaje entrante no tiene identificador.');
        const existing = this.db.prepare('SELECT reply,sent_at FROM inbound_messages WHERE message_id=?').get(messageId);
        if (existing)
            return { reply: existing.reply, sent: Boolean(existing.sent_at) };
        const reply = this.db.transaction(() => {
            const text = this.buildReply(input);
            this.db.prepare('INSERT INTO inbound_messages(message_id,phone,reply,created_at) VALUES(?,?,?,?)')
                .run(messageId, String(input.phone || '').replace(/\D/g, ''), text, this.now());
            return text;
        })();
        return { reply, sent: false };
    }
    markSent(messageId) {
        this.db.prepare('UPDATE inbound_messages SET sent_at=? WHERE message_id=?').run(this.now(), messageId);
    }
    syncCatalog(items) {
        if (!Array.isArray(items) || items.length > 2000)
            throw new Error('Catálogo no válido.');
        const normalized = items.map((item) => {
            if (!item || typeof item !== 'object' || Array.isArray(item))
                throw new Error('El catálogo contiene un producto no válido.');
            const productId = Number(item.productId);
            const price = Number(item.price);
            const name = String(item.name || '').trim();
            if (!Number.isInteger(productId) || productId < 1 || !Number.isSafeInteger(price) || price < 0 || !name || name.length > 200) {
                throw new Error('El catálogo contiene un producto no válido.');
            }
            return { productId, price, name };
        });
        this.db.transaction(() => {
            this.db.prepare('UPDATE catalog SET active=0').run();
            const upsert = this.db.prepare(`INSERT INTO catalog(product_id,name,price,active) VALUES(?,?,?,1)
         ON CONFLICT(product_id) DO UPDATE SET name=excluded.name,price=excluded.price,active=1`);
            for (const item of normalized)
                upsert.run(item.productId, item.name, item.price);
        })();
        return normalized.length;
    }
    pendingOrders() {
        return this.db.prepare('SELECT id,payload_json,created_at FROM remote_orders WHERE imported_at IS NULL ORDER BY id LIMIT 100')
            .all().map((row) => ({ id: row.id, createdAt: row.created_at, ...JSON.parse(row.payload_json) }));
    }
    acknowledgeOrder(id) {
        const result = this.db.prepare('UPDATE remote_orders SET imported_at=? WHERE id=? AND imported_at IS NULL').run(this.now(), id);
        if (!result.changes && !this.db.prepare('SELECT id FROM remote_orders WHERE id=?').get(id)) {
            throw new Error('Pedido remoto no encontrado.');
        }
    }
};
exports.BotService = BotService;
exports.BotService = BotService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [whatsapp_database_port_1.WhatsAppDatabasePort])
], BotService);
//# sourceMappingURL=bot.service.js.map