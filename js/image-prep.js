import { showToast } from './utils.js';

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function renderEditorCanvas(canvas, imageBitmap, state) {
  const ctx = canvas.getContext('2d');
  const width = canvas.width;
  const height = canvas.height;
  ctx.clearRect(0, 0, width, height);
  if (state.fillBackground) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }

  const centerX = width / 2 + state.offsetX;
  const centerY = height / 2 + state.offsetY;
  const drawWidth = imageBitmap.width * state.scale;
  const drawHeight = imageBitmap.height * state.scale;

  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.rotate((state.rotation * Math.PI) / 180);
  ctx.drawImage(imageBitmap, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
  ctx.restore();
}

function coverScale(imageBitmap, rotation, targetWidth, targetHeight) {
  const radians = (rotation * Math.PI) / 180;
  const sin = Math.abs(Math.sin(radians));
  const cos = Math.abs(Math.cos(radians));
  const sourceWidth = imageBitmap.width * cos + imageBitmap.height * sin;
  const sourceHeight = imageBitmap.width * sin + imageBitmap.height * cos;
  return Math.max(targetWidth / sourceWidth, targetHeight / sourceHeight);
}

async function canvasToJpegBlob(canvas, quality = 0.9) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('canvas toBlob failed'));
    }, 'image/jpeg', quality);
  });
}

function blobToObjectURL(blob) {
  return URL.createObjectURL(blob);
}

async function chooseImageVariant(originalBlob) {
  return new Promise((resolve) => {
    const actions = window.app.actions.create({
      buttons: [
        { text: '处理完成', label: true },
        {
          text: '直接保存原图',
          bold: true,
          onClick: () => {
            actions.close();
            resolve(originalBlob);
          },
        },
        {
          text: '去背景预览',
          onClick: async () => {
            actions.close();
            const nextBlob = await openBackgroundRemovalPreview(originalBlob);
            resolve(nextBlob);
          },
        },
        {
          text: '取消本次图片',
          color: 'red',
          onClick: () => {
            actions.close();
            resolve(null);
          },
        },
      ],
      on: {
        closed() {
          actions.destroy();
        },
      },
    });
    actions.open();
  });
}

async function openBackgroundRemovalPreview(originalBlob) {
  const { removeImageBackground, compositeBlobOnWhite } = await import('./background-removal.js');
  let progressDialog = null;
  let progressTextEl = null;
  try {
    progressDialog = window.app.dialog.create({
      title: '正在去背景',
      text: '首次使用会初始化本地模型资源，请稍候…',
      content: `
        <div class="image-prep-progress">
          <div class="preloader color-blue"></div>
          <p class="image-prep-progress-text js-bg-progress">准备中…</p>
        </div>
      `,
      closeByBackdropClick: false,
      on: {
        closed(dialog) {
          dialog.destroy();
        },
      },
    });
    progressDialog.open();
    progressTextEl = progressDialog.el?.querySelector('.js-bg-progress') || null;

    const cutoutBlob = await removeImageBackground(originalBlob, {
      progress: (key, current, total) => {
        if (!progressTextEl) return;
        if (!total) {
          progressTextEl.textContent = `正在处理 ${key}…`;
          return;
        }
        const percent = Math.max(0, Math.min(100, Math.round((current / total) * 100)));
        progressTextEl.textContent = `正在处理 ${key}… ${percent}%`;
      },
    });

    if (progressDialog) {
      progressDialog.close();
      progressDialog = null;
    }

    return new Promise((resolve) => {
      const originalUrl = blobToObjectURL(originalBlob);
      const cutoutUrl = blobToObjectURL(cutoutBlob);
      const popupEl = document.createElement('div');
      popupEl.className = 'popup image-prep-popup image-result-popup';
      popupEl.innerHTML = `
        <div class="view">
          <div class="page">
            <div class="navbar">
              <div class="navbar-bg"></div>
              <div class="navbar-inner">
                <div class="left"><a class="link js-result-cancel">取消</a></div>
                <div class="title">去背景预览</div>
                <div class="right"></div>
              </div>
            </div>
            <div class="page-content image-prep-content">
              <div class="image-prep-head">
                <p class="image-prep-title">对比效果</p>
                <p class="image-prep-subtitle">确认要保留原图还是去背景后的版本。</p>
              </div>
              <div class="image-result-compare">
                <div class="card image-result-card">
                  <div class="card-content card-content-padding">
                    <p class="image-result-label">原图</p>
                    <div class="image-result-frame"><img src="${originalUrl}" alt=""></div>
                    <button class="button button-fill button-tonal js-keep-original">保留原图</button>
                  </div>
                </div>
                <div class="card image-result-card">
                  <div class="card-content card-content-padding">
                    <p class="image-result-label">去背景</p>
                    <div class="image-result-frame image-result-frame-cutout"><img src="${cutoutUrl}" alt=""></div>
                    <button class="button button-fill js-keep-cutout">保存抠图</button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      `;

      const popup = window.app.popup.create({
        el: popupEl,
        swipeToClose: false,
        closeByBackdropClick: false,
      });

      function cleanup() {
        URL.revokeObjectURL(originalUrl);
        URL.revokeObjectURL(cutoutUrl);
        popup.close();
      }

      popup.on('closed', () => {
        popup.destroy();
        popupEl.remove();
      });

      popupEl.addEventListener('click', async (clickEvent) => {
        if (clickEvent.target.closest('.js-keep-original')) {
          cleanup();
          resolve(originalBlob);
          return;
        }
        if (clickEvent.target.closest('.js-keep-cutout')) {
          window.app.preloader.show();
          try {
            const finalBlob = await compositeBlobOnWhite(cutoutBlob);
            cleanup();
            resolve(finalBlob);
          } catch (error) {
            console.error('[image-prep] 合成抠图失败:', error);
            showToast('抠图保存失败');
          } finally {
            window.app.preloader.hide();
          }
          return;
        }
        if (clickEvent.target.closest('.js-result-cancel')) {
          cleanup();
          resolve(null);
        }
      });

      popup.open();
    });
  } catch (error) {
    console.error('[image-prep] 去背景失败:', error);
    if (progressDialog) {
      progressDialog.close();
    }
    showToast('去背景失败，已保留原图');
    return originalBlob;
  }
}

