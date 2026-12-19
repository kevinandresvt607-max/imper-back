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
exports.WhatsAppService = exports.WhatsAppHttpError = void 0;
const common_1 = require("@nestjs/common");
const crypto = __importStar(require("node:crypto"));
const bot_service_1 = require("./bot.service");
class WhatsAppHttpError extends Error {
    status;
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}
exports.WhatsAppHttpError = WhatsAppHttpError;
const REQUIRED_ENV = [
    'WHATSAPP_VERIFY_TOKEN',
    'WHATSAPP_APP_SECRET',
    'WHATSAPP_ACCESS_TOKEN',
    'WHATSAPP_PHONE_NUMBER_ID',
    'WHATSAPP_GRAPH_API_VERSION',
    'WHATSAPP_SYNC_SECRET',
];
let WhatsAppService = class WhatsAppService {
    bot;
    phoneQueues = new Map();
    constructor(bot) {
        this.bot = bot;
    }
    health() { return { ok: true }; }
    equalSecret(actual, expected) {
        const a = Buffer.from(typeof actual === 'string' ? actual : '');
        const b = Buffer.from(typeof expected === 'string' ? expected : '');
        return a.length === b.length && crypto.timingSafeEqual(a, b);
    }
    requireEnv(names = REQUIRED_ENV) {
        const missing = names.filter((key) => !process.env[key]);
        if (missing.length) {
            throw new WhatsAppHttpError(503, `Faltan variables de entorno de WhatsApp: ${missing.join(', ')}`);
        }
        if (names.includes('WHATSAPP_GRAPH_API_VERSION') && !/^v\d+\.\d+$/.test(process.env.WHATSAPP_GRAPH_API_VERSION || '')) {
            throw new WhatsAppHttpError(503, 'WHATSAPP_GRAPH_API_VERSION debe tener el formato vNN.N.');
        }
        if (names.includes('WHATSAPP_SYNC_SECRET') && (process.env.WHATSAPP_SYNC_SECRET?.length || 0) < 32) {
            throw new WhatsAppHttpError(503, 'WHATSAPP_SYNC_SECRET debe tener al menos 32 caracteres.');
        }
    }
    verifyWebhook(query) {
        this.requireEnv(['WHATSAPP_VERIFY_TOKEN']);
        const mode = query['hub.mode'];
        const token = query['hub.verify_token'];
        const challenge = query['hub.challenge'];
        if (mode === 'subscribe' && this.equalSecret(token, process.env.WHATSAPP_VERIFY_TOKEN) && challenge)
            return String(challenge);
        throw new WhatsAppHttpError(403, 'Verificación de webhook no válida.');
    }
    validWebhookSignature(rawBody, signature) {
        this.requireEnv(['WHATSAPP_APP_SECRET']);
        if (typeof signature !== 'string' || !signature.startsWith('sha256='))
            return false;
        const expected = `sha256=${crypto.createHmac('sha256', process.env.WHATSAPP_APP_SECRET).update(rawBody).digest('hex')}`;
        return this.equalSecret(signature, expected);
    }
    authorizedSync(authorization) {
        this.requireEnv(['WHATSAPP_SYNC_SECRET']);
        return this.equalSecret(authorization, `Bearer ${process.env.WHATSAPP_SYNC_SECRET}`);
    }
    async handleWebhook(rawBody, signature) {
        this.requireEnv();
        if (!this.validWebhookSignature(rawBody, signature)) {
            throw new WhatsAppHttpError(401, 'Firma de webhook no válida.');
        }
        let payload;
        try {
            payload = JSON.parse(rawBody.toString('utf8'));
        }
        catch {
            throw new WhatsAppHttpError(400, 'El JSON del webhook no es válido.');
        }
        await this.receiveWebhook(payload);
        return { received: true };
    }
    async receiveWebhook(payload) {
        if (!payload || payload.object !== 'whatsapp_business_account')
            return;
        const entries = Array.isArray(payload.entry) ? payload.entry : [];
        for (const entry of entries) {
            const changes = Array.isArray(entry?.changes) ? entry.changes : [];
            for (const change of changes) {
                const value = change?.value || {};
                const contacts = Array.isArray(value.contacts) ? value.contacts : [];
                const messages = Array.isArray(value.messages) ? value.messages : [];
                for (const message of messages) {
                    if (!message?.id || !message?.from)
                        continue;
                    const contact = contacts.find((item) => item?.wa_id === message.from);
                    const text = message.type === 'text' ? message.text?.body : '';
                    await this.queueCustomerMessage({
                        messageId: String(message.id),
                        phone: String(message.from),
                        customerName: String(contact?.profile?.name || message.from),
                        text: typeof text === 'string' ? text : '',
                    });
                }
            }
        }
    }
    async sendWhatsAppText(phone, text) {
        this.requireEnv();
        const version = process.env.WHATSAPP_GRAPH_API_VERSION;
        const phoneNumberId = encodeURIComponent(process.env.WHATSAPP_PHONE_NUMBER_ID);
        const response = await fetch(`https://graph.facebook.com/${version}/${phoneNumberId}/messages`, {
            method: 'POST',
            headers: {
                authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
                'content-type': 'application/json',
            },
            body: JSON.stringify({
                messaging_product: 'whatsapp',
                recipient_type: 'individual',
                to: phone,
                type: 'text',
                text: { preview_url: false, body: text },
            }),
            signal: AbortSignal.timeout(15000),
            redirect: 'error',
        });
        if (!response.ok) {
            console.error(`WhatsApp Cloud API rechazó la respuesta (HTTP ${response.status}).`);
            throw new WhatsAppHttpError(502, 'No se pudo responder al mensaje desde WhatsApp Cloud API.');
        }
    }
    queueCustomerMessage(input) {
        const phone = input.phone.replace(/\D/g, '');
        const previous = this.phoneQueues.get(phone) || Promise.resolve();
        const task = previous.then(async () => {
            const processed = this.bot.processIncoming(input);
            if (!processed.sent) {
                await this.sendWhatsAppText(phone, processed.reply);
                this.bot.markSent(input.messageId);
            }
        });
        const queued = task.catch(() => undefined);
        this.phoneQueues.set(phone, queued);
        return task.finally(() => {
            if (this.phoneQueues.get(phone) === queued)
                this.phoneQueues.delete(phone);
        });
    }
    syncCatalog(items) {
        return { synced: this.bot.syncCatalog(items) };
    }
    pendingOrders() { return { orders: this.bot.pendingOrders() }; }
    acknowledgeOrder(rawId) {
        if (!/^\d{1,15}$/.test(rawId))
            throw new Error('Identificador de pedido remoto no válido.');
        const id = Number(rawId);
        if (!Number.isSafeInteger(id) || id < 1)
            throw new Error('Identificador de pedido remoto no válido.');
        this.bot.acknowledgeOrder(id);
        return { acknowledged: true };
    }
};
exports.WhatsAppService = WhatsAppService;
exports.WhatsAppService = WhatsAppService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [bot_service_1.BotService])
], WhatsAppService);
//# sourceMappingURL=whatsapp.service.js.map