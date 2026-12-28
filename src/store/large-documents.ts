/**
 * A place for edits too large for localStorage, which holds a few megabytes in all. A four-hour
 * talk with every word it has takes more than one. They go to the browser's own database.
 */
const NAME = "edith";
const STORE = "documents";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("The browser's database could not be opened."));
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = work(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error ?? new Error("The browser's database refused."));
    });
  } finally {
    database.close();
  }
}

export const putLarge = (id: string, text: string): Promise<unknown> => run("readwrite", (store) => store.put(text, id));
export const getLarge = (id: string): Promise<string | undefined> => run<string | undefined>("readonly", (store) => store.get(id) as IDBRequest<string | undefined>);
export const removeLarge = (id: string): Promise<unknown> => run("readwrite", (store) => store.delete(id));
