import { OnModuleDestroy } from '@nestjs/common';
import Database from 'better-sqlite3';
import { DatabaseService } from '../database/database.service';
export declare class WhatsAppDatabaseService implements OnModuleDestroy {
    readonly file: string;
    readonly handle: Database.Database;
    constructor(appDatabase: DatabaseService);
    private databaseFile;
    onModuleDestroy(): void;
}
