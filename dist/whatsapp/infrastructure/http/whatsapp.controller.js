"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.WhatsAppController = void 0;
const common_1 = require("@nestjs/common");
const whatsapp_service_1 = require("../../application/whatsapp.service");
let WhatsAppController = class WhatsAppController {
    whatsapp;
    constructor(whatsapp) {
        this.whatsapp = whatsapp;
    }
    health() { return this.whatsapp.health(); }
    verify(req, res) {
        try {
            const url = new URL(req.originalUrl, 'http://localhost');
            const challenge = this.whatsapp.verifyWebhook({
                'hub.mode': url.searchParams.get('hub.mode'),
                'hub.verify_token': url.searchParams.get('hub.verify_token'),
                'hub.challenge': url.searchParams.get('hub.challenge'),
            });
            res.setHeader('cache-control', 'no-store');
            res.type('text/plain').status(200).send(challenge);
        }
        catch (error) {
            this.sendError(res, error, 403);
        }
    }
    async webhook(req, res) {
        try {
            const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
            const result = await this.whatsapp.handleWebhook(body, req.headers['x-hub-signature-256']);
            res.setHeader('cache-control', 'no-store');
            res.status(200).json(result);
        }
        catch (error) {
            this.sendError(res, error, error instanceof SyntaxError ? 400 : 502);
        }
    }
    syncCatalog(req, res) {
        if (!this.authorize(req, res))
            return;
        try {
            const payload = this.parseJson(req.body);
            res.setHeader('cache-control', 'no-store');
            res.status(200).json(this.whatsapp.syncCatalog(payload?.items));
        }
        catch (error) {
            this.sendError(res, error, 400);
        }
    }
    orders(req, res) {
        if (!this.authorize(req, res))
            return;
        try {
            res.setHeader('cache-control', 'no-store');
            res.status(200).json(this.whatsapp.pendingOrders());
        }
        catch (error) {
            this.sendError(res, error, 400);
        }
    }
    acknowledge(req, res) {
        if (!this.authorize(req, res))
            return;
        try {
            const id = typeof req.params.id === 'string' ? req.params.id : '';
            res.setHeader('cache-control', 'no-store');
            res.status(200).json(this.whatsapp.acknowledgeOrder(id));
        }
        catch (error) {
            this.sendError(res, error, 400);
        }
    }
    authorize(req, res) {
        try {
            if (this.whatsapp.authorizedSync(req.headers.authorization))
                return true;
            res.setHeader('cache-control', 'no-store');
            res.status(401).json({ error: 'No autorizado.' });
        }
        catch (error) {
            this.sendError(res, error, 503);
        }
        return false;
    }
    parseJson(value) {
        if (Buffer.isBuffer(value)) {
            try {
                return JSON.parse(value.toString('utf8'));
            }
            catch {
                throw new Error('El JSON de sincronización no es válido.');
            }
        }
        if (value && typeof value === 'object' && !Array.isArray(value))
            return value;
        throw new Error('Los datos de sincronización deben ser un objeto JSON.');
    }
    sendError(res, error, fallbackStatus) {
        const status = error instanceof whatsapp_service_1.WhatsAppHttpError ? error.status : fallbackStatus;
        const message = typeof error?.message === 'string' ? error.message : 'Solicitud no válida.';
        res.setHeader('cache-control', 'no-store');
        res.status(status).json({ error: message });
    }
};
exports.WhatsAppController = WhatsAppController;
__decorate([
    (0, common_1.Get)('health'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Object)
], WhatsAppController.prototype, "health", null);
__decorate([
    (0, common_1.Get)('webhook'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], WhatsAppController.prototype, "verify", null);
__decorate([
    (0, common_1.Post)('webhook'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], WhatsAppController.prototype, "webhook", null);
__decorate([
    (0, common_1.Put)('api/sync/catalog'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], WhatsAppController.prototype, "syncCatalog", null);
__decorate([
    (0, common_1.Get)('api/sync/orders'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], WhatsAppController.prototype, "orders", null);
__decorate([
    (0, common_1.Post)('api/sync/orders/:id/ack'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], WhatsAppController.prototype, "acknowledge", null);
exports.WhatsAppController = WhatsAppController = __decorate([
    (0, common_1.Controller)(),
    __metadata("design:paramtypes", [whatsapp_service_1.WhatsAppService])
], WhatsAppController);
//# sourceMappingURL=whatsapp.controller.js.map