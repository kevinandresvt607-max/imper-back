import { Request, Response } from 'express';
import { WhatsAppService } from '../../application/whatsapp.service';
export declare class WhatsAppController {
    private readonly whatsapp;
    constructor(whatsapp: WhatsAppService);
    health(): {
        ok: true;
    };
    verify(req: Request, res: Response): void;
    webhook(req: Request, res: Response): Promise<void>;
    syncCatalog(req: Request, res: Response): void;
    orders(req: Request, res: Response): void;
    acknowledge(req: Request, res: Response): void;
    private authorize;
    private parseJson;
    private sendError;
}
