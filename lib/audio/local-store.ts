export type EffectSettings = { rate: number; volume: number; bass: number; room: number; semitones: number; keepPitch?: boolean };
export type SavedPreset = { id: string; version: 1; mode: string; name: string; settings: EffectSettings; isDefault: boolean };
export type LibraryItem = { id: string; version: 1; mode: string; name: string; settings: EffectSettings; format: string; duration: number; createdAt: number; blob: Blob };
const database = () => new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open("voicetosong-audio", 1);
  request.onupgradeneeded = () => { request.result.createObjectStore("presets", { keyPath: "id" }); request.result.createObjectStore("library", { keyPath: "id" }); };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(new Error("Browser storage is unavailable. Downloads still work."));
});
export async function localStore<T>(store: "presets" | "library", action: "list" | "put" | "delete" | "clear", value?: T | string): Promise<T[]> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, action === "list" ? "readonly" : "readwrite");
    const object = tx.objectStore(store);
    const request = action === "list" ? object.getAll() : action === "put" ? object.put(value) : action === "delete" ? object.delete(value as string) : object.clear();
    tx.oncomplete = () => { db.close(); resolve(action === "list" ? request.result as T[] : []); };
    tx.onabort = tx.onerror = () => { db.close(); reject(new Error("Could not save to this browser. Storage may be full or blocked; download your audio instead.")); };
  });
}
