
import { CapacitorSQLite, SQLiteConnection, SQLiteDBConnection } from '@capacitor-community/sqlite';
import { Device } from '@capacitor/device';

export function sanitizeSqliteParam(val: any): any {
  if (val === undefined || val === null) {
    return null;
  }
  if (typeof val === 'number') {
    return isNaN(val) ? 0 : val;
  }
  if (typeof val === 'boolean') {
    return val ? 1 : 0;
  }
  if (typeof val === 'string') {
    return val;
  }
  if (val instanceof Date) {
    return val.toISOString();
  }
  if (typeof val === 'object') {
    if (typeof val.toDate === 'function') {
      try {
        return val.toDate().toISOString();
      } catch (e) {}
    }
    if (typeof val.seconds === 'number') {
      try {
        return new Date(val.seconds * 1000).toISOString();
      } catch (e) {}
    }
    try {
      return JSON.stringify(val);
    } catch (e) {
      return String(val);
    }
  }
  return String(val);
}

class LocalDatabase {
  private sqlite: SQLiteConnection | null = null;
  private db: SQLiteDBConnection | null = null;
  private observers: Map<string, Set<(data: any[]) => void>> = new Map();
  private initializingPromise: Promise<void> | null = null;
  private queue: Promise<any> = Promise.resolve();
  private columnCache: Map<string, string[]> = new Map();
  private tableCache: Map<string, any[]> = new Map();
  private inFlightFetches: Map<string, Promise<any[]>> = new Map();
  private isWebPlatform: boolean | null = null;
  private saveToStoreTimer: any = null;
  private extraMigrationsApplied = false;

  private async ensureExtraColumns(): Promise<void> {
    if (!this.db || this.extraMigrationsApplied) return;
    this.extraMigrationsApplied = true;
    const statements = [
      'ALTER TABLE invoices ADD COLUMN isCancelled INTEGER DEFAULT 0',
      'ALTER TABLE invoice_items ADD COLUMN partId TEXT',
      'ALTER TABLE invoice_items ADD COLUMN name TEXT',
      'ALTER TABLE invoice_items ADD COLUMN isPurchase INTEGER DEFAULT 0',
      'ALTER TABLE invoice_items ADD COLUMN isCancelled INTEGER DEFAULT 0',
      'ALTER TABLE invoice_items ADD COLUMN partsUsed TEXT',
      'ALTER TABLE invoice_items ADD COLUMN hasNoParts INTEGER DEFAULT 1',
      'ALTER TABLE invoice_items ADD COLUMN sparePartsCost REAL DEFAULT 0',
      'ALTER TABLE invoice_items ADD COLUMN isReturnPending INTEGER DEFAULT 0',
      'ALTER TABLE invoice_items ADD COLUMN isWarrantyReturn INTEGER DEFAULT 0',
      'ALTER TABLE invoice_items ADD COLUMN returnLinkStatus TEXT DEFAULT "none"',
      'ALTER TABLE invoice_items ADD COLUMN previousInvoiceNumber TEXT',
      'ALTER TABLE invoice_items ADD COLUMN linkedOldInvoiceId TEXT',
      'ALTER TABLE invoice_items ADD COLUMN linkedOldInvoiceNumber TEXT',
      'ALTER TABLE invoice_items ADD COLUMN linkedOldItemId TEXT',
      'ALTER TABLE invoice_items ADD COLUMN linkedOldCost REAL DEFAULT 0',
      'ALTER TABLE invoice_items ADD COLUMN linkedOldUnitCost REAL DEFAULT 0',
      'ALTER TABLE invoice_items ADD COLUMN linkedOldPartsUsed TEXT',
      'ALTER TABLE invoice_items ADD COLUMN linkedOldEngineerReport TEXT',
      'ALTER TABLE invoice_items ADD COLUMN linkedOldTechnician TEXT',
      'ALTER TABLE invoice_items ADD COLUMN returnOldSettledZeroed INTEGER DEFAULT 0',
      'ALTER TABLE invoice_items ADD COLUMN returnDeductedAmount REAL DEFAULT 0',
      'ALTER TABLE invoice_items ADD COLUMN returnDeductedByReturnInvoice TEXT',
      'ALTER TABLE shop_parts_inventory ADD COLUMN usedQuantity INTEGER DEFAULT 0'
    ];
    for (const stmt of statements) {
      try {
        await this.db.run(stmt);
      } catch (err) {}
    }
    this.columnCache.clear();
  }

  private invalidateCacheFromSql(sql: string): void {
    const trimmed = sql.trim();
    if (!trimmed) return;
    // Ignore read-only pragmas or table creation DDL
    if (/^(?:SELECT|PRAGMA|CREATE\s+(?:TABLE|INDEX))/i.test(trimmed)) return;
    const match = trimmed.match(/^(?:INSERT\s+(?:OR\s+\w+\s+)?INTO|REPLACE\s+INTO|UPDATE(?:\s+OR\s+\w+)?|DELETE\s+FROM|DROP\s+TABLE(?:\s+IF\s+EXISTS)?|ALTER\s+TABLE)\s+[`"\[]?([a-zA-Z0-9_]+)[`"\]]?/i);
    if (match && match[1]) {
      this.tableCache.delete(match[1]);
      this.inFlightFetches.delete(match[1]);
    } else {
      // Multi-statement or unknown write SQL: safely clear entire cache
      this.tableCache.clear();
      this.inFlightFetches.clear();
    }
  }

  private scheduleSaveToStore(): void {
    if (this.saveToStoreTimer) clearTimeout(this.saveToStoreTimer);
    this.saveToStoreTimer = setTimeout(async () => {
      try {
        await this.getSqlite().saveToStore('snd_system');
      } catch (err) {
        console.warn('Failed to save sqlite to store:', err);
      }
    }, 400);
  }

  async flushSaveToStore(): Promise<void> {
    if (this.saveToStoreTimer) {
      clearTimeout(this.saveToStoreTimer);
      this.saveToStoreTimer = null;
    }
    if (this.isWebPlatform === null) {
      const info = await Device.getInfo().catch(() => ({ platform: 'web' }));
      this.isWebPlatform = info.platform === 'web';
    }
    if (this.isWebPlatform) {
      try {
        await this.getSqlite().saveToStore('snd_system');
      } catch (err) {
        console.warn('Failed to flush sqlite to store:', err);
      }
    }
  }

  private async enqueue<T>(operation: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue = this.queue.then(async () => {
        try {
          const result = await operation();
          resolve(result);
        } catch (err) {
          reject(err);
        }
      });
    });
  }

  private getSqlite(): SQLiteConnection {
    if (!this.sqlite) {
      this.sqlite = new SQLiteConnection(CapacitorSQLite);
    }
    return this.sqlite;
  }

