import { removeBackground } from '../lib/background-removal/index.mjs';

const BACKGROUND_REMOVAL_PUBLIC_PATH = new URL('../lib/background-removal-data/', import.meta.url).toString();

async function removeImageBackground(blob, options = {}) {
  const {
    progress,
  } = options;

  return removeBackground(blob, {
    publicPath: BACKGROUND_REMOVAL_PUBLIC_PATH,
    device: 'cpu',
    model: 'isnet_quint8',
    progress,
    output: {
      format: 'image/png',
      quality: 1,
      type: 'foreground',
    },
  });
}

async function compositeBlobOnWhite(blob, options = {}) {
  const {
    quality = 0.92,
  } = options;
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => {
      canvas.toBlob((nextBlob) => {
        if (nextBlob) resolve(nextBlob);
        else reject(new Error('composite to jpeg failed'));
      }, 'image/jpeg', quality);
    });
  } finally {
    bitmap.close && bitmap.close();
  }
}

export {
  removeImageBackground,
  compositeBlobOnWhite,
};
