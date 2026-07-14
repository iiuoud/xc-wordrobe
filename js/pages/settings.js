// ===== 设置页组件 =====
import { getAll, putAll, removeAll, putTypes } from '../db.js';
import { ensureScript, estimateStorage, notifyDataChanged, showToast } from '../utils.js';

function mimeTypeToExtension(mimeType, fallback = 'bin') {
  if (!mimeType) return fallback;
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/jpeg') return 'jpg';
  if (mimeType === 'image/webp') return 'webp';
  return fallback;
}

async function saveBlobToDisk(blob, filename) {
  if (window.showSaveFilePicker && window.isSecureContext) {
    const handle = await window.showSaveFilePicker({
      suggestedName: filename,
      types: [{
        description: 'ZIP Archive',
        accept: {
          'application/zip': ['.zip'],
        },
      }],
    });
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
    return { method: 'picker' };
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  return { method: 'download', url };
}

function renderStats(stats) {
  const rows = [
    ['衣服件数', `${stats.items} 件`, 'tray_full'],
    ['搭配套数', `${stats.outfits} 套`, 'square_on_square'],
    ['衣服分类', `${stats.itemTypes} 个`, 'tag'],
    ['搭配分类', `${stats.outfitTypes} 个`, 'tag'],
  ];
  if (stats.storage) rows.push(['已用存储', stats.storage.usageFormatted, 'gearshape']);

  return `
    <div class="app-section">
      <div class="block-title">数据统计</div>
      <div class="list inset list-strong-ios list-dividers-ios media-list app-settings-list">
        <ul>
          ${rows.map(([label, value, icon]) => `
            <li>
              <div class="item-content">
                <div class="item-media"><i class="f7-icons color-blue">${icon}</i></div>
                <div class="item-inner">
                  <div class="item-title">${label}</div>
                  <div class="item-after">${value}</div>
                </div>
              </div>
            </li>
          `).join('')}
        </ul>
      </div>
    </div>
    <div class="app-section">
      <div class="block-title">数据管理</div>
      <div class="card app-action-card">
        <div class="card-content card-content-padding">
          <p class="detail-action-hint">导出会打包衣橱、搭配和分类数据；导入支持覆盖和拼接两种模式。</p>
          <div class="app-button-stack">
            <button class="button button-fill button-large js-export-data">
              <i class="f7-icons app-button-icon">square_arrow_up</i>
              <span>导出数据 (ZIP)</span>
            </button>
            <button class="button button-tonal button-large color-green js-import-data">
              <i class="f7-icons app-button-icon">square_arrow_down</i>
              <span>导入数据 (ZIP)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
    <div class="app-section">
      <div class="block-title">关于</div>
      <div class="list inset list-strong-ios list-dividers-ios media-list app-settings-list">
        <ul>
          <li>
            <div class="item-content">
              <div class="item-media"><i class="f7-icons color-blue">info_circle_fill</i></div>
              <div class="item-inner">
                <div class="item-title">衣橱 v1.0</div>
                <div class="item-text">纯本地存储、零服务器、完全离线可用。</div>
              </div>
            </div>
          </li>
          <li>
            <div class="item-content">
              <div class="item-media"><i class="f7-icons color-orange">exclamationmark_circle_fill</i></div>
              <div class="item-inner">
                <div class="item-title">备份建议</div>
                <div class="item-text">数据存储在当前设备上，建议定期导出 ZIP 备份。</div>
              </div>
            </div>
          </li>
        </ul>
      </div>
    </div>
  `;
}

export default function createSettingsPage() {
  return {
    content: `
      <div class="page" data-name="settings-page">
        <div class="navbar">
          <div class="navbar-bg"></div>
          <div class="navbar-inner">
            <div class="title">设置</div>
          </div>
        </div>
        <div class="page-content"></div>
      </div>
    `,
    on: {
      pageInit(event, page) {
        const pageEl = page.el;
        const pageContentEl = pageEl.querySelector('.page-content');
        const importInput = document.getElementById('importInput');

        async function loadStats() {
          const items = await getAll('items');
          const outfits = await getAll('outfits');
          const types = await getAll('types');
          const storage = await estimateStorage();
          pageContentEl.innerHTML = renderStats({
            items: items.length,
            outfits: outfits.length,
            itemTypes: types.filter((type) => type.scope === 'item').length,
            outfitTypes: types.filter((type) => type.scope === 'outfit').length,
            storage,
          });
        }

        async function doExport() {
          await ensureScript('./lib/jszip.min.js', 'JSZip');
          const items = await getAll('items');
          const outfits = await getAll('outfits');
          const types = await getAll('types');
          if (!items.length && !outfits.length) {
            showToast('没有可导出的数据');
            return;
          }
          window.app.preloader.show();
          try {
            const zip = new JSZip();
            const itemMeta = [];
            const outfitMeta = [];

            for (const item of items) {
              const mimeType = item.image?.type || 'image/png';
              const file = `images/${item.id}.${mimeTypeToExtension(mimeType, 'png')}`;
              zip.file(file, await item.image.arrayBuffer());
              const meta = { id: item.id, type: item.type, createdAt: item.createdAt, file, mimeType };
              if (item.thumb) {
                const thumbMimeType = item.thumb.type || 'image/jpeg';
                const thumbFile = `thumbs/${item.id}.${mimeTypeToExtension(thumbMimeType, 'jpg')}`;
                zip.file(thumbFile, await item.thumb.arrayBuffer());
                meta.thumbFile = thumbFile;
                meta.thumbMimeType = thumbMimeType;
              }
              itemMeta.push(meta);
            }

            for (const outfit of outfits) {
              const mimeType = outfit.image?.type || 'image/jpeg';
              const file = `images/${outfit.id}.${mimeTypeToExtension(mimeType, 'jpg')}`;
              zip.file(file, await outfit.image.arrayBuffer());
              const meta = { id: outfit.id, type: outfit.type, createdAt: outfit.createdAt, file, mimeType };
              if (outfit.thumb) {
                const thumbMimeType = outfit.thumb.type || 'image/jpeg';
                const thumbFile = `thumbs/${outfit.id}.${mimeTypeToExtension(thumbMimeType, 'jpg')}`;
                zip.file(thumbFile, await outfit.thumb.arrayBuffer());
                meta.thumbFile = thumbFile;
                meta.thumbMimeType = thumbMimeType;
              }
              outfitMeta.push(meta);
            }

            zip.file('data.json', JSON.stringify({
              version: 1,
              exportedAt: Date.now(),
              types: types.map((type) => ({ name: type.name, scope: type.scope, sortOrder: type.sortOrder })),
              items: itemMeta,
              outfits: outfitMeta,
            }));

            const blob = await zip.generateAsync({ type: 'blob' });
            const filename = `wardrobe-export-${Date.now()}.zip`;
            const result = await saveBlobToDisk(blob, filename);
            if (result.method === 'download' && result.url) {
              setTimeout(() => URL.revokeObjectURL(result.url), 10000);
              showToast(`已触发下载：${filename}；若没看到文件，请检查浏览器下载栏`, { closeTimeout: 3200 });
            }
            showToast(`已导出 ${items.length} 件衣服，${outfits.length} 套搭配`);
          } catch (error) {
            console.error('[settings] 导出失败:', error);
            showToast('导出失败');
          } finally {
            window.app.preloader.hide();
          }
        }

        async function processImport(data, zip, mode) {
          window.app.preloader.show();
          try {
            if (mode === 'overwrite') {
              const existingItems = await getAll('items');
              const existingOutfits = await getAll('outfits');
              const existingTypes = await getAll('types');
              if (existingItems.length) await removeAll('items', existingItems.map((item) => item.id));
              if (existingOutfits.length) await removeAll('outfits', existingOutfits.map((outfit) => outfit.id));
              if (existingTypes.length) await removeAll('types', existingTypes.map((type) => type.id));
            }

            const existingItemIds = new Set((await getAll('items')).map((item) => item.id));
            const existingOutfitIds = new Set((await getAll('outfits')).map((item) => item.id));
            const existingTypeKeys = new Set((await getAll('types')).map((type) => `${type.scope}::${type.name}`));
            let importedItems = 0;
            let importedOutfits = 0;
            let skipped = 0;

            if (data.types?.length) {
              const nextTypes = data.types.filter((type) => !existingTypeKeys.has(`${type.scope}::${type.name}`));
              if (nextTypes.length) await putTypes(nextTypes);
            }

            if (data.items?.length) {
              const nextItems = [];
              for (const meta of data.items) {
                if (mode === 'merge' && existingItemIds.has(meta.id)) {
                  skipped += 1;
                  continue;
                }
                const file = zip.file(meta.file);
                if (!file) continue;
                const nextItem = {
                  id: meta.id,
                  type: meta.type || '',
                  createdAt: meta.createdAt || Date.now(),
                  image: new Blob([await file.async('arraybuffer')], { type: meta.mimeType || 'image/png' }),
                };
                const thumbFile = meta.thumbFile ? zip.file(meta.thumbFile) : null;
                if (thumbFile) {
                  nextItem.thumb = new Blob([await thumbFile.async('arraybuffer')], { type: meta.thumbMimeType || 'image/jpeg' });
                }
                nextItems.push(nextItem);
                importedItems += 1;
              }
              if (nextItems.length) await putAll('items', nextItems);
            }

            if (data.outfits?.length) {
              const nextOutfits = [];
              for (const meta of data.outfits) {
                if (mode === 'merge' && existingOutfitIds.has(meta.id)) {
                  skipped += 1;
                  continue;
                }
                const file = zip.file(meta.file);
                if (!file) continue;
                const nextOutfit = {
                  id: meta.id,
                  type: meta.type || '',
                  createdAt: meta.createdAt || Date.now(),
                  image: new Blob([await file.async('arraybuffer')], { type: meta.mimeType || 'image/jpeg' }),
                };
                const thumbFile = meta.thumbFile ? zip.file(meta.thumbFile) : null;
                if (thumbFile) {
                  nextOutfit.thumb = new Blob([await thumbFile.async('arraybuffer')], { type: meta.thumbMimeType || 'image/jpeg' });
                }
                nextOutfits.push(nextOutfit);
                importedOutfits += 1;
              }
              if (nextOutfits.length) await putAll('outfits', nextOutfits);
            }

            let message = `已导入 ${importedItems} 件新衣服，${importedOutfits} 套新搭配`;
            if (skipped) message += `（${skipped} 条已跳过）`;
            if (!importedItems && !importedOutfits && mode === 'merge') message = '所有数据已存在';
            notifyDataChanged({ scope: 'all', source: 'import' });
            showToast(message, { closeTimeout: 2600 });
            loadStats();
          } catch (error) {
            console.error('[settings] 导入失败:', error);
            showToast('导入失败');
          } finally {
            window.app.preloader.hide();
          }
        }

        async function doImport(file) {
          try {
            await ensureScript('./lib/jszip.min.js', 'JSZip');
            const zip = await JSZip.loadAsync(file);
            const manifest = zip.file('data.json');
            if (!manifest) {
              showToast('无效文件');
              return;
            }
            const data = JSON.parse(await manifest.async('string'));
            if (!(data.items?.length || data.outfits?.length)) {
              showToast('没有数据');
              return;
            }
            window.app.actions.create({
              buttons: [
                { text: '覆盖导入', bold: true, onClick: () => processImport(data, zip, 'overwrite') },
                { text: '拼接导入', onClick: () => processImport(data, zip, 'merge') },
                { text: '取消', color: 'red' },
              ],
            }).open();
          } catch (error) {
            console.error('[settings] ZIP 解析失败:', error);
            showToast('导入失败');
          }
        }

        function handleClick(event) {
          if (event.target.closest('.js-export-data')) {
            doExport();
            return;
          }
          if (event.target.closest('.js-import-data') && importInput) {
            importInput.click();
          }
        }

        function handleImportChange(event) {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) doImport(file);
        }

        pageEl.__settingsClickHandler = handleClick;
        pageEl.addEventListener('click', handleClick);
        if (importInput) {
          pageEl.__settingsImportHandler = handleImportChange;
          importInput.addEventListener('change', handleImportChange);
        }

        loadStats();
      },
      pageBeforeRemove(event, page) {
        const importInput = document.getElementById('importInput');
        page.el.removeEventListener('click', page.el.__settingsClickHandler);
        if (importInput && page.el.__settingsImportHandler) {
          importInput.removeEventListener('change', page.el.__settingsImportHandler);
        }
        page.el.__settingsClickHandler = null;
        page.el.__settingsImportHandler = null;
      },
    },
  };
}
