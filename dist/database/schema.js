"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.CURRENT_VERSION = void 0;
exports.migrate = migrate;
const bcrypt = __importStar(require("bcryptjs"));
exports.CURRENT_VERSION = 6;
function migrate(db) {
    if (db.pragma('user_version', { simple: true }) < 1) {
        db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE,
        full_name TEXT NOT NULL, password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('admin','cajero')),
        active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS categories (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE);
      CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY AUTOINCREMENT, sku TEXT UNIQUE, name TEXT NOT NULL,
        category_id INTEGER REFERENCES categories(id), price INTEGER NOT NULL,
        cost INTEGER NOT NULL DEFAULT 0, stock REAL NOT NULL DEFAULT 0, min_stock REAL NOT NULL DEFAULT 0,
        unit TEXT NOT NULL DEFAULT 'und', track_stock INTEGER NOT NULL DEFAULT 1,
        active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS stock_movements (
        id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER NOT NULL REFERENCES products(id),
        type TEXT NOT NULL CHECK(type IN ('entrada','salida','ajuste','venta','anulacion')),
        quantity REAL NOT NULL, note TEXT, user_id INTEGER REFERENCES users(id), ref_sale_id INTEGER, created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS customers (
        id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, document TEXT, phone TEXT, email TEXT, address TEXT
      );
      CREATE TABLE IF NOT EXISTS sales (
        id INTEGER PRIMARY KEY AUTOINCREMENT, number INTEGER NOT NULL UNIQUE, customer_id INTEGER REFERENCES customers(id),
        customer_name TEXT NOT NULL DEFAULT 'Consumidor final', customer_document TEXT,
        user_id INTEGER NOT NULL REFERENCES users(id), subtotal INTEGER NOT NULL,
        discount INTEGER NOT NULL DEFAULT 0, tax INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL,
        payment_method TEXT NOT NULL CHECK(payment_method IN ('efectivo','tarjeta','transferencia','mixto')),
        cash_received INTEGER, change_given INTEGER, status TEXT NOT NULL DEFAULT 'pagada'
          CHECK(status IN ('pagada','anulada')), note TEXT, pdf_path TEXT, created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sale_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT, sale_id INTEGER NOT NULL REFERENCES sales(id),
        product_id INTEGER NOT NULL REFERENCES products(id), name TEXT NOT NULL,
        unit_price INTEGER NOT NULL, quantity REAL NOT NULL, line_total INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
      CREATE INDEX IF NOT EXISTS idx_products_name ON products(name);
      CREATE INDEX IF NOT EXISTS idx_sales_created ON sales(created_at);
      CREATE INDEX IF NOT EXISTS idx_sale_items_sale ON sale_items(sale_id);
      CREATE INDEX IF NOT EXISTS idx_stock_movements_product ON stock_movements(product_id);
    `);
        seed(db);
        db.pragma('user_version = 1');
    }
    if (db.pragma('user_version', { simple: true }) < 2) {
        const cols = db.prepare('PRAGMA table_info(products)').all().map((c) => c.name);
        if (!cols.includes('inventory_mode'))
            db.exec("ALTER TABLE products ADD COLUMN inventory_mode TEXT NOT NULL DEFAULT 'product' CHECK(inventory_mode IN ('product','recipe'))");
        db.exec(`
      CREATE TABLE IF NOT EXISTS ingredients (
        id INTEGER PRIMARY KEY AUTOINCREMENT, sku TEXT UNIQUE, name TEXT NOT NULL, stock REAL NOT NULL DEFAULT 0,
        min_stock REAL NOT NULL DEFAULT 0, unit TEXT NOT NULL DEFAULT 'und', active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS ingredient_movements (
        id INTEGER PRIMARY KEY AUTOINCREMENT, ingredient_id INTEGER NOT NULL REFERENCES ingredients(id),
        type TEXT NOT NULL CHECK(type IN ('entrada','salida','ajuste','venta','anulacion')),
        quantity REAL NOT NULL, note TEXT, user_id INTEGER REFERENCES users(id), ref_sale_id INTEGER, created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS recipe_items (
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        ingredient_id INTEGER NOT NULL REFERENCES ingredients(id), quantity REAL NOT NULL CHECK(quantity > 0),
        PRIMARY KEY(product_id, ingredient_id)
      );
      CREATE INDEX idx_ingredients_name ON ingredients(name);
      CREATE INDEX idx_ingredient_movements_ingredient ON ingredient_movements(ingredient_id);
      CREATE INDEX idx_recipe_items_ingredient ON recipe_items(ingredient_id);
    `);
        db.pragma('user_version = 2');
    }
    if (db.pragma('user_version', { simple: true }) < 3) {
        const cols = db.prepare('PRAGMA table_info(customers)').all().map((c) => c.name);
        if (!cols.includes('active'))
            db.exec('ALTER TABLE customers ADD COLUMN active INTEGER NOT NULL DEFAULT 1');
        db.exec('CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(name); CREATE INDEX IF NOT EXISTS idx_customers_document ON customers(document);');
        db.pragma('user_version = 3');
    }
    if (db.pragma('user_version', { simple: true }) < 4) {
        db.exec(`
      CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT, number INTEGER NOT NULL UNIQUE,
        customer_id INTEGER REFERENCES customers(id), customer_name TEXT NOT NULL, customer_phone TEXT NOT NULL,
        order_type TEXT NOT NULL CHECK(order_type IN ('domicilio','recoger')),
        address TEXT, status TEXT NOT NULL DEFAULT 'pendiente'
          CHECK(status IN ('pendiente','confirmado','preparando','listo','entregado','cancelado')),
        subtotal INTEGER NOT NULL, total INTEGER NOT NULL, note TEXT, user_id INTEGER NOT NULL REFERENCES users(id),
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS order_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        product_id INTEGER NOT NULL REFERENCES products(id), name TEXT NOT NULL, unit_price INTEGER NOT NULL,
        quantity REAL NOT NULL, line_total INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at);
      CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
      CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
    `);
        db.pragma('user_version = 4');
    }
    if (db.pragma('user_version', { simple: true }) < 5) {
        const cols = db.prepare('PRAGMA table_info(orders)').all().map((c) => c.name);
        if (!cols.includes('source'))
            db.exec("ALTER TABLE orders ADD COLUMN source TEXT NOT NULL DEFAULT 'manual'");
        if (!cols.includes('external_id'))
            db.exec('ALTER TABLE orders ADD COLUMN external_id TEXT');
        db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_external_id ON orders(external_id) WHERE external_id IS NOT NULL;');
        db.pragma('user_version = 5');
    }
    if (db.pragma('user_version', { simple: true }) < 6) {
        db.prepare("UPDATE settings SET value = 'El Imperio Chino' WHERE key = 'business_name' AND value = 'Tito''s Express'").run();
        db.pragma('user_version = 6');
    }
}
function seed(db) {
    const now = new Date().toISOString();
    db.prepare("INSERT OR IGNORE INTO users (username,full_name,password_hash,role,active,created_at) VALUES (?,'Administrador',?,'admin',1,?)")
        .run('admin', bcrypt.hashSync('admin123', 10), now);
    db.prepare('INSERT OR IGNORE INTO categories (name) VALUES (?)').run('General');
    const defaults = {
        business_name: 'El Imperio Chino', nit: '', address: '', phone: '', city: '', invoice_prefix: 'TE',
        invoice_next: '1', tax_percent: '0', invoice_footer: 'Gracias por su compra. Comprobante interno.',
        invoice_format: 'ticket', sede_name: 'Sede principal',
    };
    const insert = db.prepare('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO NOTHING');
    for (const [key, value] of Object.entries(defaults))
        insert.run(key, value);
}
//# sourceMappingURL=schema.js.map