import { Request, Response } from 'express';
import { RpcService } from '../../application/rpc.service';
import { DatabasePort } from '../../../shared/domain/ports/database.port';
type SessionRequest = Request & {
    session: Request['session'] & {
        user?: any;
        regenerate: (cb: (err?: any) => void) => void;
        destroy: (cb: (err?: any) => void) => void;
    };
};
export declare class RpcController {
    private readonly rpc;
    private readonly database;
    constructor(rpc: RpcService, database: DatabasePort);
    private origin;
    private ensureLoopback;
    private originOrReferer;
    private ensureOrigin;
    private ensureAdmin;
    private regenerate;
    private destroy;
    invoke(req: SessionRequest, body: any, res: Response): Promise<any>;
    uploadBackup(req: SessionRequest, body: any): Promise<any>;
    downloadBackup(name: string, req: SessionRequest, res: Response): Promise<void>;
    printableInvoice(rawId: string, format: string, req: SessionRequest, res: Response): Promise<void>;
}
export {};
