import {
  DEFAULT_SETTINGS,
  DownloadBatch,
  DownloadTask,
  PersistedSettings,
} from '../models/downloadModels';

const DB_NAME = 'synco_hive_db';
const DB_VERSION = 1;

export const HIVE_BOXES = {
  tasks: 'tasks_box',
  batches: 'batches_box',
  history: 'history_box',
  settings: 'settings_box',
} as const;

export type HiveBoxName = (typeof HIVE_BOXES)[keyof typeof HIVE_BOXES];

type HiveListener = (box: HiveBoxName) => void;

export interface HiveDatabaseStats {
  historyCount: number;
  thumbnailCount: number;
  batchCount: number;
  activeTaskCount: number;
  engine: 'IndexedDB (Hive Box Store)' | 'LocalStorage Fallback';
}

/**
 * SyncoHiveDB — Lightweight local NoSQL Box Store modeled after Flutter Hive,
 * backed by browser IndexedDB for fast asynchronous reads/writes of download
 * tasks, multi-URL batches, settings, and rich history cards with thumbnails.
 */
export class SyncoHiveDB {
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private listeners = new Set<HiveListener>();
  private usingFallback = false;

  private openDB(): Promise<IDBDatabase | null> {
    if (this.dbPromise) return this.dbPromise;

    this.dbPromise = new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') {
        this.usingFallback = true;
        resolve(null);
        return;
      }

      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(HIVE_BOXES.tasks)) {
            db.createObjectStore(HIVE_BOXES.tasks, { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains(HIVE_BOXES.batches)) {
            db.createObjectStore(HIVE_BOXES.batches, { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains(HIVE_BOXES.history)) {
            db.createObjectStore(HIVE_BOXES.history, { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains(HIVE_BOXES.settings)) {
            db.createObjectStore(HIVE_BOXES.settings, { keyPath: 'key' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => {
          this.usingFallback = true;
          resolve(null);
        };
      } catch {
        this.usingFallback = true;
        resolve(null);
      }
    });

    return this.dbPromise;
  }

  subscribe(listener: HiveListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(box: HiveBoxName) {
    this.listeners.forEach((fn) => fn(box));
  }

  private fallbackKey(box: HiveBoxName): string {
    return `synco_hive_${box}`;
  }

  private readFallback<T>(box: HiveBoxName): T[] {
    try {
      const raw = localStorage.getItem(this.fallbackKey(box));
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }

  private writeFallback<T>(box: HiveBoxName, items: T[]): void {
    try {
      localStorage.setItem(this.fallbackKey(box), JSON.stringify(items));
    } catch {
      // ignore storage quota errors
    }
  }

  async getAll<T>(box: HiveBoxName): Promise<T[]> {
    const db = await this.openDB();
    if (!db) return this.readFallback<T>(box);

    return new Promise((resolve) => {
      const tx = db.transaction(box, 'readonly');
      const store = tx.objectStore(box);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as T[]) || []);
      req.onerror = () => resolve(this.readFallback<T>(box));
    });
  }

  async put<T extends { id: string }>(box: HiveBoxName, item: T): Promise<void> {
    const db = await this.openDB();
    if (!db) {
      const existing = this.readFallback<T>(box).filter((x) => x.id !== item.id);
      this.writeFallback(box, [item, ...existing]);
      this.emit(box);
      return;
    }

    await new Promise<void>((resolve) => {
      const tx = db.transaction(box, 'readwrite');
      tx.objectStore(box).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    this.emit(box);
  }

  async delete(box: HiveBoxName, id: string): Promise<void> {
    const db = await this.openDB();
    if (!db) {
      const existing = this.readFallback<{ id: string }>(box).filter((x) => x.id !== id);
      this.writeFallback(box, existing);
      this.emit(box);
      return;
    }

    await new Promise<void>((resolve) => {
      const tx = db.transaction(box, 'readwrite');
      tx.objectStore(box).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    this.emit(box);
  }

  async clearBox(box: HiveBoxName): Promise<void> {
    const db = await this.openDB();
    if (!db) {
      this.writeFallback(box, []);
      this.emit(box);
      return;
    }

    await new Promise<void>((resolve) => {
      const tx = db.transaction(box, 'readwrite');
      tx.objectStore(box).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    this.emit(box);
  }

  // Domain-specific Box helpers
  async getTasks(): Promise<DownloadTask[]> {
    const list = await this.getAll<DownloadTask>(HIVE_BOXES.tasks);
    return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async putTask(task: DownloadTask): Promise<void> {
    await this.put(HIVE_BOXES.tasks, task);
  }

  async deleteTask(id: string): Promise<void> {
    await this.delete(HIVE_BOXES.tasks, id);
  }

  async getBatches(): Promise<DownloadBatch[]> {
    const list = await this.getAll<DownloadBatch>(HIVE_BOXES.batches);
    return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async putBatch(batch: DownloadBatch): Promise<void> {
    await this.put(HIVE_BOXES.batches, batch);
  }

  async deleteBatch(id: string): Promise<void> {
    await this.delete(HIVE_BOXES.batches, id);
  }

  async getHistory(): Promise<DownloadTask[]> {
    const list = await this.getAll<DownloadTask>(HIVE_BOXES.history);
    return list.sort((a, b) =>
      (b.completedAt || b.createdAt).localeCompare(a.completedAt || a.createdAt)
    );
  }

  async putHistoryItem(task: DownloadTask): Promise<void> {
    await this.put(HIVE_BOXES.history, task);
  }

  async deleteHistoryItem(id: string): Promise<void> {
    await this.delete(HIVE_BOXES.history, id);
  }

  async clearHistory(): Promise<void> {
    await this.clearBox(HIVE_BOXES.history);
  }

  async getSettings(): Promise<PersistedSettings> {
    const db = await this.openDB();
    if (!db) {
      try {
        const raw = localStorage.getItem('synco_hive_settings_record');
        if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
      } catch {
        // ignore
      }
      return DEFAULT_SETTINGS;
    }

    return new Promise((resolve) => {
      const tx = db.transaction(HIVE_BOXES.settings, 'readonly');
      const req = tx.objectStore(HIVE_BOXES.settings).get('app_settings');
      req.onsuccess = () => {
        const record = req.result as { key: string; value: Partial<PersistedSettings> } | undefined;
        resolve({ ...DEFAULT_SETTINGS, ...(record?.value || {}) });
      };
      req.onerror = () => resolve(DEFAULT_SETTINGS);
    });
  }

  async saveSettings(settings: PersistedSettings): Promise<void> {
    const db = await this.openDB();
    if (!db) {
      try {
        localStorage.setItem('synco_hive_settings_record', JSON.stringify(settings));
      } catch {
        // ignore
      }
      this.emit(HIVE_BOXES.settings);
      return;
    }

    await new Promise<void>((resolve) => {
      const tx = db.transaction(HIVE_BOXES.settings, 'readwrite');
      tx.objectStore(HIVE_BOXES.settings).put({ key: 'app_settings', value: settings });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    this.emit(HIVE_BOXES.settings);
  }

  async getStats(): Promise<HiveDatabaseStats> {
    const [history, batches, tasks] = await Promise.all([
      this.getHistory(),
      this.getBatches(),
      this.getTasks(),
    ]);
    return {
      historyCount: history.length,
      thumbnailCount: history.filter((h) => Boolean(h.thumbnail)).length,
      batchCount: batches.length,
      activeTaskCount: tasks.length,
      engine: this.usingFallback ? 'LocalStorage Fallback' : 'IndexedDB (Hive Box Store)',
    };
  }

  async exportSnapshot(): Promise<string> {
    const [history, batches, settings] = await Promise.all([
      this.getHistory(),
      this.getBatches(),
      this.getSettings(),
    ]);
    return JSON.stringify(
      {
        schema: 'synco-hive-v2',
        exportedAt: new Date().toISOString(),
        history,
        batches,
        settings,
      },
      null,
      2
    );
  }
}

export const syncoHiveDb = new SyncoHiveDB();
