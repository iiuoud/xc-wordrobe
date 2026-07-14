import { getItemsByType, getTypesByScope, getType, put, putType } from '../db.js';
import { createImageThumbnail, createObjectURLScope, ensureScript, generateId, notifyDataChanged, showToast } from '../utils.js';

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function frameToTransform(frame) {
  return `translate(${frame.translate[0]}px, ${frame.translate[1]}px) rotate(${frame.rotate}deg) scale(${frame.scale[0]}, ${frame.scale[1]})`;
}

function loadImageElement(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = url;
  });
}

export default function createOutfitEditorPage() {
  return {
    content: `
      <div class="page" data-name="outfit-editor">
        <div class="navbar">
          <div class="navbar-bg"></div>
          <div class="navbar-inner">
            <div class="left"><a class="link back js-back-outfit"><i class="icon icon-back"></i></a></div>
            <div class="title">新建搭配</div>
            <div class="right js-outfit-navbar-right"><a class="link js-save-outfit">保存</a></div>
          </div>
        </div>
        <div class="page-content outfit-editor-page-content">
          <div class="outfit-editor-layout">
            <div class="outfit-canvas-stage js-outfit-stage">
              <div class="outfit-canvas js-outfit-canvas"></div>
              <div class="outfit-export-mask js-outfit-export-frame">
                <div class="outfit-export-frame"></div>
              </div>
              <div class="outfit-canvas-empty js-outfit-empty">
                <i class="f7-icons">sparkles</i>
                <span>先从下方面板点几件单品加入画布</span>
              </div>
            </div>
          </div>
          <div class="outfit-bottom-sheet js-outfit-sheet">
            <div class="outfit-bottom-sheet-handle js-toggle-sheet">
              <div class="outfit-bottom-sheet-grabber"></div>
            </div>
            <div class="outfit-bottom-sheet-body">
              <div class="outfit-chip-row js-outfit-type-chips"></div>
              <div class="detail-grid outfit-panel-grid js-outfit-item-grid"></div>
            </div>
          </div>
        </div>
      </div>
    `,
    on: {
      async pageInit(event, page) {
        const pageEl = page.el;
        const router = page.route?.router || page.router;
        const stageEl = pageEl.querySelector('.js-outfit-stage');
        const canvasEl = pageEl.querySelector('.js-outfit-canvas');
        const emptyEl = pageEl.querySelector('.js-outfit-empty');
        const exportFrameEl = pageEl.querySelector('.js-outfit-export-frame');
        const chipsEl = pageEl.querySelector('.js-outfit-type-chips');
        const gridEl = pageEl.querySelector('.js-outfit-item-grid');
        const sheetEl = pageEl.querySelector('.js-outfit-sheet');
        const navbarRightEl = pageEl.querySelector('.js-outfit-navbar-right');

        let itemTypes = [];
        let panelType = '';
        const itemsByType = {};
        const itemUrlMap = new Map();
        const layers = [];
        const frames = new Map();
        let selectedLayerId = null;
        let sheetExpanded = false;
        let moveable = null;
        const objectUrls = createObjectURLScope();
        pageEl.__outfitEditorObjectUrls = objectUrls;

        function navigateToOutfitHome() {
          window.__wardrobeNavState?.updateActiveTab('outfit');
          window.__wardrobeNavState?.updateStoredRoute('outfit', '/');
          router.navigate('/', { reloadCurrent: true, ignoreCache: true });
        }

        async function loadData() {
          itemTypes = await getTypesByScope('item');
          panelType = itemTypes[0]?.name || '';
          await loadItemsForType(panelType);
        }

        async function loadItemsForType(typeName) {
          if (!typeName || itemsByType[typeName]) return;
          const items = await getItemsByType(typeName);
          itemsByType[typeName] = items;
          for (const item of items) {
            if (!itemUrlMap.has(item.id)) itemUrlMap.set(item.id, objectUrls.create(item.thumb || item.image));
          }
        }

        function getLayerById(layerId) {
          return layers.find((layer) => layer.id === layerId) || null;
        }

        function getLayerEl(layerId) {
          return canvasEl.querySelector(`.js-outfit-layer[data-layer-id="${layerId}"]`);
        }

        function selectedLayer() {
          return selectedLayerId ? getLayerById(selectedLayerId) : null;
        }

        function applyFrame(layerId) {
          const layerEl = getLayerEl(layerId);
          const frame = frames.get(layerId);
          if (!layerEl || !frame) return;
          layerEl.style.transform = frameToTransform(frame);
        }

        function renderToolbar() {
          navbarRightEl.innerHTML = `
            ${selectedLayer() ? '<a class="link color-red js-remove-layer"><i class="f7-icons">trash</i></a>' : ''}
            <a class="link js-save-outfit">保存</a>
          `;
        }

        function refreshSelection() {
          canvasEl.querySelectorAll('.js-outfit-layer').forEach((layerEl) => {
            layerEl.classList.toggle('selected', layerEl.dataset.layerId === selectedLayerId);
          });
          if (moveable) {
            moveable.target = selectedLayerId ? getLayerEl(selectedLayerId) : null;
            moveable.updateRect();
          }
          renderToolbar();
        }

        function renderSheetState() {
          sheetEl.classList.toggle('expanded', sheetExpanded);
        }

        function renderPanel() {
          chipsEl.innerHTML = itemTypes.map((type) => `
            <a class="chip chip-outline js-switch-outfit-type${type.name === panelType ? ' color-blue' : ''}" data-type="${escapeHtml(type.name)}">
              <div class="chip-label">${escapeHtml(type.name)}</div>
            </a>
          `).join('');

          const items = itemsByType[panelType] || [];
          gridEl.innerHTML = items.length ? items.map((item) => `
            <div class="detail-grid-item js-add-outfit-item" data-item-id="${item.id}" title="${escapeHtml(panelType)}">
              <img src="${itemUrlMap.get(item.id)}" alt="">
            </div>
          `).join('') : `
            <div class="app-empty outfit-panel-empty">
              <div class="block block-strong inset">
                <div class="app-empty-icon"><i class="f7-icons">tray</i></div>
                <p class="app-empty-title">这个分类还没有衣服</p>
                <p class="app-empty-text">先去衣橱里补充单品，再回来排版搭配。</p>
              </div>
            </div>
          `;
        }

        function renderCanvas() {
          canvasEl.innerHTML = layers.map((layer) => {
            const frame = frames.get(layer.id);
            return `
              <div
                class="outfit-layer js-outfit-layer${layer.id === selectedLayerId ? ' selected' : ''}"
                data-layer-id="${layer.id}"
                style="width:${layer.width}px;height:${layer.height}px;transform:${frameToTransform(frame)};"
              >
                <img src="${layer.url}" alt="" draggable="false">
              </div>
            `;
          }).join('');
          emptyEl.style.display = layers.length ? 'none' : '';
          refreshSelection();
        }

        function renderAll() {
          renderToolbar();
          renderSheetState();
          renderPanel();
          renderCanvas();
        }

        function addLayer(itemId) {
          const item = Object.values(itemsByType).flat().find((entry) => entry.id === itemId);
          if (!item) return;
          const stageRect = stageEl.getBoundingClientRect();
          const size = Math.max(88, Math.round(stageRect.width * 0.32));
          const layerId = generateId();
          layers.push({
            id: layerId,
            itemId,
            url: objectUrls.create(item.image),
            width: size,
            height: size,
          });
          frames.set(layerId, {
            translate: [
              Math.round((stageRect.width - size) / 2),
              Math.round((stageRect.height - size) / 2),
            ],
            rotate: 0,
            scale: [1, 1],
          });
          selectedLayerId = layerId;
          renderCanvas();
        }

        function removeSelectedLayer() {
          if (!selectedLayerId) return;
          const index = layers.findIndex((layer) => layer.id === selectedLayerId);
          if (index < 0) return;
          layers.splice(index, 1);
          frames.delete(selectedLayerId);
          selectedLayerId = layers[layers.length - 1]?.id || null;
          renderCanvas();
        }

        async function ensureOutfitType(typeName) {
          const exists = await getType('outfit', typeName);
          if (exists) return true;
          const outfitTypes = await getTypesByScope('outfit');
          await putType({
            name: typeName,
            scope: 'outfit',
            sortOrder: outfitTypes.length + 1,
          });
          notifyDataChanged({ scope: 'outfit', source: 'type-create' });
          return true;
        }

        async function saveAsOutfit(typeName) {
          const nextType = typeName?.trim();
          if (!nextType) return;
          if (!layers.length) {
            showToast('请先加入至少一件单品');
            return;
          }

          const ensured = await ensureOutfitType(nextType);
          if (!ensured) return;
          window.app.preloader.show();
          try {
            selectedLayerId = null;
            refreshSelection();
            const stageRect = stageEl.getBoundingClientRect();
            const exportRect = exportFrameEl.getBoundingClientRect();
            const exportOffsetX = exportRect.left - stageRect.left;
            const exportOffsetY = exportRect.top - stageRect.top;
            const exportWidth = exportRect.width;
            const exportHeight = exportRect.height;
            const exportScale = 2;
            const exportCanvas = document.createElement('canvas');
            exportCanvas.width = Math.max(1, Math.round(exportWidth * exportScale));
            exportCanvas.height = Math.max(1, Math.round(exportHeight * exportScale));
            const ctx = exportCanvas.getContext('2d');
            ctx.scale(exportScale, exportScale);
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, exportWidth, exportHeight);

            const loadedImages = await Promise.all(layers.map((layer) => loadImageElement(layer.url)));
            layers.forEach((layer, index) => {
              const frame = frames.get(layer.id);
              const image = loadedImages[index];
              if (!frame || !image) return;
              ctx.save();
              ctx.translate(
                frame.translate[0] + (layer.width / 2) - exportOffsetX,
                frame.translate[1] + (layer.height / 2) - exportOffsetY
              );
              ctx.rotate((frame.rotate * Math.PI) / 180);
              ctx.scale(frame.scale[0], frame.scale[1]);
              ctx.drawImage(image, -layer.width / 2, -layer.height / 2, layer.width, layer.height);
              ctx.restore();
            });

            const blob = await new Promise((resolve) => exportCanvas.toBlob(resolve, 'image/jpeg', 0.92));
            await put('outfits', {
              id: generateId(),
              type: nextType,
              createdAt: Date.now(),
              image: blob,
              thumb: await createImageThumbnail(blob),
            });
            notifyDataChanged({ scope: 'outfit', source: 'outfit-create' });
            showToast('搭配已保存');
            navigateToOutfitHome();
          } catch (saveError) {
            console.error('[outfit-editor] 保存失败:', saveError);
            showToast('保存失败');
          } finally {
            window.app.preloader.hide();
          }
        }

        async function showSaveActions() {
          const outfitTypes = await getTypesByScope('outfit');
          const buttons = outfitTypes.map((type) => ({
            text: `保存到 ${type.name}`,
            onClick: () => saveAsOutfit(type.name),
          }));
          buttons.unshift({ text: '选择分类', label: true });
          buttons.push({
            text: '新建分类',
            bold: true,
            onClick: () => {
              window.app.dialog.prompt('输入搭配分类名称', async (value) => {
                await saveAsOutfit(value);
              });
            },
          });
          buttons.push({ text: '取消', color: 'red' });
          window.app.actions.create({ buttons }).open();
        }

        function setupMoveable() {
          moveable = new window.Moveable(stageEl, {
            target: null,
            container: stageEl,
            draggable: true,
            scalable: true,
            rotatable: true,
            pinchable: ['draggable', 'scalable', 'rotatable'],
            origin: false,
            edge: false,
            snappable: false,
            keepRatio: false,
          });

          moveable.on('dragStart', ({ target, set }) => {
            const frame = frames.get(target.dataset.layerId);
            if (frame) set(frame.translate);
          });

          moveable.on('drag', ({ target, beforeTranslate }) => {
            const layerId = target.dataset.layerId;
            const frame = frames.get(layerId);
            const layer = getLayerById(layerId);
            if (!frame || !layer) return;
            frame.translate = [
              clamp(beforeTranslate[0], -(layer.width * 0.35), stageEl.clientWidth - (layer.width * 0.2)),
              clamp(beforeTranslate[1], -(layer.height * 0.35), stageEl.clientHeight - (layer.height * 0.2)),
            ];
            applyFrame(layerId);
          });

          moveable.on('scaleStart', ({ target, set, dragStart }) => {
            const frame = frames.get(target.dataset.layerId);
            if (!frame) return;
            set(frame.scale);
            if (dragStart) dragStart.set(frame.translate);
          });

          moveable.on('scale', ({ target, scale, drag }) => {
            const layerId = target.dataset.layerId;
            const frame = frames.get(layerId);
            const layer = getLayerById(layerId);
            if (!frame || !layer) return;
            frame.scale = [clamp(scale[0], 0.4, 3), clamp(scale[1], 0.4, 3)];
            if (drag) {
              frame.translate = [
                clamp(drag.beforeTranslate[0], -(layer.width * 0.35), stageEl.clientWidth - (layer.width * 0.2)),
                clamp(drag.beforeTranslate[1], -(layer.height * 0.35), stageEl.clientHeight - (layer.height * 0.2)),
              ];
            }
            applyFrame(layerId);
          });

          moveable.on('rotateStart', ({ target, set, dragStart }) => {
            const frame = frames.get(target.dataset.layerId);
            if (!frame) return;
            set(frame.rotate);
            if (dragStart) dragStart.set(frame.translate);
          });

          moveable.on('rotate', ({ target, beforeRotate, drag }) => {
            const layerId = target.dataset.layerId;
            const frame = frames.get(layerId);
            const layer = getLayerById(layerId);
            if (!frame || !layer) return;
            frame.rotate = beforeRotate;
            if (drag) {
              frame.translate = [
                clamp(drag.beforeTranslate[0], -(layer.width * 0.35), stageEl.clientWidth - (layer.width * 0.2)),
                clamp(drag.beforeTranslate[1], -(layer.height * 0.35), stageEl.clientHeight - (layer.height * 0.2)),
              ];
            }
            applyFrame(layerId);
          });

          pageEl.__outfitMoveable = moveable;
        }

        async function handleClick(clickEvent) {
          if (clickEvent.target.closest('.js-back-outfit')) {
            clickEvent.preventDefault();
            navigateToOutfitHome();
            return;
          }
          if (clickEvent.target.closest('.js-save-outfit')) {
            showSaveActions();
            return;
          }
          if (clickEvent.target.closest('.js-toggle-sheet')) {
            sheetExpanded = !sheetExpanded;
            renderSheetState();
            return;
          }

          const typeChip = clickEvent.target.closest('.js-switch-outfit-type');
          if (typeChip) {
            panelType = typeChip.dataset.type;
            await loadItemsForType(panelType);
            renderPanel();
            return;
          }

          const addItem = clickEvent.target.closest('.js-add-outfit-item');
          if (addItem) {
            addLayer(addItem.dataset.itemId);
            return;
          }

          const layerEl = clickEvent.target.closest('.js-outfit-layer');
          if (layerEl) {
            selectedLayerId = layerEl.dataset.layerId;
            refreshSelection();
            return;
          }

          if (clickEvent.target.closest('.js-remove-layer')) {
            clickEvent.preventDefault();
            removeSelectedLayer();
            return;
          }

          if (!clickEvent.target.closest('.outfit-bottom-sheet')) {
            selectedLayerId = null;
            refreshSelection();
          }
        }

        pageEl.__outfitEditorClick = handleClick;
        pageEl.addEventListener('click', handleClick);

        await Promise.all([
          loadData(),
          ensureScript('./lib/moveable.min.js', 'Moveable'),
        ]);
        renderAll();
        setupMoveable();
      },
      pageBeforeRemove(event, page) {
        if (page.el.__outfitEditorClick) {
          page.el.removeEventListener('click', page.el.__outfitEditorClick);
        }
        if (page.el.__outfitMoveable) {
          page.el.__outfitMoveable.destroy();
        }
        if (page.el.__outfitEditorObjectUrls) page.el.__outfitEditorObjectUrls.revokeAll();
        page.el.__outfitEditorClick = null;
        page.el.__outfitMoveable = null;
        page.el.__outfitEditorObjectUrls = null;
      },
    },
  };
}
