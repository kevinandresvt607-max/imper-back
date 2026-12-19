import { OnModuleDestroy } from '@nestjs/common';
import Database from 'better-sqlite3';
import { DatabasePort } from '../../../shared/domain/ports/database.port';
export declare class WhatsAppDatabaseService implements OnModuleDestroy {
    readonly file: string;
    readonly handle: Database.Database;
    constructor(appDatabase: DatabasePort);
    private databaseFile;
    onModuleDestroy(): void;
}
