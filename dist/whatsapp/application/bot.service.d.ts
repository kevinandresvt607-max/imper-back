import { WhatsAppDatabasePort } from '../domain/ports/whatsapp-database.port';
export declare class BotService {
    private readonly storage;
    private get db();
    constructor(storage: WhatsAppDatabasePort);
    private now;
    private freshState;
    private saveConversation;
    private getCatalog;
    private productMenu;
    private cartSummary;
    buildReply(input: {
        phone: string;
        customerName?: string;
        text: string;
    }): string;
    processIncoming(input: {
        messageId: string;
        phone: string;
        customerName: string;
        text: string;
    }): {
        reply: string;
        sent: boolean;
    };
    markSent(messageId: string): void;
    syncCatalog(items: any): number;
    pendingOrders(): any[];
    acknowledgeOrder(id: number): void;
}
