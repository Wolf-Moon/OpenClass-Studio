export type LibraryEntry<T> = { id: string; source: 'imported' | 'mine'; item: T };
async function db() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open('openclass-resource-libraries-v1', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('shapes');
      r.result.createObjectStore('animations');
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
export async function libraryRead<T>(kind: 'shapes' | 'animations'): Promise<LibraryEntry<T>[]> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(kind, 'readonly'),
      r = tx.objectStore(kind).getAll();
    tx.oncomplete = () => {
      d.close();
      resolve(r.result);
    };
    tx.onerror = () => {
      d.close();
      reject(tx.error);
    };
  });
}
export async function libraryWrite<T>(
  kind: 'shapes' | 'animations',
  entry: LibraryEntry<T> | { id: string },
) {
  const d = await db();
  return new Promise<void>((resolve, reject) => {
    const tx = d.transaction(kind, 'readwrite');
    if ('item' in entry) tx.objectStore(kind).put(structuredClone(entry), entry.id);
    else tx.objectStore(kind).delete(entry.id);
    tx.oncomplete = () => {
      d.close();
      window.dispatchEvent(new CustomEvent('openclass-resource-library-changed', { detail: kind }));
      resolve();
    };
    tx.onerror = () => {
      d.close();
      reject(tx.error);
    };
  });
}
export function downloadJSON(item: unknown, name: string, extension: string) {
  const url = URL.createObjectURL(
      new Blob([JSON.stringify(item, null, 2)], { type: 'application/json' }),
    ),
    a = document.createElement('a');
  a.href = url;
  a.download = name.replace(/[<>:"/\\|?*]/g, '_') + extension;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
