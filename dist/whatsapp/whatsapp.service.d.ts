import { BotService } from './bot.service';
export declare class WhatsAppHttpError extends Error {
    readonly status: number;
    constructor(status: number, message: string);
}
export declare class WhatsAppService {
    private readonly bot;
    private readonly phoneQueues;
    constructor(bot: BotService);
    health(): {
        ok: true;
    };
    private equalSecret;
    private requireEnv;
    verifyWebhook(query: Record<string, any>): string;
    validWebhookSignature(rawBody: Buffer, signature: unknown): boolean;
    authorizedSync(authorization: unknown): boolean;
    handleWebhook(rawBody: Buffer, signature: unknown): Promise<{
        received: true;
    }>;
    private receiveWebhook;
    private sendWhatsAppText;
    private queueCustomerMessage;
    syncCatalog(items: any): {
        synced: number;
    };
    pendingOrders(): {
        orders: any[];
    };
    acknowledgeOrder(rawId: string): {
        acknowledged: true;
    };
}