async function openImageEditor(file, options = {}) {
  const {
    aspectRatio = 1,
    outputWidth = 1200,
    title = '裁剪图片',
    batchLabel = '',
    enableBackgroundRemoval = true,
  } = options;

  const imageBitmap = await createImageBitmap(file);
  const popupEl = document.createElement('div');
  popupEl.className = 'popup image-prep-popup';
  popupEl.innerHTML = `
    <div class="view">
      <div class="page">
        <div class="navbar">
          <div class="navbar-bg"></div>
          <div class="navbar-inner">
            <div class="left"><a class="link js-prep-cancel">取消</a></div>
            <div class="title">${title}</div>
            <div class="right"><a class="link js-prep-confirm">确定</a></div>
          </div>
        </div>
        <div class="page-content image-prep-content">
          <div class="image-prep-head">
            <p class="image-prep-title">${batchLabel || '调整构图后再保存'}</p>
            <p class="image-prep-subtitle">固定比例裁剪，可拖动、缩放与旋转；边框外露空也允许。</p>
          </div>
          <div class="image-prep-stage-wrap">
            <div class="image-prep-stage js-prep-stage">
              <canvas class="image-prep-canvas js-prep-canvas"></canvas>
            </div>
          </div>
          <div class="card image-prep-controls">
            <div class="card-content card-content-padding">
              <div class="image-prep-zoom-row">
                <span>缩放</span>
                <input class="range-slider js-prep-zoom" type="range" min="-100" max="100" step="1" value="0">
              </div>
              <div class="image-prep-zoom-row">
                <span class="image-prep-rotation-label">旋转 0°</span>
                <input class="range-slider js-prep-rotate-range" type="range" min="-45" max="45" step="1" value="0">
              </div>
              <p class="image-prep-hint">确认构图后，可直接保存原图，或先预览去背景效果再决定保留哪个版本。</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  const popup = window.app.popup.create({
    el: popupEl,
    swipeToClose: false,
    closeByBackdropClick: false,
  });

  document.body.appendChild(popupEl);

  return new Promise((resolve, reject) => {
    let destroyed = false;
    let pointerId = null;
    let dragStartX = 0;
    let dragStartY = 0;
    let stageRect = null;
    let minScale = 1;
    let baseRotation = 0;
    const state = {
      scale: 1,
      rotation: 0,
      offsetX: 0,
      offsetY: 0,
      zoomValue: 0,
    };

    const stageEl = popupEl.querySelector('.js-prep-stage');
    const canvasEl = popupEl.querySelector('.js-prep-canvas');
    const zoomInput = popupEl.querySelector('.js-prep-zoom');
    const rotateInput = popupEl.querySelector('.js-prep-rotate-range');
    const rotationLabelEl = popupEl.querySelector('.image-prep-rotation-label');

    function cleanup() {
      if (destroyed) return;
      destroyed = true;
      imageBitmap.close && imageBitmap.close();
      popup.close();
    }

    function getStageSize() {
      const width = Math.min(window.innerWidth - 32, 420);
      const height = Math.round(width / aspectRatio);
      return { width, height };
    }

    function getDrawBounds() {
      const radians = (state.rotation * Math.PI) / 180;
      const sin = Math.abs(Math.sin(radians));
      const cos = Math.abs(Math.cos(radians));
      return {
        width: (imageBitmap.width * cos + imageBitmap.height * sin) * state.scale,
        height: (imageBitmap.width * sin + imageBitmap.height * cos) * state.scale,
      };
    }

    function clampOffsets() {
      const { width, height } = stageRect || canvasEl;
      const draw = getDrawBounds();
      const limitX = Math.max(0, (draw.width - width) / 2);
      const limitY = Math.max(0, (draw.height - height) / 2);
      state.offsetX = clamp(state.offsetX, -limitX, limitX);
      state.offsetY = clamp(state.offsetY, -limitY, limitY);
    }

    function updateZoomInput() {
      zoomInput.value = String(Math.round(clamp(state.zoomValue, -100, 100)));
    }

    function applyZoomValue() {
      state.scale = minScale * (1 + state.zoomValue / 150);
    }

    function updateRotationUi() {
      const sliderRotation = clamp(state.rotation - baseRotation, -45, 45);
      rotateInput.value = String(Math.round(sliderRotation));
      rotationLabelEl.textContent = `旋转 ${Math.round(sliderRotation)}°`;
    }

    function drawPreview() {
      renderEditorCanvas(canvasEl, imageBitmap, { ...state, fillBackground: false });
    }

    function syncStage() {
      const size = getStageSize();
      stageEl.style.width = `${size.width}px`;
      stageEl.style.height = `${size.height}px`;
      canvasEl.width = size.width;
      canvasEl.height = size.height;
      stageRect = { width: size.width, height: size.height };
      minScale = coverScale(imageBitmap, 0, size.width, size.height);
      applyZoomValue();
      clampOffsets();
      updateZoomInput();
      updateRotationUi();
      drawPreview();
    }

    function resetState() {
      baseRotation = 0;
      state.rotation = 0;
      state.offsetX = 0;
      state.offsetY = 0;
      state.zoomValue = 0;
      minScale = coverScale(imageBitmap, 0, stageRect.width, stageRect.height);
      applyZoomValue();
      updateZoomInput();
      updateRotationUi();
      drawPreview();
    }

    async function confirm() {
      try {
        const outputHeight = Math.round(outputWidth / aspectRatio);
        const exportCanvas = document.createElement('canvas');
        exportCanvas.width = outputWidth;
        exportCanvas.height = outputHeight;

        const exportState = {
          scale: state.scale * (outputWidth / stageRect.width),
          rotation: state.rotation,
          offsetX: state.offsetX * (outputWidth / stageRect.width),
          offsetY: state.offsetY * (outputHeight / stageRect.height),
          fillBackground: true,
        };

        renderEditorCanvas(exportCanvas, imageBitmap, exportState);
        const blob = await canvasToJpegBlob(exportCanvas, 0.9);
        const finalBlob = enableBackgroundRemoval ? await chooseImageVariant(blob) : blob;
        cleanup();
        resolve(finalBlob);
      } catch (error) {
        console.error('[image-prep] 导出失败:', error);
        showToast('图片处理失败');
      }
    }

    function cancel() {
      cleanup();
      resolve(null);
    }

    function handlePointerDown(pointerEvent) {
      pointerId = pointerEvent.pointerId;
      dragStartX = pointerEvent.clientX - state.offsetX;
      dragStartY = pointerEvent.clientY - state.offsetY;
      stageEl.setPointerCapture(pointerId);
    }

    function handlePointerMove(pointerEvent) {
      if (pointerId !== pointerEvent.pointerId) return;
      state.offsetX = pointerEvent.clientX - dragStartX;
      state.offsetY = pointerEvent.clientY - dragStartY;
      clampOffsets();
      drawPreview();
    }

    function handlePointerEnd(pointerEvent) {
      if (pointerId !== pointerEvent.pointerId) return;
      stageEl.releasePointerCapture(pointerId);
      pointerId = null;
    }

    popupEl.addEventListener('click', (clickEvent) => {
      if (clickEvent.target.closest('.js-prep-cancel')) {
        cancel();
        return;
      }
      if (clickEvent.target.closest('.js-prep-confirm')) {
        confirm();
        return;
      }
    });

    zoomInput.addEventListener('input', () => {
      state.zoomValue = Number(zoomInput.value);
      applyZoomValue();
      clampOffsets();
      updateZoomInput();
      drawPreview();
    });

    rotateInput.addEventListener('input', () => {
      state.rotation = baseRotation + Number(rotateInput.value);
      applyZoomValue();
      clampOffsets();
      updateZoomInput();
      updateRotationUi();
      drawPreview();
    });

    stageEl.addEventListener('pointerdown', handlePointerDown);
    stageEl.addEventListener('pointermove', handlePointerMove);
    stageEl.addEventListener('pointerup', handlePointerEnd);
    stageEl.addEventListener('pointercancel', handlePointerEnd);
    window.addEventListener('resize', syncStage);

    popup.on('closed', () => {
      window.removeEventListener('resize', syncStage);
      popup.destroy();
      popupEl.remove();
      if (!destroyed) {
        destroyed = true;
        imageBitmap.close && imageBitmap.close();
        reject(new Error('image prep closed unexpectedly'));
      }
    });

    popup.open();
    syncStage();
    resetState();
  });
}

async function prepareImages(files, options = {}) {
  const results = [];
  for (let index = 0; index < files.length; index += 1) {
    const prepared = await openImageEditor(files[index], {
      ...options,
      batchLabel: files.length > 1 ? `第 ${index + 1} / ${files.length} 张` : '',
    });
    if (!prepared) break;
    results.push(prepared);
  }
  return results;
}

export {
  prepareImages,
  openImageEditor,
};
