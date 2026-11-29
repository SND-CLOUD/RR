import { IDataProvider } from './IDataProvider';
import { localDb } from '../lib/local-db';
import { generateUUID } from './utils';
import { parseDate } from '../lib/dateUtils';
import { ProviderFactory } from './ProviderFactory';
import { normalizePartsUsedList } from '../lib/partsNormalization';

export class LocalProvider implements IDataProvider {
  async getDoc(collectionName: string, id: string): Promise<any> {
    if (collectionName === 'settings') {
      const res = await localDb.query('SELECT * FROM settings WHERE id = ?', [id]);
      if (res.values && res.values.length > 0) {
        return {
          exists: () => true,
          id,
          data: () => JSON.parse(res.values[0].data)
        };
      }
      return { id, exists: () => false, data: () => undefined };
    }

    const res = await localDb.query(`SELECT * FROM ${collectionName} WHERE id = ?`, [id]).catch(err => {
      if (String(err?.message || err).toLowerCase().includes('no such table')) {
        return { values: [] };
      }
      throw err;
    });
    if (res.values && res.values.length > 0) {
      const data = { ...res.values[0] };
      this.deserializeDocFields(data);
      this.wrapDatesInObject(data);
      return {
        exists: () => true,
        id,
        data: () => data
      };
    }
    return { id, exists: () => false, data: () => undefined };
  }

  async getDocs(collectionName: string, constraints?: any[]): Promise<any> {
    let sql = `SELECT * FROM ${collectionName}`;
    const params: any[] = [];

    const wheres = constraints?.filter((c: any) => c.type === 'where') || [];
    if (wheres.length > 0) {
      sql += ' WHERE ' + wheres.map((w: any) => {
        params.push(w.value);
        const op = w.op === '==' ? '=' : w.op;
        return `${w.field} ${op} ?`;
      }).join(' AND ');
    }

    const orders = constraints?.filter((c: any) => c.type === 'orderBy') || [];
    if (orders.length > 0) {
      sql += ' ORDER BY ' + orders.map((o: any) => `${o.field} ${o.dir}`).join(', ');
    }

    const lim = constraints?.find((c: any) => c.type === 'limit');
    if (lim) {
      sql += ` LIMIT ${lim.value}`;
    }

    const res = await localDb.query(sql, params).catch(err => {
      if (String(err?.message || err).toLowerCase().includes('no such table')) {
        return { values: [] };
      }
      throw err;
    });
    const docs = (res.values || []).map(rawDoc => {
      const docData = { ...rawDoc };
      this.deserializeDocFields(docData);
      this.wrapDatesInObject(docData);
      return {
        id: docData.id,
        ref: { name: collectionName, id: docData.id, path: `${collectionName}/${docData.id}` },
        data: () => docData
      };
    });

    return {
      docs,
      empty: docs.length === 0,
      size: docs.length,
      forEach: (cb: any) => docs.forEach(cb)
    };
  }

  private static syncDebounceTimer: any = null;

  static triggerDebouncedSync(delayMs: number = 350) {
    if (LocalProvider.syncDebounceTimer) clearTimeout(LocalProvider.syncDebounceTimer);
    LocalProvider.syncDebounceTimer = setTimeout(() => {
      import('./SyncEngine').then(({ SyncEngine }) => {
        SyncEngine.syncAll().catch(e => console.error('Failed to run debounced auto-sync:', e));
      });
    }, delayMs);
  }

  private async queueInOutbox(
    tableName: string,
    recordId: string,
    action: 'SET' | 'UPDATE' | 'DELETE',
    payload: any,
    transactionGroupId?: string
  ): Promise<void> {
    const mode = ProviderFactory.getMode();
    if (mode !== 'AUTO' || transactionGroupId === 'BYPASS_OUTBOX') return;

    const outboxId = 'out-' + generateUUID();
    const timestamp = new Date().toISOString();
    const payloadStr = payload ? JSON.stringify(payload) : null;

    try {
      await localDb.run(
        `INSERT INTO outbox (id, tableName, recordId, action, payload, timestamp, status, retryCount, transactionGroupId) 
         VALUES (?, ?, ?, ?, ?, ?, 'PENDING', 0, ?)`,
        [outboxId, tableName, recordId, action, payloadStr, timestamp, transactionGroupId || null]
      );
      console.log(`Outbox queued: ${action} on ${tableName}/${recordId} (Tx: ${transactionGroupId || 'none'})`);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('snd_outbox_changed'));
      }

