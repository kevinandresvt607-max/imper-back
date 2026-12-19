import { OnModuleDestroy } from '@nestjs/common';
import Database from 'better-sqlite3';
export declare class DatabaseService implements OnModuleDestroy {
    directory: string;
    handle: Database.Database;
    constructor();
    private resolveDirectory;
    private defaultDirectory;
    private isLocalAbsolute;
    private assertSwitchPath;
    private assertDatabaseFile;
    private cleanTemporaryCopySidecars;
    switchDirectory(directory: string): string;
    persistSelectedDirectory(directory: string): void;
    applicationDataDirectory(): string;
    now(): string;
    transaction<T>(fn: () => T): T;
    reopen(): void;
    onModuleDestroy(): void;
}
