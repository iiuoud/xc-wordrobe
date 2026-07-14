// ===== 工具函数 =====

// ---------- 图片压缩 ----------
async function compressImage(file) {
  const bitmap = await createImageBitmap(file);
  const maxW = 1200;
  let width = bitmap.width;
  let height = bitmap.height;
  if (width > maxW) {
    height = Math.round((height * maxW) / width);
    width = maxW;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d').drawImage(bitmap, 0, 0, width, height);
  bitmap.close && bitmap.close();
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
  return blob;
}

async function createImageThumbnail(blob, options = {}) {
  const {
    maxSize = 320,
    type = 'image/jpeg',
    quality = 0.78,
  } = options;
  const bitmap = await createImageBitmap(blob);
  const ratio = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * ratio));
  const height = Math.max(1, Math.round(bitmap.height * ratio));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (type === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close && bitmap.close();
  return new Promise((resolve, reject) => {
    canvas.toBlob((nextBlob) => {
      if (nextBlob) resolve(nextBlob);
      else reject(new Error('thumbnail generation failed'));
    }, type, quality);
  });
}

// ---------- ID 生成 ----------
function generateId() {
  return String(Date.now()) + Math.random().toString(36).slice(2, 8);
}

// ---------- Blob URL 管理 ----------
const _objectURLs = [];

function createObjectURL(blob) {
  const url = URL.createObjectURL(blob);
  _objectURLs.push(url);
  return url;
}

function revokeAllObjectURLs() {
  for (const url of _objectURLs) {
    URL.revokeObjectURL(url);
  }
  _objectURLs.length = 0;
}

function createObjectURLScope() {
  const urls = [];
  return {
    create(blob) {
      const url = URL.createObjectURL(blob);
      urls.push(url);
      return url;
    },
    revokeAll() {
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }
      urls.length = 0;
    },
  };
}

// ---------- 格式化文件大小 ----------
function formatSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

// ---------- 估算 IndexedDB 存储大小 ----------
async function estimateStorage() {
  if ('storage' in navigator && 'estimate' in navigator.storage) {
    const estimate = await navigator.storage.estimate();
    return {
      usage: estimate.usage,
      quota: estimate.quota,
      usageFormatted: formatSize(estimate.usage),
      quotaFormatted: formatSize(estimate.quota),
    };
  }
  return null;
}

const _scriptPromises = new Map();

function ensureScript(src, globalName) {
  if (globalName && window[globalName]) return Promise.resolve(window[globalName]);
  if (_scriptPromises.has(src)) return _scriptPromises.get(src);

  const promise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-dynamic-src="${src}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(globalName ? window[globalName] : true), { once: true });
      existing.addEventListener('error', reject, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.dataset.dynamicSrc = src;
    script.onload = () => {
      if (globalName && !window[globalName]) {
        reject(new Error(`${globalName} is not available after loading ${src}`));
        return;
      }
      resolve(globalName ? window[globalName] : true);
    };
    script.onerror = () => reject(new Error(`Failed to load script: ${src}`));
    document.head.appendChild(script);
  });

  _scriptPromises.set(src, promise);
  return promise;
}

// ---------- 数据变更通知 ----------
const DATA_CHANGED_EVENT = 'wardrobe:data-changed';

function notifyDataChanged(detail = {}) {
  window.dispatchEvent(new CustomEvent(DATA_CHANGED_EVENT, { detail }));
}

function onDataChanged(handler) {
  window.addEventListener(DATA_CHANGED_EVENT, handler);
  return () => window.removeEventListener(DATA_CHANGED_EVENT, handler);
}

// ---------- 统一 Toast ----------
let _activeToast = null;

function showToast(text, options = {}) {
  const {
    position = 'center',
    closeTimeout = 2200,
  } = options;
  if (_activeToast) {
    try {
      _activeToast.close();
    } catch (error) {
      console.warn('[toast] close previous toast failed:', error);
    }
    _activeToast = null;
  }
  _activeToast = window.app.toast.create({
    text,
    position,
    closeTimeout,
    on: {
      closed() {
        if (_activeToast === this) _activeToast = null;
      },
    },
  });
  _activeToast.open();
  return _activeToast;
}

export {
  compressImage,
  createImageThumbnail,
  generateId,
  createObjectURL,
  createObjectURLScope,
  revokeAllObjectURLs,
  ensureScript,
  notifyDataChanged,
  onDataChanged,
  formatSize,
  estimateStorage,
  showToast,
};
