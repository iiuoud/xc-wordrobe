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

export {
  removeImageBackground,
};
