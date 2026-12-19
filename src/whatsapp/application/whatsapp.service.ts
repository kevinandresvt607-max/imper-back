import { Injectable } from '@nestjs/common';
import * as crypto from 'node:crypto';
import { BotService } from './bot.service';

export class WhatsAppHttpError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

const REQUIRED_ENV = [
  'WHATSAPP_VERIFY_TOKEN',
  'WHATSAPP_APP_SECRET',
  'WHATSAPP_ACCESS_TOKEN',
  'WHATSAPP_PHONE_NUMBER_ID',
  'WHATSAPP_GRAPH_API_VERSION',
  'WHATSAPP_SYNC_SECRET',
];

@Injectable()
export class WhatsAppService {
  private readonly phoneQueues = new Map<string, Promise<void>>();

  constructor(private readonly bot: BotService) {}

  health(): { ok: true } { return { ok: true }; }

  private equalSecret(actual: unknown, expected: unknown): boolean {
    const a = Buffer.from(typeof actual === 'string' ? actual : '');
    const b = Buffer.from(typeof expected === 'string' ? expected : '');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  private requireEnv(names: string[] = REQUIRED_ENV): void {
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

  verifyWebhook(query: Record<string, any>): string {
    this.requireEnv(['WHATSAPP_VERIFY_TOKEN']);
    const mode = query['hub.mode'];
    const token = query['hub.verify_token'];
    const challenge = query['hub.challenge'];
    if (mode === 'subscribe' && this.equalSecret(token, process.env.WHATSAPP_VERIFY_TOKEN) && challenge) return String(challenge);
    throw new WhatsAppHttpError(403, 'Verificación de webhook no válida.');
  }

  validWebhookSignature(rawBody: Buffer, signature: unknown): boolean {
    this.requireEnv(['WHATSAPP_APP_SECRET']);
    if (typeof signature !== 'string' || !signature.startsWith('sha256=')) return false;
    const expected = `sha256=${crypto.createHmac('sha256', process.env.WHATSAPP_APP_SECRET as string).update(rawBody).digest('hex')}`;
    return this.equalSecret(signature, expected);
  }

  authorizedSync(authorization: unknown): boolean {
    this.requireEnv(['WHATSAPP_SYNC_SECRET']);
    return this.equalSecret(authorization, `Bearer ${process.env.WHATSAPP_SYNC_SECRET}`);
  }

  async handleWebhook(rawBody: Buffer, signature: unknown): Promise<{ received: true }> {
    this.requireEnv();
    if (!this.validWebhookSignature(rawBody, signature)) {
      throw new WhatsAppHttpError(401, 'Firma de webhook no válida.');
    }
    let payload: any;
    try { payload = JSON.parse(rawBody.toString('utf8')); }
    catch { throw new WhatsAppHttpError(400, 'El JSON del webhook no es válido.'); }
    await this.receiveWebhook(payload);
    return { received: true };
  }

  private async receiveWebhook(payload: any): Promise<void> {
    if (!payload || payload.object !== 'whatsapp_business_account') return;
    const entries = Array.isArray(payload.entry) ? payload.entry : [];
    for (const entry of entries) {
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const change of changes) {
        const value = change?.value || {};
        const contacts = Array.isArray(value.contacts) ? value.contacts : [];
        const messages = Array.isArray(value.messages) ? value.messages : [];
        for (const message of messages) {
          if (!message?.id || !message?.from) continue;
          const contact = contacts.find((item: any) => item?.wa_id === message.from);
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

  private async sendWhatsAppText(phone: string, text: string): Promise<void> {
    this.requireEnv();
    const version = process.env.WHATSAPP_GRAPH_API_VERSION as string;
    const phoneNumberId = encodeURIComponent(process.env.WHATSAPP_PHONE_NUMBER_ID as string);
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
      // Do not log or return the upstream body: it may contain account or request data.
      console.error(`WhatsApp Cloud API rechazó la respuesta (HTTP ${response.status}).`);
      throw new WhatsAppHttpError(502, 'No se pudo responder al mensaje desde WhatsApp Cloud API.');
    }
  }

  private queueCustomerMessage(input: { messageId: string; phone: string; customerName: string; text: string }): Promise<void> {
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
      if (this.phoneQueues.get(phone) === queued) this.phoneQueues.delete(phone);
    });
  }

  syncCatalog(items: any): { synced: number } {
    return { synced: this.bot.syncCatalog(items) };
  }
  pendingOrders(): { orders: any[] } { return { orders: this.bot.pendingOrders() }; }
  acknowledgeOrder(rawId: string): { acknowledged: true } {
    if (!/^\d{1,15}$/.test(rawId)) throw new Error('Identificador de pedido remoto no válido.');
    const id = Number(rawId);
    if (!Number.isSafeInteger(id) || id < 1) throw new Error('Identificador de pedido remoto no válido.');
    this.bot.acknowledgeOrder(id);
    return { acknowledged: true };
  }
}
