import { Injectable, OnModuleDestroy } from '@nestjs/common';
import Database from 'better-sqlite3';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { DatabasePort } from '../../../shared/domain/ports/database.port';

@Injectable()
export class WhatsAppDatabaseService implements OnModuleDestroy {
  readonly file: string;
  readonly handle: Database.Database;

  constructor(appDatabase: DatabasePort) {
    const configured = process.env.WHATSAPP_DB_PATH;
    if (configured && (!path.isAbsolute(configured) ||
      (process.platform === 'win32' && (/^(?:\\\\|\/\/)/.test(configured) || /^\\\\[?.]\\/.test(configured))))) {
      throw new Error('WHATSAPP_DB_PATH debe ser una ruta absoluta local.');
    }
    this.file = path.resolve(configured || path.join(appDatabase.applicationDataDirectory(), 'whatsapp', 'whatsapp.db'));
    const mainDatabase = path.resolve(this.databaseFile(appDatabase));
    if (process.platform === 'win32' ? this.file.toLowerCase() === mainDatabase.toLowerCase() : this.file === mainDatabase) {
      throw new Error('WHATSAPP_DB_PATH no puede apuntar a la base principal titos.db.');
    }
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    this.handle = new Database(this.file);
    this.handle.pragma('journal_mode = WAL');
    this.handle.pragma('foreign_keys = ON');
    this.handle.exec(`
      CREATE TABLE IF NOT EXISTS catalog (
        product_id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        price INTEGER NOT NULL,
        active INTEGER NOT NULL DEFAULT 1
      );
      CREATE TABLE IF NOT EXISTS conversations (
        phone TEXT PRIMARY KEY,
        customer_name TEXT NOT NULL,
        stage TEXT NOT NULL,
        state_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS inbound_messages (
        message_id TEXT PRIMARY KEY,
        phone TEXT NOT NULL,
        reply TEXT NOT NULL,
        sent_at TEXT,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS remote_orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        external_id TEXT NOT NULL UNIQUE,
        payload_json TEXT NOT NULL,
        imported_at TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_remote_orders_pending ON remote_orders(imported_at, id);
      CREATE INDEX IF NOT EXISTS idx_inbound_messages_unsent ON inbound_messages(sent_at, created_at);
    `);
  }

  private databaseFile(database: DatabasePort): string {
    return path.join(database.directory, 'titos.db');
  }

  onModuleDestroy(): void {
    if (this.handle.open) {
      this.handle.pragma('wal_checkpoint(TRUNCATE)');
      this.handle.close();
    }
  }
}
