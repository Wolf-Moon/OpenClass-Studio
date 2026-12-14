import type { ComponentEntry } from './model';
import { validateDefinition } from './validation';
function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('openclass-components-v1', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('entries');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
export async function readLibrary(): Promise<{ id: string; entry: ComponentEntry }[]> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('entries', 'readonly'),
      store = tx.objectStore('entries'),
      keys = store.getAllKeys(),
      rows = store.getAll();
    tx.oncomplete = () => {
      db.close();
      resolve(rows.result.map((entry, i) => ({ id: String(keys.result[i]), entry })));
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}
export async function writeLibrary(id: string, entry?: ComponentEntry) {
  if (entry) {
    validateDefinition(entry.definition);
    if (entry.source === 'built-in') throw Error('不能修改内置库');
  }
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('entries', 'readwrite');
    if (entry) tx.objectStore('entries').put(structuredClone(entry), id);
    else tx.objectStore('entries').delete(id);
    tx.oncomplete = () => {
      db.close();
      window.dispatchEvent(new Event('openclass-component-library-changed'));
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}
