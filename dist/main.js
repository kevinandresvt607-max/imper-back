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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("reflect-metadata");
try {
    process.loadEnvFile();
}
catch { }
const core_1 = require("@nestjs/core");
const express_session_1 = __importDefault(require("express-session"));
const cookie_parser_1 = __importDefault(require("cookie-parser"));
const app_module_1 = require("./app.module");
const express_1 = require("express");
const crypto = __importStar(require("node:crypto"));
const fs = __importStar(require("node:fs"));
const node_net_1 = require("node:net");
const config_1 = require("./shared/config/config");
async function bootstrap() {
    const bindAddress = process.env.IMPER_BIND_ADDRESS || '127.0.0.1';
    if (!(0, node_net_1.isIP)(bindAddress))
        throw new Error('IMPER_BIND_ADDRESS debe ser una dirección IP literal.');
    if (process.env.IMPER_TRUSTED_PROXY && !(0, node_net_1.isIP)(process.env.IMPER_TRUSTED_PROXY)) {
        throw new Error('IMPER_TRUSTED_PROXY debe ser la IP literal exacta del proxy de confianza.');
    }
    const loopback = bindAddress === '::1' || bindAddress.startsWith('127.') || bindAddress.toLowerCase().startsWith('::ffff:127.');
    const tlsKey = process.env.IMPER_TLS_KEY_FILE;
    const tlsCert = process.env.IMPER_TLS_CERT_FILE;
    if (Boolean(tlsKey) !== Boolean(tlsCert))
        throw new Error('Configura ambos IMPER_TLS_KEY_FILE e IMPER_TLS_CERT_FILE, o ninguno.');
    if (process.env.IMPER_COOKIE_SECURE === 'true' && !tlsKey)
        throw new Error('IMPER_COOKIE_SECURE=true requiere TLS; configura los archivos IMPER_TLS_KEY_FILE e IMPER_TLS_CERT_FILE.');
    if (!loopback) {
        if (process.env.IMPER_PUBLIC_WEBHOOK !== 'true')
            throw new Error('Escuchar fuera de loopback requiere IMPER_PUBLIC_WEBHOOK=true como opt-in explícito.');
        if (!tlsKey || process.env.IMPER_COOKIE_SECURE !== 'true')
            throw new Error('El bind no local requiere TLS y cookie Secure obligatorios.');
        const required = ['WHATSAPP_VERIFY_TOKEN', 'WHATSAPP_APP_SECRET', 'WHATSAPP_ACCESS_TOKEN',
            'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_GRAPH_API_VERSION', 'WHATSAPP_SYNC_SECRET'];
        const missing = required.filter((name) => !process.env[name]);
        if (missing.length)
            throw new Error(`El webhook público requiere configurar variables WhatsApp: ${missing.join(', ')}`);
        if (!/^v\d+\.\d+$/.test(process.env.WHATSAPP_GRAPH_API_VERSION || '') || (process.env.WHATSAPP_SYNC_SECRET?.length || 0) < 32) {
            throw new Error('La versión de Graph API o la longitud de WHATSAPP_SYNC_SECRET no es válida.');
        }
    }
    const httpsOptions = tlsKey && tlsCert
        ? { key: fs.readFileSync(tlsKey), cert: fs.readFileSync(tlsCert) }
        : undefined;
    const frontOrigin = (0, config_1.getFrontOrigin)();
    const app = await core_1.NestFactory.create(app_module_1.AppModule, { bodyParser: false, ...(httpsOptions ? { httpsOptions } : {}) });
    const sessionSecret = process.env.IMPER_SESSION_SECRET || crypto.randomBytes(48).toString('hex');
    const rawParser = (0, express_1.raw)({ type: '*/*', limit: '1mb' });
    app.use((req, res, next) => {
        const pathname = new URL(req.originalUrl || req.url, 'http://localhost').pathname;
        const isRaw = (req.method === 'POST' && pathname === '/webhook') ||
            (req.method === 'PUT' && pathname === '/api/sync/catalog');
        if (!isRaw)
            return next();
        rawParser(req, res, (error) => {
            if (!error)
                return next();
            const status = Number(error.statusCode || error.status) === 413 ? 413 : 400;
            res.setHeader('cache-control', 'no-store');
            res.status(status).json({ error: status === 413 ? 'El cuerpo de la solicitud supera el límite de 1 MB.' : 'El cuerpo de la solicitud no es válido.' });
        });
    });
    app.use((0, express_1.json)({ limit: '40mb', strict: true }));
    app.use((0, express_1.urlencoded)({ extended: false, limit: '40mb' }));
    app.use((0, cookie_parser_1.default)());
    app.use((0, express_session_1.default)({
        name: 'imper.sid',
        secret: sessionSecret,
        resave: false,
        saveUninitialized: false,
        rolling: true,
        cookie: {
            httpOnly: true,
            sameSite: 'lax',
            secure: process.env.IMPER_COOKIE_SECURE === 'true' ? true : (process.env.IMPER_COOKIE_SECURE === 'false' ? false : 'auto'),
            maxAge: 8 * 60 * 60 * 1000,
            path: '/',
        },
    }));
    app.enableCors({
        origin: frontOrigin,
        credentials: true,
        methods: ['GET', 'POST', 'OPTIONS'],
        allowedHeaders: ['Content-Type'],
        maxAge: 600,
    });
    app.getHttpAdapter().getInstance().disable('x-powered-by');
    const port = Number(process.env.PORT || 3010);
    if (!Number.isInteger(port) || port < 1 || port > 65535)
        throw new Error('PORT debe ser un puerto válido.');
    await app.listen(port, bindAddress);
    console.log(`Imper backend disponible en ${httpsOptions ? 'https' : 'http'}://${bindAddress}:${port}; origen Next permitido: ${frontOrigin}`);
}
bootstrap().catch((error) => {
    console.error(`No se pudo iniciar Imper backend: ${error.message}`);
    process.exitCode = 1;
});
//# sourceMappingURL=main.js.map