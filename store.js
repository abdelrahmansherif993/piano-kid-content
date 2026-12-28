// The draft stays in this browser until it is published.
const Store = {
  db: null,
  mem: new Map(),
  async open() {
    try {
      this.db = await new Promise((ok, no) => {
        const r = indexedDB.open('piano-kid-panel', 1);
        r.onupgradeneeded = () => { r.result.createObjectStore('files'); r.result.createObjectStore('kv'); };
        r.onsuccess = () => ok(r.result);
        r.onerror = r.onblocked = () => no(r.error);
      });
    } catch { this.db = null; }
  },
  _do(store, mode, f) {
    return new Promise((ok, no) => {
      const t = this.db.transaction(store, mode), r = f(t.objectStore(store));
      t.oncomplete = () => ok(r.result);
      t.onerror = t.onabort = () => no(t.error);
    });
  },
  async get(store, key) { return this.db ? this._do(store, 'readonly', s => s.get(key)) : this.mem.get(store + key); },
  async put(store, key, value) { return this.db ? this._do(store, 'readwrite', s => s.put(value, key)) : void this.mem.set(store + key, value); },
  async del(store, key) { return this.db ? this._do(store, 'readwrite', s => s.delete(key)) : void this.mem.delete(store + key); },
};
