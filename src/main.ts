import 'reflect-metadata';
try { process.loadEnvFile(); } catch {}
import { NestFactory } from '@nestjs/core';
import session from 'express-session';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { json, raw, urlencoded } from 'express';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import { isIP } from 'node:net';
import { getFrontOrigin } from './shared/config/config';

async function bootstrap(): Promise<void> {
  const bindAddress = process.env.IMPER_BIND_ADDRESS || '127.0.0.1';
  if (!isIP(bindAddress)) throw new Error('IMPER_BIND_ADDRESS debe ser una dirección IP literal.');
  if (process.env.IMPER_TRUSTED_PROXY && !isIP(process.env.IMPER_TRUSTED_PROXY)) {
    throw new Error('IMPER_TRUSTED_PROXY debe ser la IP literal exacta del proxy de confianza.');
  }
  const loopback = bindAddress === '::1' || bindAddress.startsWith('127.') || bindAddress.toLowerCase().startsWith('::ffff:127.');
  const tlsKey = process.env.IMPER_TLS_KEY_FILE;
  const tlsCert = process.env.IMPER_TLS_CERT_FILE;
  if (Boolean(tlsKey) !== Boolean(tlsCert)) throw new Error('Configura ambos IMPER_TLS_KEY_FILE e IMPER_TLS_CERT_FILE, o ninguno.');
  if (process.env.IMPER_COOKIE_SECURE === 'true' && !tlsKey) throw new Error('IMPER_COOKIE_SECURE=true requiere TLS; configura los archivos IMPER_TLS_KEY_FILE e IMPER_TLS_CERT_FILE.');
  if (!loopback) {
    if (process.env.IMPER_PUBLIC_WEBHOOK !== 'true') throw new Error('Escuchar fuera de loopback requiere IMPER_PUBLIC_WEBHOOK=true como opt-in explícito.');
    if (!tlsKey || process.env.IMPER_COOKIE_SECURE !== 'true') throw new Error('El bind no local requiere TLS y cookie Secure obligatorios.');
    const required = ['WHATSAPP_VERIFY_TOKEN', 'WHATSAPP_APP_SECRET', 'WHATSAPP_ACCESS_TOKEN',
      'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_GRAPH_API_VERSION', 'WHATSAPP_SYNC_SECRET'];
    const missing = required.filter((name) => !process.env[name]);
    if (missing.length) throw new Error(`El webhook público requiere configurar variables WhatsApp: ${missing.join(', ')}`);
    if (!/^v\d+\.\d+$/.test(process.env.WHATSAPP_GRAPH_API_VERSION || '') || (process.env.WHATSAPP_SYNC_SECRET?.length || 0) < 32) {
      throw new Error('La versión de Graph API o la longitud de WHATSAPP_SYNC_SECRET no es válida.');
    }
  }
  const httpsOptions = tlsKey && tlsCert
    ? { key: fs.readFileSync(tlsKey), cert: fs.readFileSync(tlsCert) }
    : undefined;
  const frontOrigin = getFrontOrigin();
  const app = await NestFactory.create(AppModule, { bodyParser: false, ...(httpsOptions ? { httpsOptions } : {}) });
  const sessionSecret = process.env.IMPER_SESSION_SECRET || crypto.randomBytes(48).toString('hex');
  const rawParser = raw({ type: '*/*', limit: '1mb' });
  app.use((req: any, res: any, next: any) => {
    const pathname = new URL(req.originalUrl || req.url, 'http://localhost').pathname;
    const isRaw = (req.method === 'POST' && pathname === '/webhook') ||
      (req.method === 'PUT' && pathname === '/api/sync/catalog');
    if (!isRaw) return next();
    rawParser(req, res, (error: any) => {
      if (!error) return next();
      const status = Number(error.statusCode || error.status) === 413 ? 413 : 400;
      res.setHeader('cache-control', 'no-store');
      res.status(status).json({ error: status === 413 ? 'El cuerpo de la solicitud supera el límite de 1 MB.' : 'El cuerpo de la solicitud no es válido.' });
    });
  });
  app.use(json({ limit: '40mb', strict: true }));
  app.use(urlencoded({ extended: false, limit: '40mb' }));
  app.use(cookieParser());
  app.use(session({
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
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT debe ser un puerto válido.');
  await app.listen(port, bindAddress);
  console.log(`Imper backend disponible en ${httpsOptions ? 'https' : 'http'}://${bindAddress}:${port}; origen Next permitido: ${frontOrigin}`);
}

bootstrap().catch((error) => {
  console.error(`No se pudo iniciar Imper backend: ${error.message}`);
  process.exitCode = 1;
});
