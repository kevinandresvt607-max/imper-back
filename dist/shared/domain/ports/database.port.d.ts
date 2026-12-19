export declare abstract class DatabasePort {
    abstract readonly handle: any;
    abstract readonly directory: string;
    abstract applicationDataDirectory(): string;
    abstract now(): string;
    abstract transaction<T>(fn: () => T): T;
    abstract switchDirectory(targetDirectory: string): string;
    abstract persistSelectedDirectory(targetDirectory: string): void;
    abstract reopen(): void;
}
