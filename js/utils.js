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
  generateId,
  createObjectURL,
  revokeAllObjectURLs,
  formatSize,
  estimateStorage,
  showToast,
};