  async initialize(): Promise<void> {
    if (this.db) {
      try {
        const isOpen = await this.db.isDBOpen();
        if (isOpen.result) {
          await this.ensureExtraColumns();
          return;
        }
        await this.db.open();
        await this.ensureExtraColumns();
        return;
      } catch (err) {
        console.warn('Database connection check/open failed, resetting connection...', err);
        this.db = null;
      }
    }
    if (this.initializingPromise) return this.initializingPromise;

    this.initializingPromise = (async () => {
      const info = await Device.getInfo();
      const platform = info.platform;
      const sqlite = this.getSqlite();

    try {
      if (platform === 'web') {
        const waitForJeepSqlite = async () => {
          const check = () => document.querySelector('jeep-sqlite');
          if (check()) return;
          
          return new Promise<void>((resolve) => {
            const observer = new MutationObserver(() => {
              if (check()) {
                observer.disconnect();
                resolve();
              }
            });
            observer.observe(document.body, { childList: true, subtree: true });
            // Timeout after 2 seconds
            setTimeout(() => {
              observer.disconnect();
              resolve();
            }, 2000);
          });
        };

        await waitForJeepSqlite();
        await sqlite.initWebStore();
      }

      try {
        this.db = await sqlite.createConnection('snd_system', false, 'no-encryption', 1, false);
      } catch (connErr: any) {
        if (connErr?.message?.includes('already exists') || String(connErr).includes('already exists')) {
          try {
            this.db = await sqlite.retrieveConnection('snd_system', false);
          } catch (retrievalErr) {
            console.error('Failed to retrieve existing connection, attempting to close and retry', retrievalErr);
            try {
              await sqlite.closeConnection('snd_system', false);
            } catch (closeErr) {}
            this.db = await sqlite.createConnection('snd_system', false, 'no-encryption', 1, false);
          }
        } else {
          throw connErr;
        }
      }
      await this.db.open();
      
      // Schema Check for Users - drop if old schema
      try {
        await this.db.query("SELECT job_title_id FROM users LIMIT 1");
      } catch {
        await this.db.execute("DROP TABLE IF EXISTS users");
      }

      // Schema Check for Devices - drop if old schema
      try {
        await this.db.query("SELECT deviceType FROM user_devices LIMIT 1");
      } catch {
        await this.db.execute("DROP TABLE IF EXISTS user_devices");
      }

      // Create Tables
      await this.db.execute(`
        CREATE TABLE IF NOT EXISTS job_titles (
          id TEXT PRIMARY KEY,
          job_number INTEGER,
          title TEXT,
          notes TEXT
        );

        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          username TEXT UNIQUE,
          password TEXT,
          name TEXT,
          job_title_id TEXT,
          phone TEXT,
          email TEXT,
          account_status TEXT DEFAULT 'نشط',
          network_status TEXT DEFAULT 'غير متصل',
          linked_device_id TEXT,
          device_access_type TEXT DEFAULT 'عام',
          last_device_id TEXT,
          created_at TEXT,
          updated_at TEXT,
          last_login TEXT,
          last_logout TEXT,
          created_by_user_id TEXT,
          notes TEXT,
          role TEXT,
          isPrimary INTEGER,
          userNumber INTEGER,
          isActive INTEGER,
          permissions TEXT
        );

        CREATE TABLE IF NOT EXISTS settings (
          id TEXT PRIMARY KEY,
          data TEXT
        );

        CREATE TABLE IF NOT EXISTS company_details (
          id TEXT PRIMARY KEY,
          shopName TEXT,
          name TEXT,
          countryCode TEXT,
          phone1 TEXT,
          phone2 TEXT,
          landline TEXT,
          phone1Call INTEGER,
          phone1Whatsapp INTEGER,
          phone2Call INTEGER,
          phone2Whatsapp INTEGER,
          landlineCall INTEGER,
          landlineWhatsapp INTEGER,
          facebookUrl TEXT,
          mapUrl TEXT,
          email TEXT,
          liabilityCurrency TEXT,
          bio TEXT,
          logoUrl TEXT,
          logo TEXT,
          address TEXT,
          receiptNotes TEXT,
          managerName TEXT,
          commercialRecord TEXT,
          taxNumber TEXT,
          updatedAt TEXT,
          bankYerName TEXT,
          bankYerAccount TEXT,
          bankSarName TEXT,
          bankSarAccount TEXT,
          bankUsdName TEXT,
          bankUsdAccount TEXT,
          bankHolderName TEXT,
          fiscalYear TEXT,
          startDate TEXT
        );

        CREATE TABLE IF NOT EXISTS customers (
          id TEXT PRIMARY KEY,
          customerNumber INTEGER,
          name TEXT,
          phone1 TEXT,
          phone2 TEXT,
          companyName TEXT,
          email TEXT,
          liabilityCurrency TEXT,
          notes TEXT,
          hasWhatsapp INTEGER,
          createdAt TEXT,
          updatedAt TEXT
        );

        CREATE TABLE IF NOT EXISTS invoices (
          id TEXT PRIMARY KEY,
          invoiceNumber TEXT,
          customerId TEXT,
          customerName TEXT,
          currency TEXT,
          totalCost REAL,
          amountPaid REAL,
          discount REAL,
          tax REAL,
          status TEXT,
          invoiceType TEXT,
          type TEXT,
          templateType TEXT,
          isPurchase INTEGER DEFAULT 0,
          purchaseType TEXT,
          supplierId TEXT,
          supplierName TEXT,
          batchId TEXT,
          batchName TEXT,
          batchTotalCost REAL,
          createdAt TEXT,
          updatedAt TEXT,
          notes TEXT,
          cancelReason TEXT,
          isCancelled INTEGER DEFAULT 0,
          printCount INTEGER DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS invoice_items (
          id TEXT PRIMARY KEY,
          invoiceId TEXT,
          categoryId TEXT,
          deviceName TEXT,
          name TEXT,
          deviceType TEXT DEFAULT "عام",
          invoiceNumber TEXT,
          quantity INTEGER,
          faultType TEXT,
          deviceNotes TEXT,
          technicalNotes TEXT,
          cost REAL,
          status TEXT,
          subStatus TEXT,
          source TEXT,
          isPurchase INTEGER DEFAULT 0,
          isCancelled INTEGER DEFAULT 0,
          customerProblem TEXT,
          engineerReport TEXT,
          failureReason TEXT,
          unitCost REAL,
          isDisassemblyBatch INTEGER DEFAULT 0,
          batchId TEXT,
          batchName TEXT,
          batchTotalCost REAL,
          purchaseDate TEXT,
          partInventoryId TEXT,
          partId TEXT,
          deliveredAt TEXT,
          recipientName TEXT,
          createdBy TEXT,
          technician TEXT,
          createdAt TEXT,
          entryDate TEXT,
          updatedAt TEXT,
          updatedBy TEXT,
          customerId TEXT,
          customerName TEXT,
          hasNoParts INTEGER DEFAULT 1,
          partsUsed TEXT,
          sparePartsCost REAL DEFAULT 0,
          isReturnPending INTEGER DEFAULT 0,
          isWarrantyReturn INTEGER DEFAULT 0,
          returnLinkStatus TEXT DEFAULT 'none',
          previousInvoiceNumber TEXT,
          linkedOldInvoiceId TEXT,
          linkedOldInvoiceNumber TEXT,
          linkedOldItemId TEXT,
          linkedOldCost REAL DEFAULT 0,
          linkedOldUnitCost REAL DEFAULT 0,
          linkedOldPartsUsed TEXT,
          linkedOldEngineerReport TEXT,
          linkedOldTechnician TEXT,
          returnOldSettledZeroed INTEGER DEFAULT 0,
          returnDeductedAmount REAL DEFAULT 0,
          returnDeductedByReturnInvoice TEXT
        );

        CREATE TABLE IF NOT EXISTS vault_transactions (
          id TEXT PRIMARY KEY,
          linkedTxId TEXT,
          currency TEXT,
          amount REAL,
          customerName TEXT,
          invoiceNumber TEXT,
          invoiceId TEXT,
          userName TEXT,
          userNumber INTEGER,
          userId TEXT,
          timestamp TEXT,
          type TEXT,
          notes TEXT,
          updatedAt TEXT,
          voucherNumber INTEGER,
          transactionCategory TEXT,
          fundId TEXT,
          fundName TEXT,
          paymentMethod TEXT,
          customerId TEXT,
          status TEXT,
          isReversed INTEGER DEFAULT 0,
          isReversal INTEGER DEFAULT 0,
          reversalOf TEXT,
          paymentType INTEGER,
          liabilityCurrency TEXT,
          liabilityAmount REAL,
          receiptCurrency TEXT,
          receiptAmount REAL,
          statementNote TEXT,
          bankDetails TEXT,
          printCount INTEGER DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS maintenance_actions (
          id TEXT PRIMARY KEY,
          engineerName TEXT,
          actionDate TEXT,
          type TEXT,
          notes TEXT,
          updates TEXT, -- JSON string
          createdAt TEXT,
          updatedAt TEXT,
          userId TEXT,
          userName TEXT
        );

        CREATE TABLE IF NOT EXISTS inventory_items (
          id TEXT PRIMARY KEY,
          name TEXT,
          quantity INTEGER,
          minQuantity INTEGER,
          category TEXT,
          price REAL,
          updatedAt TEXT
        );

        CREATE TABLE IF NOT EXISTS device_categories (
          id TEXT PRIMARY KEY,
          name TEXT,
          createdAt TEXT,
          updatedAt TEXT
        );

        CREATE TABLE IF NOT EXISTS device_models (
          id TEXT PRIMARY KEY,
          categoryId TEXT,
          categoryName TEXT,
          name TEXT,
          createdAt TEXT,
          updatedAt TEXT
        );

        CREATE TABLE IF NOT EXISTS engineers (
          id TEXT PRIMARY KEY,
          name TEXT,
          updatedAt TEXT
        );

        CREATE TABLE IF NOT EXISTS approval_actions (
          id TEXT PRIMARY KEY,
          invoiceNumber TEXT,
          customerName TEXT,
          decision TEXT,
          date INTEGER,
          userId TEXT,
          userName TEXT,
          engineerName TEXT,
          actionDate INTEGER,
          type TEXT,
          updates TEXT,
          createdAt TEXT,
          updatedAt TEXT
        );

        CREATE TABLE IF NOT EXISTS fin_transaction_types (
          id TEXT PRIMARY KEY,
          name TEXT,
          type TEXT
        );

        CREATE TABLE IF NOT EXISTS user_devices (
          id TEXT PRIMARY KEY,
          deviceNumber INTEGER,
          serialImei TEXT,
          deviceName TEXT,
          deviceType TEXT DEFAULT "عام",
          linkedUserName TEXT,
          linkedUserId TEXT,
          status TEXT,
          networkStatus TEXT,
          createdAt TEXT,
          lastLogin TEXT,
          lastLogout TEXT,
          blockDate TEXT,
          createdByUserId TEXT,
          createdByUserName TEXT,
          notes TEXT,
          isFrozen INTEGER DEFAULT 0,
          updatedAt TEXT
        );

        CREATE TABLE IF NOT EXISTS fin_funds (
          id TEXT PRIMARY KEY,
          name TEXT,
          type TEXT,
          currency TEXT,
          description TEXT,
          status TEXT,
          balance REAL,
          bankAccount TEXT
        );

        CREATE TABLE IF NOT EXISTS fin_currencies (
          id TEXT PRIMARY KEY,
          name TEXT,
          symbol TEXT,
          decimals INTEGER,
          status TEXT
        );

        CREATE TABLE IF NOT EXISTS fin_payment_methods (
          id TEXT PRIMARY KEY,
          name TEXT,
          description TEXT,
          status TEXT
        );

        CREATE TABLE IF NOT EXISTS document_outputs (
          id TEXT PRIMARY KEY,
          document_id TEXT,
          document_number TEXT,
          document_name TEXT,
          output_type TEXT,
          output_datetime TEXT,
          user_id TEXT
        );

        CREATE TABLE IF NOT EXISTS saved_pdfs (
          id TEXT PRIMARY KEY,
          customerId TEXT,
          customerName TEXT,
          filename TEXT,
          createdAt TEXT,
          fileSize INTEGER,
          fileData TEXT
        );

        CREATE TABLE IF NOT EXISTS parts_catalog (
          id TEXT PRIMARY KEY,
          name TEXT,
          itemType TEXT DEFAULT 'accessory_part',
          category TEXT,
          groupId TEXT,
          groupName TEXT,
          orderIndex INTEGER DEFAULT 0,
          defaultCost REAL,
          defaultSalePrice REAL,
          notes TEXT,
          createdAt TEXT,
          updatedAt TEXT
        );

        CREATE TABLE IF NOT EXISTS shop_parts_inventory (
          id TEXT PRIMARY KEY,
          partId TEXT,
          name TEXT,
          itemType TEXT DEFAULT 'accessory_part',
          category TEXT,
          groupId TEXT,
          groupName TEXT,
          quantity INTEGER,
          usedQuantity INTEGER DEFAULT 0,
          unitCost REAL,
          salePrice REAL,
          isDisassemblyBatch INTEGER DEFAULT 0,
          batchId TEXT,
          batchName TEXT,
          batchTotalCost REAL,
          supplierName TEXT,
          purchaseInvoiceId TEXT,
          purchaseInvoiceNumber TEXT,
          currency TEXT,
          purchaseDate TEXT,
          createdAt TEXT,
          updatedAt TEXT
        );

        CREATE TABLE IF NOT EXISTS disassembly_batches (
          id TEXT PRIMARY KEY,
          batchNumber TEXT,
          batchName TEXT,
          supplierName TEXT,
          currency TEXT,
          totalBatchCost REAL,
          recoveredAmount REAL DEFAULT 0,
          isCostFullyRecovered INTEGER DEFAULT 0,
          itemsCount INTEGER DEFAULT 0,
          fundId TEXT,
          purchaseDate TEXT,
          notes TEXT,
          createdAt TEXT,
          updatedAt TEXT
        );

        CREATE TABLE IF NOT EXISTS electronic_part_groups (
          id TEXT PRIMARY KEY,
          name TEXT,
          orderIndex INTEGER DEFAULT 0,
          description TEXT,
          notes TEXT,
          createdAt TEXT,
          updatedAt TEXT
        );
      `);

      // Ensure user_devices table is created for existing databases
      try {
        await this.db.run(`
          CREATE TABLE IF NOT EXISTS user_devices (
            id TEXT PRIMARY KEY,
            deviceNumber INTEGER,
            serialImei TEXT,
            deviceName TEXT,
            deviceType TEXT DEFAULT "عام",
            linkedUserName TEXT,
            linkedUserId TEXT,
            status TEXT,
            networkStatus TEXT,
            createdAt TEXT,
            lastLogin TEXT,
            lastLogout TEXT,
            blockDate TEXT,
            createdByUserId TEXT,
            createdByUserName TEXT,
            notes TEXT,
            isFrozen INTEGER DEFAULT 0,
            updatedAt TEXT
          );
        `);
      } catch (err) {}

      // Ensure all user_devices columns exist on existing databases
      const devCols = [
        'deviceNumber INTEGER',
        'serialImei TEXT',
        'deviceName TEXT',
        'deviceType TEXT',
        'linkedUserName TEXT',
        'linkedUserId TEXT',
        'status TEXT',
        'networkStatus TEXT',
        'createdAt TEXT',
        'lastLogin TEXT',
        'lastLogout TEXT',
        'blockDate TEXT',
        'createdByUserId TEXT',
        'createdByUserName TEXT',
        'notes TEXT',
        'isFrozen INTEGER DEFAULT 0',
        'updatedAt TEXT'
      ];
      for (const col of devCols) {
        try {
          await this.db.run(`ALTER TABLE user_devices ADD COLUMN ${col}`);
        } catch (e) {}
      }

      // Ensure fin_funds columns exist
      try {
        await this.db.run(`ALTER TABLE fin_funds ADD COLUMN updatedAt TEXT`);
      } catch (e) {}

      // Ensure vault_transactions invoiceId exists
      try {
        await this.db.run(`ALTER TABLE vault_transactions ADD COLUMN invoiceId TEXT`);
      } catch (e) {}

      // Heal historical invoiceNumber mismatch for Shamshan transaction in local SQLite
      try {
        await this.db.run(`
          UPDATE vault_transactions 
          SET invoiceNumber = 'O-8', invoiceId = 'har667q9rq8' 
          WHERE (invoiceNumber = 'O-9' OR invoiceId = 'har667q9rq8') 
            AND customerId = 'suw12184gk'
        `);
        await this.db.run(`UPDATE invoice_items SET invoiceNumber = 'O-8' WHERE id = 'wyovvu7p0bc' OR (invoiceId = 'har667q9rq8' AND invoiceNumber = 'O-9')`);
        await this.db.run(`UPDATE invoice_items SET invoiceNumber = 'O-9' WHERE id = 'pgp68beu6id' OR (invoiceId = 'iyi9ymwm1m' AND invoiceNumber = 'O-10')`);
        await this.db.run(`
          UPDATE vault_transactions 
          SET invoiceNumber = '128', invoiceId = 'x3m3ys6yrv' 
          WHERE id = 'vtx-x3m3ys6yrv-musfylzg-uqar' OR (invoiceId = 'x3m3ys6yrv' AND invoiceNumber = '130')
        `);
        await this.db.run(`UPDATE invoice_items SET invoiceNumber = '128' WHERE id = '2gd56ly9ru7' OR (invoiceId = 'x3m3ys6yrv' AND invoiceNumber = '130')`);
      } catch (e) {}

      // Ensure document_outputs table is created for existing databases as well
      try {
        await this.db.run(`
          CREATE TABLE IF NOT EXISTS document_outputs (
            id TEXT PRIMARY KEY,
            document_id TEXT,
            document_number TEXT,
            document_name TEXT,
            output_type TEXT,
            output_datetime TEXT,
            user_id TEXT
          );
        `);
      } catch (err) {}

      // Ensure saved_pdfs table is created for existing databases as well
      try {
        await this.db.run(`
          CREATE TABLE IF NOT EXISTS saved_pdfs (
            id TEXT PRIMARY KEY,
            customerId TEXT,
            customerName TEXT,
            filename TEXT,
            createdAt TEXT,
            fileSize INTEGER,
            fileData TEXT
          );
        `);
      } catch (err) {}

      // Ensure outbox table is created for existing databases as well
      try {
        await this.db.run(`
          CREATE TABLE IF NOT EXISTS outbox (
            id TEXT PRIMARY KEY,
            tableName TEXT,
            recordId TEXT,
            action TEXT,
            payload TEXT,
            timestamp TEXT,
            status TEXT DEFAULT 'PENDING',
            retryCount INTEGER DEFAULT 0,
            transactionGroupId TEXT
          );
        `);
      } catch (err) {
        console.error('Failed to create outbox table', err);
      }

      // Ensure deleted_records tombstone table is created
      try {
        await this.db.run(`
          CREATE TABLE IF NOT EXISTS deleted_records (
            id TEXT PRIMARY KEY,
            tableName TEXT NOT NULL,
            recordId TEXT NOT NULL,
            recordNumber TEXT,
            deletedAt TEXT NOT NULL,
            deletedBy TEXT,
            reason TEXT
          );
        `);
        await this.db.run(`
          CREATE INDEX IF NOT EXISTS idx_del_rec_tbl_id ON deleted_records(tableName, recordId);
          CREATE INDEX IF NOT EXISTS idx_outbox_status_ts ON outbox(status, timestamp);
          CREATE INDEX IF NOT EXISTS idx_inv_items_inv_id ON invoice_items(invoiceId);
          CREATE INDEX IF NOT EXISTS idx_inv_items_inv_no ON invoice_items(invoiceNumber);
          CREATE INDEX IF NOT EXISTS idx_inv_items_status ON invoice_items(status);
          CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(status);
          CREATE INDEX IF NOT EXISTS idx_invoices_inv_no ON invoices(invoiceNumber);
          CREATE INDEX IF NOT EXISTS idx_vault_tx_inv_id ON vault_transactions(invoiceId);
          CREATE INDEX IF NOT EXISTS idx_vault_tx_inv_no ON vault_transactions(invoiceNumber);
          CREATE INDEX IF NOT EXISTS idx_vault_tx_fund_id ON vault_transactions(fundId);
        `);
      } catch (err) {
        console.error('Failed to create deleted_records table', err);
      }

      // Ensure financial tables are created for existing databases
      try {
        await this.db.run(`
          CREATE TABLE IF NOT EXISTS fin_transaction_types (
            id TEXT PRIMARY KEY,
            name TEXT,
            type TEXT
          );
        `);
      } catch (err) {}
      
      try {
        await this.db.run(`
          CREATE TABLE IF NOT EXISTS fin_funds (
            id TEXT PRIMARY KEY,
            name TEXT,
            type TEXT,
            currency TEXT,
            description TEXT,
            status TEXT,
            balance REAL,
            bankAccount TEXT
          );
        `);
      } catch (err) {}
      
      try {
        await this.db.run(`
          CREATE TABLE IF NOT EXISTS fin_currencies (
            id TEXT PRIMARY KEY,
            name TEXT,
            symbol TEXT,
            decimals INTEGER,
            status TEXT
          );
        `);
      } catch (err) {}
      
      try {
        await this.db.run(`
          CREATE TABLE IF NOT EXISTS fin_payment_methods (
            id TEXT PRIMARY KEY,
            name TEXT,
            description TEXT,
            status TEXT
          );
        `);
      } catch (err) {}

      try {
        await this.db.run(`
          CREATE TABLE IF NOT EXISTS parts_catalog (
            id TEXT PRIMARY KEY,
            name TEXT,
            category TEXT,
            defaultCost REAL,
            defaultSalePrice REAL,
            notes TEXT,
            createdAt TEXT,
            updatedAt TEXT
          );
        `);
      } catch (err) {}

      try {
        await this.db.run(`
          CREATE TABLE IF NOT EXISTS shop_parts_inventory (
            id TEXT PRIMARY KEY,
            partId TEXT,
            name TEXT,
            category TEXT,
            quantity INTEGER,
            unitCost REAL,
            salePrice REAL,
            isDisassemblyBatch INTEGER DEFAULT 0,
            batchId TEXT,
            batchName TEXT,
            batchTotalCost REAL,
            supplierName TEXT,
            purchaseInvoiceNumber TEXT,
            currency TEXT,
            purchaseDate TEXT,
            createdAt TEXT,
            updatedAt TEXT
          );
        `);
      } catch (err) {}

      try {
        await this.db.run(`
          CREATE TABLE IF NOT EXISTS disassembly_batches (
            id TEXT PRIMARY KEY,
            batchNumber TEXT,
            batchName TEXT,
            supplierName TEXT,
            currency TEXT,
            totalBatchCost REAL,
            recoveredAmount REAL DEFAULT 0,
            isCostFullyRecovered INTEGER DEFAULT 0,
            itemsCount INTEGER DEFAULT 0,
            fundId TEXT,
            purchaseDate TEXT,
            notes TEXT,
            createdAt TEXT,
            updatedAt TEXT
          );
        `);
      } catch (err) {}

      // Ensure electronic_part_groups table is created for existing databases
      try {
        await this.db.run(`
          CREATE TABLE IF NOT EXISTS electronic_part_groups (
            id TEXT PRIMARY KEY,
            name TEXT,
            orderIndex INTEGER DEFAULT 0,
            description TEXT,
            notes TEXT,
            createdAt TEXT,
            updatedAt TEXT
          );
        `);
      } catch (err) {}

      try {
        await this.db.run(`ALTER TABLE electronic_part_groups ADD COLUMN description TEXT`);
      } catch (e) {}

      // Ensure parts_catalog columns exist for electronic parts
      const partCatalogCols = [
        'itemType TEXT DEFAULT "accessory_part"',
        'groupId TEXT',
        'groupName TEXT',
        'orderIndex INTEGER DEFAULT 0'
      ];
      for (const col of partCatalogCols) {
        try {
          await this.db.run(`ALTER TABLE parts_catalog ADD COLUMN ${col}`);
        } catch (e) {}
      }

      // Ensure shop_parts_inventory columns exist for electronic parts
      const shopPartsCols = [
        'itemType TEXT DEFAULT "accessory_part"',
        'groupId TEXT',
        'groupName TEXT',
        'usedQuantity INTEGER DEFAULT 0'
      ];
      for (const col of shopPartsCols) {
        try {
          await this.db.run(`ALTER TABLE shop_parts_inventory ADD COLUMN ${col}`);
        } catch (e) {}
      }

      // Attempt to add extra financial columns to existing vault_transactions table if needed
      try {
        await this.db.run('ALTER TABLE vault_transactions ADD COLUMN voucherNumber INTEGER');
      } catch (err) {}
      try {
        await this.db.run('ALTER TABLE vault_transactions ADD COLUMN transactionCategory TEXT');
      } catch (err) {}
      try {
        await this.db.run('ALTER TABLE vault_transactions ADD COLUMN fundId TEXT');
      } catch (err) {}
      try {
        await this.db.run('ALTER TABLE vault_transactions ADD COLUMN fundName TEXT');
      } catch (err) {}
      try {
        await this.db.run('ALTER TABLE vault_transactions ADD COLUMN paymentMethod TEXT');
      } catch (err) {}
      try {
        await this.db.run('ALTER TABLE vault_transactions ADD COLUMN customerId TEXT');
      } catch (err) {}
      try {
        await this.db.run('ALTER TABLE vault_transactions ADD COLUMN status TEXT');
      } catch (err) {}

      // Repair any existing disbursement transactions to ensure they display in Vault funds correctly
      try {
        await this.db.run("UPDATE vault_transactions SET type = 'payment' WHERE type = 'disbursement'");
        await this.db.run("UPDATE vault_transactions SET amount = -ABS(amount) WHERE (type = 'payment' OR transactionCategory = 'مشتريات قطع وملحقات') AND amount > 0");
      } catch (err) {}

      // Attempt to add bank details columns to existing company_details table if needed
      try { await this.db.run('ALTER TABLE company_details ADD COLUMN countryCode TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE company_details ADD COLUMN bankYerName TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE company_details ADD COLUMN bankYerAccount TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE company_details ADD COLUMN bankSarName TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE company_details ADD COLUMN bankSarAccount TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE company_details ADD COLUMN bankUsdName TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE company_details ADD COLUMN bankUsdAccount TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE company_details ADD COLUMN bankHolderName TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE company_details ADD COLUMN liabilityCurrency TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE company_details ADD COLUMN updatedAt TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE company_details ADD COLUMN fiscalYear TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE company_details ADD COLUMN startDate TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE company_details ADD COLUMN name TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE company_details ADD COLUMN logo TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE company_details ADD COLUMN receiptNotes TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE company_details ADD COLUMN managerName TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE company_details ADD COLUMN commercialRecord TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE company_details ADD COLUMN taxNumber TEXT'); } catch (err) {}

      // Attempt to add notes column to existing invoices table if needed
      try {
        await this.db.run('ALTER TABLE invoices ADD COLUMN notes TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add discount column to existing invoices table if needed
      try {
        await this.db.run('ALTER TABLE invoices ADD COLUMN discount REAL');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add tax column to existing invoices table if needed
      try {
        await this.db.run('ALTER TABLE invoices ADD COLUMN tax REAL');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add cancelReason column to existing invoices table if needed
      try {
        await this.db.run('ALTER TABLE invoices ADD COLUMN cancelReason TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Add invoiceType and purchase fields to existing invoices table if needed
      try { await this.db.run('ALTER TABLE invoices ADD COLUMN invoiceType TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoices ADD COLUMN type TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoices ADD COLUMN templateType TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoices ADD COLUMN isPurchase INTEGER DEFAULT 0'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoices ADD COLUMN purchaseType TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoices ADD COLUMN supplierId TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoices ADD COLUMN supplierName TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoices ADD COLUMN batchId TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoices ADD COLUMN batchName TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoices ADD COLUMN batchTotalCost REAL'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoices ADD COLUMN isCancelled INTEGER DEFAULT 0'); } catch (err) {}

      // Add batch and purchase fields to existing invoice_items table if needed
      try { await this.db.run('ALTER TABLE invoice_items ADD COLUMN isDisassemblyBatch INTEGER DEFAULT 0'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoice_items ADD COLUMN batchId TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoice_items ADD COLUMN batchName TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoice_items ADD COLUMN batchTotalCost REAL'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoice_items ADD COLUMN purchaseDate TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoice_items ADD COLUMN partInventoryId TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoice_items ADD COLUMN partId TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoice_items ADD COLUMN name TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoice_items ADD COLUMN isPurchase INTEGER DEFAULT 0'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoice_items ADD COLUMN isCancelled INTEGER DEFAULT 0'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoice_items ADD COLUMN hasNoParts INTEGER DEFAULT 1'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoice_items ADD COLUMN partsUsed TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoice_items ADD COLUMN sparePartsCost REAL DEFAULT 0'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoice_items ADD COLUMN isReturnPending INTEGER DEFAULT 0'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoice_items ADD COLUMN isWarrantyReturn INTEGER DEFAULT 0'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoice_items ADD COLUMN returnLinkStatus TEXT DEFAULT "none"'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoice_items ADD COLUMN previousInvoiceNumber TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoice_items ADD COLUMN linkedOldInvoiceId TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoice_items ADD COLUMN linkedOldInvoiceNumber TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoice_items ADD COLUMN linkedOldItemId TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoice_items ADD COLUMN linkedOldCost REAL DEFAULT 0'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoice_items ADD COLUMN linkedOldUnitCost REAL DEFAULT 0'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoice_items ADD COLUMN linkedOldPartsUsed TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoice_items ADD COLUMN linkedOldEngineerReport TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoice_items ADD COLUMN linkedOldTechnician TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoice_items ADD COLUMN returnOldSettledZeroed INTEGER DEFAULT 0'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoice_items ADD COLUMN returnDeductedAmount REAL DEFAULT 0'); } catch (err) {}
      try { await this.db.run('ALTER TABLE invoice_items ADD COLUMN returnDeductedByReturnInvoice TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE shop_parts_inventory ADD COLUMN purchaseInvoiceId TEXT'); } catch (err) {}
      try { await this.db.run('ALTER TABLE shop_parts_inventory ADD COLUMN purchaseInvoiceNumber TEXT'); } catch (err) {}

      // Attempt to add categoryName column to existing device_models table if needed
      try {
        await this.db.run('ALTER TABLE device_models ADD COLUMN categoryName TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add customerId column to existing invoice_items table if needed
      try {
        await this.db.run('ALTER TABLE invoice_items ADD COLUMN customerId TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add customerName column to existing invoice_items table if needed
      try {
        await this.db.run('ALTER TABLE invoice_items ADD COLUMN customerName TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add createdAt column to existing invoice_items table if needed
      try {
        await this.db.run('ALTER TABLE invoice_items ADD COLUMN createdAt TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add entryDate column to existing invoice_items table if needed
      try {
        await this.db.run('ALTER TABLE invoice_items ADD COLUMN entryDate TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }
      
      // Attempt to add categoryId column to existing invoice_items table if needed
      try {
        await this.db.run('ALTER TABLE invoice_items ADD COLUMN categoryId TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add deviceName column to existing invoice_items table if needed
      try {
        await this.db.run('ALTER TABLE invoice_items ADD COLUMN deviceName TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add deviceNotes column to existing invoice_items table if needed
      try {
        await this.db.run('ALTER TABLE invoice_items ADD COLUMN deviceNotes TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add permissions column to existing users table if needed
      try {
        await this.db.run('ALTER TABLE users ADD COLUMN permissions TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add isActive column to existing users table if needed
      try {
        await this.db.run('ALTER TABLE users ADD COLUMN isActive INTEGER');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add type column to existing maintenance_actions table if needed
      try {
        await this.db.run('ALTER TABLE maintenance_actions ADD COLUMN type TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add updatedAt column to existing maintenance_actions table if needed
      try {
        await this.db.run('ALTER TABLE maintenance_actions ADD COLUMN updatedAt TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add updatedAt column to existing inventory_items table if needed
      try {
        await this.db.run('ALTER TABLE inventory_items ADD COLUMN updatedAt TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add updatedAt column to existing engineers table if needed
      try {
        await this.db.run('ALTER TABLE engineers ADD COLUMN updatedAt TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add updatedAt column to existing customers table if needed
      try {
        await this.db.run('ALTER TABLE customers ADD COLUMN updatedAt TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add companyName column to existing customers table if needed
      try {
        await this.db.run('ALTER TABLE customers ADD COLUMN companyName TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add email column to existing customers table if needed
      try {
        await this.db.run('ALTER TABLE customers ADD COLUMN email TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add notes column to existing customers table if needed
      try {
        await this.db.run('ALTER TABLE customers ADD COLUMN notes TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      try {
        await this.db.run('ALTER TABLE customers ADD COLUMN hasWhatsapp INTEGER');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add liabilityCurrency column to existing customers table if needed
      try {
        await this.db.run('ALTER TABLE customers ADD COLUMN liabilityCurrency TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add customerNumber column to existing customers table if needed
      try {
        await this.db.run('ALTER TABLE customers ADD COLUMN customerNumber INTEGER');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add linkedTxId column to existing vault_transactions table if needed
      try {
        await this.db.run('ALTER TABLE vault_transactions ADD COLUMN linkedTxId TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add updatedAt column to existing invoice_items table if needed
      try {
        await this.db.run('ALTER TABLE invoice_items ADD COLUMN updatedAt TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add updatedBy column to existing invoice_items table if needed
      try {
        await this.db.run('ALTER TABLE invoice_items ADD COLUMN updatedBy TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add subStatus column to existing invoice_items table if needed
      try {
        await this.db.run('ALTER TABLE invoice_items ADD COLUMN subStatus TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add source column to existing invoice_items table if needed
      try {
        await this.db.run('ALTER TABLE invoice_items ADD COLUMN source TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }
      
      // Attempt to add updatedAt column to existing vault_transactions table if needed
      try {
        await this.db.run('ALTER TABLE vault_transactions ADD COLUMN updatedAt TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add isReversed column to existing vault_transactions table if needed
      try {
        await this.db.run('ALTER TABLE vault_transactions ADD COLUMN isReversed INTEGER DEFAULT 0');
      } catch (err) {}

      // Attempt to add isReversal column to existing vault_transactions table if needed
      try {
        await this.db.run('ALTER TABLE vault_transactions ADD COLUMN isReversal INTEGER DEFAULT 0');
      } catch (err) {}

      // Attempt to add reversalOf column to existing vault_transactions table if needed
      try {
        await this.db.run('ALTER TABLE vault_transactions ADD COLUMN reversalOf TEXT');
      } catch (err) {}

      // Attempt to add paymentType column to existing vault_transactions table if needed
      try {
        await this.db.run('ALTER TABLE vault_transactions ADD COLUMN paymentType INTEGER');
      } catch (err) {}

      // Attempt to add liabilityCurrency column to existing vault_transactions table if needed
      try {
        await this.db.run('ALTER TABLE vault_transactions ADD COLUMN liabilityCurrency TEXT');
      } catch (err) {}

      // Attempt to add liabilityAmount column to existing vault_transactions table if needed
      try {
        await this.db.run('ALTER TABLE vault_transactions ADD COLUMN liabilityAmount REAL');
      } catch (err) {}

      // Attempt to add receiptCurrency column to existing vault_transactions table if needed
      try {
        await this.db.run('ALTER TABLE vault_transactions ADD COLUMN receiptCurrency TEXT');
      } catch (err) {}

      // Attempt to add receiptAmount column to existing vault_transactions table if needed
      try {
        await this.db.run('ALTER TABLE vault_transactions ADD COLUMN receiptAmount REAL');
      } catch (err) {}

      // Attempt to add bankDetails column to existing vault_transactions table if needed
      try {
        await this.db.run('ALTER TABLE vault_transactions ADD COLUMN bankDetails TEXT');
      } catch (err) {}

      // Attempt to add updatedAt column to existing device_categories table if needed
      try {
        await this.db.run('ALTER TABLE device_categories ADD COLUMN updatedAt TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add bankAccount column to existing fin_funds table if needed
      try {
        await this.db.run('ALTER TABLE fin_funds ADD COLUMN bankAccount TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add engineerName column to existing approval_actions table if needed
      try {
        await this.db.run('ALTER TABLE approval_actions ADD COLUMN engineerName TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add actionDate column to existing approval_actions table if needed
      try {
        await this.db.run('ALTER TABLE approval_actions ADD COLUMN actionDate INTEGER');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add type column to existing approval_actions table if needed
      try {
        await this.db.run('ALTER TABLE approval_actions ADD COLUMN type TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add updates column to existing approval_actions table if needed
      try {
        await this.db.run('ALTER TABLE approval_actions ADD COLUMN updates TEXT');
      } catch (err) {
        // Column probably already exists, which is fine
      }

      // Attempt to add printCount column to existing invoices table if needed
      try {
        await this.db.run('ALTER TABLE invoices ADD COLUMN printCount INTEGER DEFAULT 0');
      } catch (err) {
        // Column probably already exists
      }

      try {
        await this.db.run('ALTER TABLE vault_transactions ADD COLUMN statementNote TEXT');
      } catch (err) {
        // console.warn("Column statementNote might already exist", err);
      }

      try {
        await this.db.run('ALTER TABLE vault_transactions ADD COLUMN printCount INTEGER DEFAULT 0');
      } catch (err) {
        // Column probably already exists
      }

      try {
        await this.db.run('ALTER TABLE document_outputs ADD COLUMN document_name TEXT');
      } catch (err) {
        // Column probably already exists
      }


      // One-time factory reset requested by user
      if (localStorage.getItem('snd_wipe_v1') !== 'done') {
        console.log('Executing one-time factory reset...');
        const tablesToClear = [
          'invoices', 'invoice_items', 'customers', 'maintenance_actions', 
          'approval_actions', 'engineers', 'vault_transactions', 
          'inventory_items', 'device_categories', 'device_models',
          'company_details', 'settings', 'document_outputs',
          'fin_transaction_types', 'fin_funds', 'fin_currencies',
          'fin_payment_methods', 'parts_catalog', 'shop_parts_inventory',
          'disassembly_batches', 'electronic_part_groups'
        ];
        for (const table of tablesToClear) {
          try {
            await this.db.run(`DELETE FROM ${table}`);
          } catch (e) {
            console.error(`Error clearing table ${table}`, e);
          }
        }
        localStorage.setItem('snd_wipe_v1', 'done');
        localStorage.setItem('snd_db_seeded', 'true');
        localStorage.removeItem('snd_settings');
        localStorage.removeItem('snd_country_code');
        sessionStorage.removeItem('alertsClosed');
        console.log('Factory reset completed.');
      }

      // Seed default admin if empty
      const users = await this.db.query('SELECT * FROM users WHERE username = ?', ['admin']);
      if (users.values && users.values.length === 0) {
        await this.db.run('INSERT INTO users (id, username, password, name, role, isPrimary, userNumber, isActive) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', 
          ['primary-admin', 'admin', 'admin', 'المدير العام', 'admin', 1, 100, 1]);
      }

      // Seed accounting defaults: Currencies
      const currs = await this.db.query('SELECT * FROM fin_currencies');
      if (currs.values && currs.values.length === 0) {
        await this.db.run('INSERT INTO fin_currencies (id, name, symbol, decimals, status) VALUES (?, ?, ?, ?, ?)',
          ['USD', 'دولار', '$', 2, 'active']);
        await this.db.run('INSERT INTO fin_currencies (id, name, symbol, decimals, status) VALUES (?, ?, ?, ?, ?)',
          ['YER', 'ريال يمني', 'ر.ي', 0, 'active']);
        await this.db.run('INSERT INTO fin_currencies (id, name, symbol, decimals, status) VALUES (?, ?, ?, ?, ?)',
          ['SAR', 'ريال سعودي', 'ر.س', 0, 'active']);
      }

      // Seed accounting defaults: Funds
      const fundsTable = await this.db.query('SELECT * FROM fin_funds');
      if (fundsTable.values && fundsTable.values.length === 0) {
        await this.db.run('INSERT INTO fin_funds (id, name, type, currency, description, status, balance) VALUES (?, ?, ?, ?, ?, ?, ?)',
          ['fund-1', 'صندوق الدولار الرئيسي', 'cash', 'دولار', 'الصندوق الرئيسي للعملات الأجنبية بالدولار', 'active', 0.0]);
        await this.db.run('INSERT INTO fin_funds (id, name, type, currency, description, status, balance) VALUES (?, ?, ?, ?, ?, ?, ?)',
          ['fund-2', 'صندوق الريال اليمني', 'cash', 'ريال يمني', 'الصندوق الرئيسي للعملة المحلية بالريال اليمني', 'active', 0.0]);
        await this.db.run('INSERT INTO fin_funds (id, name, type, currency, description, status, balance) VALUES (?, ?, ?, ?, ?, ?, ?)',
          ['fund-3', 'صندوق الريال السعودي', 'cash', 'ريال سعودي', 'صندوق احتياطي بالريال السعودي', 'active', 0.0]);
      }

      // Seed accounting defaults: Payment Methods
      const payMethods = await this.db.query('SELECT * FROM fin_payment_methods');
      if (payMethods.values && payMethods.values.length === 0) {
        await this.db.run('INSERT INTO fin_payment_methods (id, name, description, status) VALUES (?, ?, ?, ?)',
          ['pay-cash', 'نقداً', 'الدفع نقداً التلقائي', 'active']);
        await this.db.run('INSERT INTO fin_payment_methods (id, name, description, status) VALUES (?, ?, ?, ?)',
          ['pay-bank', 'إيداع بنكي', 'الإيداع بنكي التلقائي', 'active']);
      }

      // Seed accounting defaults: Transaction Types with deterministic IDs
      const txTypes = await this.db.query('SELECT * FROM fin_transaction_types');
      if (txTypes.values && txTypes.values.length === 0) {
        const defaultReceipts = [
          { id: 'rec-advance', name: 'دفعة تحت الحساب' },
          { id: 'rec-software', name: 'خدمات برمجية' },
          { id: 'rec-parts-sale', name: 'بيع قطع غيار' },
          { id: 'rec-other-rev', name: 'ايرادات أخرى' }
        ];
        for (const item of defaultReceipts) {
          await this.db.run('INSERT INTO fin_transaction_types (id, name, type) VALUES (?, ?, ?)',
            [item.id, item.name, 'receipt']);
        }
        const defaultPayments = [
          { id: 'pay-salary', name: 'راتب موظف' },
          { id: 'pay-parts', name: 'شراء قطع غيار' },
          { id: 'pay-tools', name: 'شراء معدات صيانه' },
          { id: 'pay-operating', name: 'مصاريف تشغيل' },
          { id: 'pay-transport', name: 'مصاريف نقل' },
          { id: 'pay-electricity', name: 'مصاريف كهرباء' },
          { id: 'pay-internet', name: 'مصاريف إنترنت' },
          { id: 'pay-hospitality', name: 'مصاريف ضيافة' },
          { id: 'pay-other-exp', name: 'مصروفات أخرى' }
        ];
        for (const item of defaultPayments) {
          await this.db.run('INSERT INTO fin_transaction_types (id, name, type) VALUES (?, ?, ?)',
            [item.id, item.name, 'payment']);
        }
      }

      // Automatically remove duplicate financial transaction types if any were accumulated
      try {
        await this.db.run(`
          DELETE FROM fin_transaction_types 
          WHERE id NOT IN (
            SELECT MIN(id) 
            FROM fin_transaction_types 
            GROUP BY TRIM(name), type
          )
        `);
      } catch (dedupErr) {
        console.warn("Deduplication error for fin_transaction_types:", dedupErr);
      }

      // Seed company details if empty
      try {
        const mainComp = await this.db.query("SELECT * FROM company_details WHERE id = 'main_details'");
        if (mainComp.values && mainComp.values.length > 0) {
          // Clean up legacy 'default-company' record to avoid duplicate or stale config
          await this.db.run("DELETE FROM company_details WHERE id = 'default-company'");
          // If the record is still the default placeholder, ensure updatedAt is zero/1970 so cloud version always overrides it
          const first = mainComp.values[0];
          if (first && (first.shopName === 'اسم المؤسسة / المركز' || !first.shopName)) {
            await this.db.run("UPDATE company_details SET updatedAt = '1970-01-01T00:00:00.000Z' WHERE id = 'main_details'");
          }
        } else {
          const company = await this.db.query('SELECT * FROM company_details');
          if (company.values && company.values.length === 0) {
            await this.db.run(`
              INSERT INTO company_details (
                id, shopName, name, phone1, phone2, landline, 
                phone1Call, phone1Whatsapp, phone2Call, phone2Whatsapp, landlineCall, landlineWhatsapp, 
                facebookUrl, mapUrl, email, bio, logoUrl, address, updatedAt,
                bankYerName, bankYerAccount, bankSarName, bankSarAccount, bankUsdName, bankUsdAccount, bankHolderName, liabilityCurrency
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [
              'main_details', 'اسم المؤسسة / المركز', 'اسم المؤسسة / المركز', '', '', '',
              1, 1, 1, 1, 1, 0,
              '', '', '', '', '', '', '1970-01-01T00:00:00.000Z',
              '', '', '', '', '', '', '', 'USD'
            ]);
          } else {
            // Migrate any existing 'default-company' row to 'main_details'
            await this.db.run("UPDATE company_details SET id = 'main_details' WHERE id = 'default-company'");
          }
        }
      } catch (cErr) {
        console.warn("Company details initialization error:", cErr);
      }

      // ----------------------------------------------------
      // No dummy data seeding. The system starts completely clean.
      // ----------------------------------------------------

      if (platform === 'web') {
        await sqlite.saveToStore('snd_system');
      }

    } catch (err) {
      console.error('SQLite initialization failed', err);
      this.db = null;
      this.initializingPromise = null;
    }
    })();

    return this.initializingPromise;
  }

  // Generic Query
  async query(sql: string, params: any[] = []) {
    return this.enqueue(async () => {
      if (!this.db) {
        await this.initialize();
      }
      if (!this.db) throw new Error('Failed to initialize local database connection.');
      const cleanParams = (params || []).map(sanitizeSqliteParam);
      try {
        return await this.db.query(sql, cleanParams);
      } catch (err: any) {
        const msg = String(err?.message || err || '').toLowerCase();
        if (msg.includes('not open') || msg.includes('closed')) {
          try {
            const isOpen = await this.db.isDBOpen();
            if (!isOpen.result) await this.db.open();
            return await this.db.query(sql, cleanParams);
          } catch (_) {}
        }
        throw err;
      }
    });
  }

  // Generic Execute
  async run(sql: string, params: any[] = []) {
    this.invalidateCacheFromSql(sql);
    return this.enqueue(async () => {
      if (!this.db) {
        await this.initialize();
      }
      if (!this.db) throw new Error('Failed to initialize local database connection.');
      const cleanParams = (params || []).map(sanitizeSqliteParam);
      let result: any;
      try {
        result = await this.db.run(sql, cleanParams);
      } catch (err: any) {
        const msg = String(err?.message || err || '').toLowerCase();
        if (msg.includes('not open') || msg.includes('closed')) {
          try {
            const isOpen = await this.db.isDBOpen();
            if (!isOpen.result) await this.db.open();
            result = await this.db.run(sql, cleanParams);
          } catch (_) {
            throw err;
          }
        } else {
          throw err;
        }
      }
      
      if (this.isWebPlatform === null) {
        const info = await Device.getInfo().catch(() => ({ platform: 'web' }));
        this.isWebPlatform = info.platform === 'web';
      }
      if (this.isWebPlatform) {
        this.scheduleSaveToStore();
      }
      
      return result;
    });
  }

  async getAllTableSchemas(): Promise<Record<string, string[]>> {
    return this.enqueue(async () => {
      if (!this.db) {
        await this.initialize();
      } else {
        try {
          const isOpen = await this.db.isDBOpen();
          if (!isOpen.result) {
            await this.db.open();
          }
        } catch (err) {}
      }
      if (!this.db) throw new Error('Failed to initialize local database connection.');
      
      const tablesRes = await this.db.query(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'`);
      const schemas: Record<string, string[]> = {};
      
      if (tablesRes.values) {
        for (const row of tablesRes.values) {
          const tableName = row.name;
          const colRes = await this.db.query(`PRAGMA table_info(${tableName})`);
          if (colRes.values) {
            const cols = colRes.values.map(c => c.name);
            schemas[tableName] = cols;
            this.columnCache.set(tableName, cols);
          }
        }
      }
      return schemas;
    });
  }

  async getTableColumns(tableName: string): Promise<string[]> {
    if (this.columnCache.has(tableName)) {
      return this.columnCache.get(tableName)!;
    }
    return this.enqueue(async () => {
      if (this.columnCache.has(tableName)) {
        return this.columnCache.get(tableName)!;
      }
      if (!this.db) {
        await this.initialize();
      } else {
        try {
          const isOpen = await this.db.isDBOpen();
          if (!isOpen.result) {
            await this.db.open();
          }
        } catch (err) {}
      }
      if (!this.db) throw new Error('Failed to initialize local database connection.');
      const res = await this.db.query(`PRAGMA table_info(${tableName})`);
      if (res.values) {
        const cols = res.values.map(row => row.name);
        this.columnCache.set(tableName, cols);
        return cols;
      }
      return [];
    });
  }

  hasObservers(table: string): boolean {
    const obs = this.observers.get(table);
    return Boolean(obs && obs.size > 0);
  }

  // Notify observers & update cache
  notify(table: string, data: any[]) {
    this.tableCache.set(table, data);
    const tableObservers = this.observers.get(table);
    if (tableObservers) {
      tableObservers.forEach(callback => callback(data));
    }
  }

  private getTableRowsCached(table: string): Promise<any[]> {
    if (this.tableCache.has(table)) {
      return Promise.resolve(this.tableCache.get(table)!);
    }
    const existing = this.inFlightFetches.get(table);
    if (existing) return existing;

    const p = this.query(`SELECT * FROM ${table}`)
      .then(res => {
        const rows = res.values || [];
        this.tableCache.set(table, rows);
        return rows;
      })
      .finally(() => {
        if (this.inFlightFetches.get(table) === p) {
          this.inFlightFetches.delete(table);
        }
      });

    this.inFlightFetches.set(table, p);
    return p;
  }

  subscribe(table: string, callback: (data: any[]) => void) {
    if (!this.observers.has(table)) {
      this.observers.set(table, new Set());
    }
    this.observers.get(table)!.add(callback);

    let active = true;
    const cached = this.tableCache.get(table);
    if (cached !== undefined) {
      queueMicrotask(() => {
        if (active) callback(cached);
      });
    } else {
      this.getTableRowsCached(table)
        .then(rows => {
          if (active) callback(rows);
        })
        .catch(err => {
          console.warn(`[localDb.subscribe] Query failed on table ${table}:`, err);
          if (active) callback([]);
        });
    }

    return () => {
      active = false;
      this.observers.get(table)?.delete(callback);
    };
  }
}

export const localDb = new LocalDatabase();
