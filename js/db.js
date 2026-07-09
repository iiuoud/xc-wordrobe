// ===== IndexedDB 封装 =====
const DB_NAME = 'wardrobe';
const DB_VERSION = 4;
let db;
let dbPromise;

function makeTypeId(scope, name) {
  return `${scope}::${name}`;
}

function normalizeTypeRecord(type) {
  return {
    ...type,
    id: type.id || makeTypeId(type.scope, type.name),
  };
}

// ---------- 打开数据库 ----------
function openDB() {
  if (db) return Promise.resolve(db);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    function ensureCoreStores(database) {
      if (!database.objectStoreNames.contains('items')) {
        const itemsStore = database.createObjectStore('items', { keyPath: 'id' });
        itemsStore.createIndex('type', 'type', { unique: false });
        itemsStore.createIndex('createdAt', 'createdAt', { unique: false });
      }
      if (!database.objectStoreNames.contains('outfits')) {
        const outfitsStore = database.createObjectStore('outfits', { keyPath: 'id' });
        outfitsStore.createIndex('type', 'type', { unique: false });
        outfitsStore.createIndex('createdAt', 'createdAt', { unique: false });
      }
    }

    req.onupgradeneeded = (e) => {
      const d = e.target.result;
      const tx = e.target.transaction;
      ensureCoreStores(d);

      if (!d.objectStoreNames.contains('types')) {
        const typesStore = d.createObjectStore('types', { keyPath: 'id' });
        typesStore.createIndex('scope', 'scope', { unique: false });
        typesStore.createIndex('sortOrder', 'sortOrder', { unique: false });
        return;
      }

      if (e.oldVersion < 3) {
        const legacyStore = tx.objectStore('types');
        const legacyTypes = [];
        const cursorRequest = legacyStore.openCursor();
        cursorRequest.onsuccess = (cursorEvent) => {
          const cursor = cursorEvent.target.result;
          if (cursor) {
            legacyTypes.push(normalizeTypeRecord(cursor.value));
            cursor.continue();
            return;
          }
          d.deleteObjectStore('types');
          const typesStore = d.createObjectStore('types', { keyPath: 'id' });
          typesStore.createIndex('scope', 'scope', { unique: false });
          typesStore.createIndex('sortOrder', 'sortOrder', { unique: false });
          legacyTypes.forEach((type) => {
            typesStore.put(type);
          });
        };
        cursorRequest.onerror = () => {
          console.error('[db] legacy types migration failed:', cursorRequest.error);
          throw cursorRequest.error;
        };
      }
    };
    req.onsuccess = () => {
      db = req.result;
      dbPromise = null;
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
    req.onblocked = () => {
      console.warn('[db] open blocked by another tab/window');
    };
  });

  return dbPromise;
}

// ---------- 通用 CRUD ----------
function put(storeName, item) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const payload = storeName === 'types' ? normalizeTypeRecord(item) : item;
    tx.objectStore(storeName).put(payload);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function getAll(storeName) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

function getByIndex(storeName, indexName, value) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).index(indexName).getAll(value);
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

function remove(storeName, id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function getOne(storeName, id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

// ---------- 批量写入（在同一事务中完成） ----------
function putAll(storeName, items) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    for (const item of items) {
      store.put(storeName === 'types' ? normalizeTypeRecord(item) : item);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ---------- 批量删除 ----------
function removeAll(storeName, ids) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    for (const id of ids) {
      store.delete(id);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ---------- 按 scope 获取 types（按 sortOrder 排序） ----------
async function getTypesByScope(scope) {
  const scopedTypes = await getByIndex('types', 'scope', scope);
  return scopedTypes.sort((a, b) => a.sortOrder - b.sortOrder);
}

async function getType(scope, name) {
  return getOne('types', makeTypeId(scope, name));
}

async function putType(type) {
  return put('types', type);
}

async function putTypes(types) {
  return putAll('types', types);
}

async function removeType(scope, name) {
  return remove('types', makeTypeId(scope, name));
}

// ---------- 首次使用：写入预设 Type ----------
async function initDefaultTypes() {
  const existing = await getAll('types');
  if (existing.length === 0) {
    const defaults = [
      { name: '上衣', scope: 'item', sortOrder: 1 },
      { name: '裤子', scope: 'item', sortOrder: 2 },
      { name: '鞋子', scope: 'item', sortOrder: 3 },
    ];
    await putAll('types', defaults);
  }
}

// ---------- 获取某 Type 下的 items（按 createdAt 倒序） ----------
async function getItemsByType(typeName) {
  const items = await getByIndex('items', 'type', typeName);
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

// ---------- 获取某 Type 下的 outfits ----------
async function getOutfitsByType(typeName) {
  const outfits = await getByIndex('outfits', 'type', typeName);
  return outfits.sort((a, b) => b.createdAt - a.createdAt);
}

export {
  openDB,
  put,
  getAll,
  getOne,
  getByIndex,
  remove,
  putAll,
  removeAll,
  getType,
  getTypesByScope,
  getItemsByType,
  getOutfitsByType,
  initDefaultTypes,
  putType,
  putTypes,
  removeType,
};