      // Trigger debounced sync in background if online (avoid parallel sync thrashing)
      LocalProvider.triggerDebouncedSync(transactionGroupId ? 600 : 350);
    } catch (e) {
      console.error('Failed to insert into outbox table:', e);
    }
  }

  async setDoc(collectionName: string, id: string, data: any, options?: any, transactionGroupId?: string, skipNotify?: boolean): Promise<void> {
    if (collectionName === "company_details") { id = "main_details"; data.id = "main_details"; }
    const cleanedData = { ...data };
    if (!cleanedData.id && id) {
      cleanedData.id = id;
    }
    Object.keys(cleanedData).forEach(field => {
      const val = cleanedData[field];
      if (val && typeof val === 'object' && typeof val.toISOString === 'function') {
        try {
          cleanedData[field] = val.toISOString();
        } catch (e) {}
      }
    });

    if (collectionName === 'settings') {
      const existing = await localDb.query('SELECT * FROM settings WHERE id = ?', [id]);
      if (existing.values && existing.values.length > 0) {
        const merged = options?.merge ? { ...JSON.parse(existing.values[0].data), ...cleanedData } : cleanedData;
        await localDb.run('UPDATE settings SET data = ? WHERE id = ?', [JSON.stringify(merged), id]);
      } else {
        await localDb.run('INSERT INTO settings (id, data) VALUES (?, ?)', [id, JSON.stringify(cleanedData)]);
      }
    } else {
      const existing = await localDb.query(`SELECT * FROM ${collectionName} WHERE id = ?`, [id]);
      const mergedData = (options?.merge && existing.values && existing.values.length > 0)
        ? { ...existing.values[0], ...cleanedData }
        : cleanedData;

      const validColumns = await localDb.getTableColumns(collectionName);
      const validColumnsSet = new Set(validColumns);
      
      const finalData: Record<string, any> = {};
      Object.keys(mergedData).forEach(key => {
        if (validColumnsSet.has(key)) {
          let rawVal = mergedData[key];
          if ((key === 'partsUsed' || key === 'linkedOldPartsUsed') && rawVal !== null && rawVal !== undefined) {
            rawVal = normalizePartsUsedList(rawVal);
          }
          if (rawVal && typeof rawVal === 'object') {
            if (rawVal.type === 'increment') {
              if (transactionGroupId === 'BYPASS_OUTBOX') {
                // Incoming sync from cloud: Never apply incremental modification to existing local record
                const currentNum = (existing.values && existing.values.length > 0) ? (Number(existing.values[0][key]) || 0) : 0;
                finalData[key] = currentNum;
              } else {
                const currentNum = (existing.values && existing.values.length > 0) ? (Number(existing.values[0][key]) || 0) : 0;
                finalData[key] = currentNum + (Number(rawVal.value) || 0);
              }
            } else if (rawVal.value !== undefined && typeof rawVal.value === 'number') {
              finalData[key] = rawVal.value;
            } else if (!rawVal.toISOString) {
              finalData[key] = JSON.stringify(rawVal);
            } else {
              try {
                finalData[key] = rawVal.toISOString();
              } catch (e) {
                finalData[key] = String(rawVal);
              }
            }
          } else {
            finalData[key] = rawVal;
          }
        } else {
          console.warn(`[LocalProvider] Ignoring field "${key}" not found in local table "${collectionName}"`);
        }
      });

      if (!finalData.id && id) {
        finalData.id = id;
      }
      const fields = Object.keys(finalData);
      
      if (fields.length > 0) {
        const placeholders = fields.map(() => '?').join(', ');
        const updateFields = fields.filter(f => f !== 'id');
        const updatePlaceholders = updateFields.map(f => `${f} = ?`).join(', ');

        if (existing.values && existing.values.length > 0) {
          if (updateFields.length > 0) {
            await localDb.run(`UPDATE ${collectionName} SET ${updatePlaceholders} WHERE id = ?`, [...updateFields.map(f => finalData[f]), id]);
          }
        } else {
          await localDb.run(`INSERT OR REPLACE INTO ${collectionName} (${fields.join(', ')}) VALUES (${placeholders})`, fields.map(f => finalData[f]));
        }
      } else if (!existing.values || existing.values.length === 0) {
        // Just insert ID if no other valid fields exist
        await localDb.run(`INSERT OR REPLACE INTO ${collectionName} (id) VALUES (?)`, [id]);
      }
    }

    if (collectionName !== 'deleted_records') {
      await localDb.run(`DELETE FROM deleted_records WHERE tableName = ? AND recordId = ?`, [collectionName, id]).catch(() => {});
    }

    // Queue in Outbox
    await this.queueInOutbox(collectionName, id, 'SET', { data, options }, transactionGroupId);

    // Trigger notification only when observers are attached
    if (!skipNotify && localDb.hasObservers(collectionName)) {
      const res = await localDb.query(`SELECT * FROM ${collectionName}`).catch(() => ({ values: [] }));
      localDb.notify(collectionName, res.values || []);
    }
  }

  async addDoc(collectionName: string, data: any): Promise<{ id: string }> {
    const id = data.id || generateUUID();
    await this.setDoc(collectionName, id, { ...data, id });
    return { id };
  }

  async updateDoc(collectionName: string, id: string, data: any, transactionGroupId?: string, skipNotify?: boolean): Promise<void> {
    const validColumns = await localDb.getTableColumns(collectionName);
    const validColumnsSet = new Set(validColumns);

    const cleanedData: Record<string, any> = {};
    const increments: { key: string, value: number }[] = [];

    Object.keys(data).forEach(key => {
      if (!validColumnsSet.has(key)) {
        console.warn(`[LocalProvider] Ignoring field "${key}" not found in local table "${collectionName}" during update`);
        return;
      }
      let val = data[key];
      if ((key === 'partsUsed' || key === 'linkedOldPartsUsed') && val !== null && val !== undefined) {
        val = normalizePartsUsedList(val);
      }
      if (val && typeof val === 'object') {
        if (val.type === 'increment') {
          increments.push({ key, value: val.value });
          return;
        }
        if (!val.toISOString) {
          cleanedData[key] = JSON.stringify(val);
        } else {
          try {
            cleanedData[key] = val.toISOString();
          } catch (e) {}
        }
      } else {
        cleanedData[key] = val;
      }
    });

    const fields = Object.keys(cleanedData);
    const updateParts = fields.map(f => `${f} = ?`);
    increments.forEach(inc => {
      updateParts.push(`${inc.key} = COALESCE(${inc.key}, 0) + ${inc.value}`);
    });

    if (updateParts.length > 0) {
      const sql = `UPDATE ${collectionName} SET ${updateParts.join(', ')} WHERE id = ?`;
      await localDb.run(sql, [...Object.values(cleanedData), id]);
    }

    // Queue in Outbox
    await this.queueInOutbox(collectionName, id, 'UPDATE', data, transactionGroupId);

    // Trigger notification only when observers are attached
    if (!skipNotify && localDb.hasObservers(collectionName)) {
      const res = await localDb.query(`SELECT * FROM ${collectionName}`).catch(() => ({ values: [] }));
      localDb.notify(collectionName, res.values || []);
    }
  }

  async deleteDoc(collectionName: string, id: string, transactionGroupId?: string, skipNotify?: boolean): Promise<void> {
    if (collectionName !== 'deleted_records' && transactionGroupId !== 'BYPASS_OUTBOX') {
      let recordNumber: string | null = null;
      try {
        const existing = await localDb.query(`SELECT * FROM ${collectionName} WHERE id = ?`, [id]);
        if (existing.values && existing.values.length > 0) {
          const rec = existing.values[0];
          recordNumber = rec.invoiceNumber || rec.customerNumber || rec.voucherNumber || rec.deviceNumber || null;
        }
      } catch (e) {}

      // 1. Delete from local table
      await localDb.run(`DELETE FROM ${collectionName} WHERE id = ?`, [id]);

      // 2. Purge pending outbox operations for this record to prevent resurrection
      await localDb.run(
        `DELETE FROM outbox WHERE tableName = ? AND recordId = ? AND action != 'DELETE'`,
        [collectionName, id]
      ).catch(() => {});
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('snd_outbox_changed'));
      }

      // 3. Record tombstone in local deleted_records table
      const tombstoneId = `del_${collectionName}_${id}`;
      const now = new Date().toISOString();
      let currentUserId: string | null = null;
      try {
        const userStr = sessionStorage.getItem('snd_user');
        if (userStr) {
          const u = JSON.parse(userStr);
          currentUserId = u.id || u.username || null;
        }
      } catch (e) {}

      await localDb.run(
        `INSERT OR REPLACE INTO deleted_records (id, tableName, recordId, recordNumber, deletedAt, deletedBy) VALUES (?, ?, ?, ?, ?, ?)`,
        [tombstoneId, collectionName, id, recordNumber ? String(recordNumber) : null, now, currentUserId]
      ).catch(e => console.warn('LocalProvider: Failed to record deleted_records tombstone:', e));

      // 4. Queue in Outbox: both DELETE on table and SET on deleted_records
      await this.queueInOutbox(collectionName, id, 'DELETE', { recordNumber, deletedAt: now }, transactionGroupId);
      await this.queueInOutbox('deleted_records', tombstoneId, 'SET', {
        data: {
          id: tombstoneId,
          tableName: collectionName,
          recordId: id,
          recordNumber: recordNumber ? String(recordNumber) : null,
          deletedAt: now,
          deletedBy: currentUserId
        }
      }, transactionGroupId);

      // Proactively purge from Cloud Firestore if online to avoid resurrection windows
      if (typeof window !== 'undefined' && navigator.onLine) {
        import('./FirebaseProvider').then(({ FirebaseProviderInstance }) => {
          FirebaseProviderInstance.deleteDoc(collectionName, id, 'BYPASS_OUTBOX').catch(() => {});
        }).catch(() => {});
      }
    } else {
      // BYPASS_OUTBOX or direct tombstone deletion
      await localDb.run(`DELETE FROM ${collectionName} WHERE id = ?`, [id]);
      if (transactionGroupId !== 'BYPASS_OUTBOX') {
        await this.queueInOutbox(collectionName, id, 'DELETE', null, transactionGroupId);
      }
    }

    if (!skipNotify && localDb.hasObservers(collectionName)) {
      const res = await localDb.query(`SELECT * FROM ${collectionName}`).catch(() => ({ values: [] }));
      localDb.notify(collectionName, res.values || []);
    }
  }

  onSnapshot(
    collectionName: string,
    constraints: any[] | undefined,
    callback: (snapshot: any) => void,
    errorCallback?: any
  ): () => void {
    const unsubscribe = localDb.subscribe(collectionName, (data) => {
      try {
        let filtered = [...data];
        const wheres = constraints?.filter((c: any) => c.type === 'where') || [];
        wheres.forEach((w: any) => {
          filtered = filtered.filter(item => {
            if (w.op === '==' || w.op === '=') return item[w.field] === w.value;
            if (w.op === '>') return item[w.field] > w.value;
            if (w.op === '<') return item[w.field] < w.value;
            if (w.op === '>=') return item[w.field] >= w.value;
            if (w.op === '<=') return item[w.field] <= w.value;
            return true;
          });
        });

        const orders = constraints?.filter((c: any) => c.type === 'orderBy') || [];
        orders.forEach((o: any) => {
          filtered.sort((a, b) => {
            if (o.dir === 'desc') return b[o.field] > a[o.field] ? 1 : -1;
            return a[o.field] > b[o.field] ? 1 : -1;
          });
        });

        const docs = filtered.map(doc => {
          const docData = { ...doc };
          this.deserializeDocFields(docData);
          this.wrapDatesInObject(docData);
          return {
            id: docData.id,
            ref: { name: collectionName, id: docData.id, path: `${collectionName}/${docData.id}` },
            data: () => docData
          };
        });

        callback({
          docs,
          empty: filtered.length === 0,
          size: filtered.length,
          forEach: (cb: any) => docs.forEach(cb)
        });
      } catch (err) {
        if (errorCallback) errorCallback(err);
      }
    });

    return unsubscribe;
  }

  onSnapshotDoc(
    collectionName: string,
    id: string,
    callback: (snapshot: any) => void,
    errorCallback?: any
  ): () => void {
    const unsubscribe = localDb.subscribe(collectionName, (data) => {
      try {
        const rawDoc = data.find((d: any) => d.id === id);
        if (rawDoc) {
          const docData = { ...rawDoc };
          if (collectionName === 'settings' && docData.data) {
            try {
              const parsed = JSON.parse(docData.data);
              Object.assign(docData, parsed);
            } catch (e) {}
          }
          this.deserializeDocFields(docData);
          this.wrapDatesInObject(docData);
          callback({
            exists: () => true,
            id,
            data: () => docData
          });
        } else {
          callback({
            exists: () => false,
            id,
            data: () => undefined
          });
        }
      } catch (err) {
        if (errorCallback) errorCallback(err);
      }
    });

    return unsubscribe;
  }

  async runTransaction(updateFunction: any): Promise<any> {
    const txGroupId = 'tx-' + generateUUID();
    const transaction = {
      get: async (docRef: any) => this.getDoc(docRef.name, docRef.id),
      set: async (docRef: any, data: any) => this.setDoc(docRef.name, docRef.id, data, undefined, txGroupId),
      update: async (docRef: any, data: any) => this.updateDoc(docRef.name, docRef.id, data, txGroupId),
      delete: async (docRef: any) => this.deleteDoc(docRef.name, docRef.id, txGroupId)
    };
    return await updateFunction(transaction);
  }

  writeBatch(): any {
    const operations: any[] = [];
    return {
      set: (docRef: any, data: any, options?: any) => operations.push({ type: 'set', ref: docRef, data, options }),
      update: (docRef: any, data: any, options?: any) => operations.push({ type: 'update', ref: docRef, data, options }),
      delete: (docRef: any) => operations.push({ type: 'delete', ref: docRef }),
      commit: async () => {
        const txGroupId = 'tx-' + generateUUID();
        const affectedTables = new Set<string>();
        for (const op of operations) {
          if (op.ref?.name) affectedTables.add(op.ref.name);
          if (op.type === 'set') await this.setDoc(op.ref.name, op.ref.id, op.data, op.options, txGroupId, true);
          if (op.type === 'update') await this.updateDoc(op.ref.name, op.ref.id, op.data, txGroupId, true);
          if (op.type === 'delete') await this.deleteDoc(op.ref.name, op.ref.id, txGroupId, true);
        }

        // Notify each affected table ONCE at the end of the batch (only if observed)
        for (const table of affectedTables) {
          if (localDb.hasObservers(table)) {
            const res = await localDb.query(`SELECT * FROM ${table}`).catch(() => ({ values: [] }));
            localDb.notify(table, res.values || []);
          }
        }

        // Trigger one debounced sync for the whole batch
        LocalProvider.triggerDebouncedSync(350);
      }
    };
  }

  // --- Specific Domain Methods ---
  async addInvoice(invoice: any): Promise<{ id: string }> {
    const id = invoice.id || generateUUID();
    const finalInvoice = { ...invoice, id };
    await this.setDoc('invoices', id, finalInvoice);
    return { id };
  }

  async getInvoices(): Promise<any[]> {
    const result = await this.getDocs('invoices');
    return result.docs.map((doc: any) => doc.data());
  }

  async getCustomer(id: string): Promise<any> {
    const result = await this.getDoc('customers', id);
    return result.exists() ? result.data() : null;
  }

  async savePayment(payment: any): Promise<void> {
    const id = payment.id || generateUUID();
    const finalPayment = { ...payment, id };
    await this.setDoc('vault_transactions', id, finalPayment);
  }

  // --- Helper Methods ---
  private deserializeDocFields(docData: any): void {
    if (!docData || typeof docData !== 'object') return;
    if (docData.updates && typeof docData.updates === 'string') {
      try { docData.updates = JSON.parse(docData.updates); } catch (e) {}
    }
    if (docData.permissions && typeof docData.permissions === 'string') {
      try { docData.permissions = JSON.parse(docData.permissions); } catch (e) {}
    }
    if (docData.partsUsed !== undefined && docData.partsUsed !== null && docData.partsUsed !== '') {
      docData.partsUsed = normalizePartsUsedList(docData.partsUsed);
    } else if (docData.partsUsed === '') {
      docData.partsUsed = [];
    }
    if (docData.linkedOldPartsUsed !== undefined && docData.linkedOldPartsUsed !== null && docData.linkedOldPartsUsed !== '') {
      docData.linkedOldPartsUsed = normalizePartsUsedList(docData.linkedOldPartsUsed);
    } else if (docData.linkedOldPartsUsed === '') {
      docData.linkedOldPartsUsed = [];
    }
  }

  private wrapDatesInObject(obj: any) {
    if (!obj || typeof obj !== 'object') return;
    if ((obj as any)._isTimestamp || obj instanceof Date) return;
    if (Array.isArray(obj)) {
      for (let i = 0; i < obj.length; i++) {
        this.wrapDatesInObject(obj[i]);
      }
      return;
    }

    const keys = Object.keys(obj);
    for (let i = 0; i < keys.length; i++) {
      const field = keys[i];
      const val = obj[field];
      if (val === null || val === undefined || typeof val === 'boolean') continue;
      if (typeof val === 'number' && val < 946684800) continue;

      const lower = field.toLowerCase();
      const isDateField =
        lower === 'createdat' || lower === 'updatedat' || lower === 'timestamp' ||
        lower === 'actiondate' || lower === 'deliveredat' || lower === 'output_datetime' ||
        lower === 'date' || lower === 'blockdate' || lower === 'lastlogin' ||
        lower === 'lastlogout' || lower === 'created_at' || lower === 'updated_at' ||
        lower === 'last_login' || lower === 'last_logout' || lower === 'exitdate' ||
        lower === 'entrydate' || lower === 'issuedate' || lower === 'deliverydate' ||
        lower.includes('date') || lower.includes('time') || lower.includes('created') ||
        lower.includes('updated') || lower.endsWith('at');

      if (isDateField) {
        if (typeof val === 'object' && (val as any)._isTimestamp) continue;
        const d = parseDate(val);
        if (d && !isNaN(d.getTime())) {
          obj[field] = {
            toDate: () => d,
            toMillis: () => d.getTime(),
            toISOString: () => d.toISOString(),
            _isTimestamp: true
          };
        }
      } else if (typeof val === 'object') {
        if ((val as any)._isTimestamp || val instanceof Date) continue;
        if (!Array.isArray(val) && (val.seconds !== undefined || val._seconds !== undefined || val.$date !== undefined || val.date !== undefined || val.timestamp !== undefined)) {
          const d = parseDate(val);
          if (d && !isNaN(d.getTime())) {
            obj[field] = {
              toDate: () => d,
              toMillis: () => d.getTime(),
              toISOString: () => d.toISOString(),
              _isTimestamp: true
            };
            continue;
          }
        }
        this.wrapDatesInObject(val);
      }
    }
  }
}

export const LocalProviderInstance = new LocalProvider();
