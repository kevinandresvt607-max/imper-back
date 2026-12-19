import { Controller, Get, Post, Put, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { WhatsAppHttpError, WhatsAppService } from '../../application/whatsapp.service';

@Controller()
export class WhatsAppController {
  constructor(private readonly whatsapp: WhatsAppService) {}

  @Get('health')
  health(): { ok: true } { return this.whatsapp.health(); }

  @Get('webhook')
  verify(@Req() req: Request, @Res() res: Response): void {
    try {
      const url = new URL(req.originalUrl, 'http://localhost');
      const challenge = this.whatsapp.verifyWebhook({
        'hub.mode': url.searchParams.get('hub.mode'),
        'hub.verify_token': url.searchParams.get('hub.verify_token'),
        'hub.challenge': url.searchParams.get('hub.challenge'),
      });
      res.setHeader('cache-control', 'no-store');
      res.type('text/plain').status(200).send(challenge);
    } catch (error: any) {
      this.sendError(res, error, 403);
    }
  }

  @Post('webhook')
  async webhook(@Req() req: Request, @Res() res: Response): Promise<void> {
    try {
      const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const result = await this.whatsapp.handleWebhook(body, req.headers['x-hub-signature-256']);
      res.setHeader('cache-control', 'no-store');
      res.status(200).json(result);
    } catch (error: any) {
      this.sendError(res, error, error instanceof SyntaxError ? 400 : 502);
    }
  }

  @Put('api/sync/catalog')
  syncCatalog(@Req() req: Request, @Res() res: Response): void {
    if (!this.authorize(req, res)) return;
    try {
      const payload = this.parseJson(req.body);
      res.setHeader('cache-control', 'no-store');
      res.status(200).json(this.whatsapp.syncCatalog(payload?.items));
    } catch (error: any) {
      this.sendError(res, error, 400);
    }
  }

  @Get('api/sync/orders')
  orders(@Req() req: Request, @Res() res: Response): void {
    if (!this.authorize(req, res)) return;
    try {
      res.setHeader('cache-control', 'no-store');
      res.status(200).json(this.whatsapp.pendingOrders());
    } catch (error: any) { this.sendError(res, error, 400); }
  }

  @Post('api/sync/orders/:id/ack')
  acknowledge(@Req() req: Request, @Res() res: Response): void {
    if (!this.authorize(req, res)) return;
    try {
      const id = typeof req.params.id === 'string' ? req.params.id : '';
      res.setHeader('cache-control', 'no-store');
      res.status(200).json(this.whatsapp.acknowledgeOrder(id));
    } catch (error: any) { this.sendError(res, error, 400); }
  }

  private authorize(req: Request, res: Response): boolean {
    try {
      if (this.whatsapp.authorizedSync(req.headers.authorization)) return true;
      res.setHeader('cache-control', 'no-store');
      res.status(401).json({ error: 'No autorizado.' });
    } catch (error: any) {
      this.sendError(res, error, 503);
    }
    return false;
  }

  private parseJson(value: unknown): any {
    if (Buffer.isBuffer(value)) {
      try { return JSON.parse(value.toString('utf8')); }
      catch { throw new Error('El JSON de sincronización no es válido.'); }
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
    throw new Error('Los datos de sincronización deben ser un objeto JSON.');
  }

  private sendError(res: Response, error: any, fallbackStatus: number): void {
    const status = error instanceof WhatsAppHttpError ? error.status : fallbackStatus;
    const message = typeof error?.message === 'string' ? error.message : 'Solicitud no válida.';
    res.setHeader('cache-control', 'no-store');
    res.status(status).json({ error: message });
  }
}
