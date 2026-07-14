// ===== 详情页组件 =====
import { put, removeAll, getTypesByScope, getItemsByType, getType, putType, removeType } from '../db.js';
import { createImageThumbnail, createObjectURLScope, generateId, notifyDataChanged, showToast } from '../utils.js';
import { prepareImages } from '../image-prep.js';

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderEmpty(icon, text, actions = '') {
  return `
    <div class="app-empty">
      <div class="block block-strong inset">
        <div class="app-empty-icon"><i class="f7-icons">${icon}</i></div>
        <p class="app-empty-title">还没有内容</p>
        <p class="app-empty-text">${text}</p>
        ${actions}
      </div>
    </div>
  `;
}

function renderItemsGrid(items, options = {}) {
  const { selectable = false, selectedItems = new Set(), clickable = false } = options;
  const createUrl = options.createUrl || URL.createObjectURL;
  return `
    <div class="detail-grid">
      ${items.map((item, index) => `
        <div
          class="detail-grid-item${selectable && selectedItems.has(item.id) ? ' selected' : ''}${clickable ? ' js-open-photo' : ''}${selectable ? ' js-toggle-select' : ''}"
          data-id="${escapeHtml(item.id)}"
          data-index="${index}"
        >
          <img src="${createUrl(item.thumb || item.image)}" alt="">
          ${selectable ? `<div class="select-overlay">${selectedItems.has(item.id) ? '<i class="f7-icons" style="font-size:14px;">checkmark_alt</i>' : ''}</div>` : ''}
        </div>
      `).join('')}
    </div>
  `;
}

function renderActionButton({
  action,
  text,
  icon,
  color = '',
  tonal = false,
  outline = false,
  disabled = false,
}) {
  const classNames = [
    'button',
    'button-large',
    outline ? 'button-outline' : (tonal ? 'button-tonal' : 'button-fill'),
    color ? `color-${color}` : '',
    disabled ? 'button-disabled' : '',
    action,
  ].filter(Boolean).join(' ');

  return `
    <button class="${classNames}">
      <i class="f7-icons app-button-icon">${icon}</i>
      <span>${text}</span>
    </button>
  `;
}

export default function createDetailPage(routeTo) {
  const routeType = routeTo.params.type || '';
  const type = routeType.includes('%') ? decodeURIComponent(routeType) : routeType;
  const { mode } = routeTo.params;

  return {
    content: `
      <div class="page" data-name="detail-page">
        <div class="navbar">
          <div class="navbar-bg"></div>
          <div class="navbar-inner">
            <div class="left"><a class="link back js-back"><i class="icon icon-back"></i></a></div>
            <div class="title js-title"></div>
            <div class="right js-right"></div>
          </div>
        </div>
        <div class="page-content"></div>
      </div>
    `,
    on: {
      async pageInit(event, page) {
        const pageEl = page.el;
        const pageContentEl = pageEl.querySelector('.page-content');
        const titleEl = pageEl.querySelector('.js-title');
        const rightEl = pageEl.querySelector('.js-right');
        const router = page.route?.router || page.router;
        const photoInput = document.getElementById('photoInput');

        let addStep = mode === 'add' ? 0 : 1;
        let currentType = type === '_' ? null : type;
        let items = [];
        let types = [];
        let selectedItems = new Set();
        const objectUrls = createObjectURLScope();
        pageEl.__detailObjectUrls = objectUrls;

        function navigateToWardrobeHome() {
          window.__wardrobeNavState?.updateActiveTab('wardrobe');
          window.__wardrobeNavState?.updateStoredRoute('wardrobe', '/');
          router.navigate('/', { reloadCurrent: true, ignoreCache: true });
        }

        function detailViewRoute(typeName, nextMode) {
          return `/detail/${encodeURIComponent(typeName)}/${nextMode}/`;
        }

        async function loadTypes() {
          types = await getTypesByScope('item');
        }

        async function loadItems(typeName) {
          items = typeName ? await getItemsByType(typeName) : [];
        }

        async function syncData() {
          await loadTypes();
          if (currentType) {
            await loadItems(currentType);
          }
        }

        async function refreshCurrentItems() {
          await loadItems(currentType);
          selectedItems = new Set();
        }

        async function saveTypeName(newName) {
          if (!newName || newName === currentType) return;
          const duplicateType = await getType('item', newName);
          if (duplicateType) {
            showToast('分类名称已存在');
            return;
          }
          const oldType = await getType('item', currentType);
          if (oldType) {
            await removeType('item', currentType);
            await putType({ name: newName, scope: oldType.scope, sortOrder: oldType.sortOrder });
          }
          const currentItems = await getItemsByType(currentType);
          for (const item of currentItems) {
            item.type = newName;
            await put('items', item);
          }
          currentType = newName;
          await refreshCurrentItems();
          notifyDataChanged({ scope: 'item', source: 'type-rename' });
        }

        async function deleteCurrentType() {
          if (!currentType) return;
          await removeType('item', currentType);
          notifyDataChanged({ scope: 'item', source: 'type-delete' });
          showToast('分类已删除');
          navigateToWardrobeHome();
        }

        async function handlePhotos(fileList) {
          if (!currentType || !fileList.length) return;
          const preparedImages = await prepareImages(fileList, {
            aspectRatio: 1,
            outputWidth: 1200,
            title: '调整单品图片',
          });
          if (!preparedImages.length) return;

          window.app.preloader.show();
          try {
            for (const blob of preparedImages) {
              await put('items', {
                id: generateId(),
                type: currentType,
                createdAt: Date.now(),
                image: blob,
                thumb: await createImageThumbnail(blob),
              });
            }
          } finally {
            window.app.preloader.hide();
          }

          notifyDataChanged({ scope: 'item', source: 'items-add' });
          showToast(`已添加 ${preparedImages.length} 张`);
          await refreshCurrentItems();
          render();
        }

        function openPhoto(index) {
          if (!items.length) return;
          const photoUrls = createObjectURLScope();
          const photoBrowser = window.app.photoBrowser.create({
            photos: items.map((item) => photoUrls.create(item.image)),
            type: 'popup',
            theme: 'dark',
          });
          photoBrowser.on('closed', () => {
            photoUrls.revokeAll();
            photoBrowser.destroy();
          });
          photoBrowser.open(index);
        }

        function renderAddTypeSelector() {
          titleEl.textContent = '新增衣服';
          rightEl.innerHTML = '';
          pageContentEl.innerHTML = `
            <div class="detail-hero">
              <div class="block block-strong inset">
                <p class="detail-hero-title">选择分类</p>
                <p class="detail-hero-text">先确定单品归属，再连续拍照或从相册批量加入。</p>
              </div>
            </div>
            <div class="block-title">选择分类</div>
            <div class="list inset list-strong-ios list-dividers-ios">
              <ul>
                ${types.map((itemType) => `
                  <li>
                    <a class="item-link item-content js-pick-type" data-type="${escapeHtml(itemType.name)}">
                      <div class="item-media"><i class="f7-icons color-blue">tag</i></div>
                      <div class="item-inner">
                        <div class="item-title">${escapeHtml(itemType.name)}</div>
                        <div class="item-after"><i class="f7-icons">chevron_right</i></div>
                      </div>
                    </a>
                  </li>
                `).join('')}
              </ul>
            </div>
            <div class="detail-action-panel">
              <div class="card app-action-card">
                <div class="card-content card-content-padding">
                  <div class="app-button-stack">
                    ${renderActionButton({ action: 'js-create-type', text: '新建分类', icon: 'plus', tonal: true })}
                  </div>
                </div>
              </div>
            </div>
          `;
        }

        function renderAddMode() {
          titleEl.textContent = `${currentType || ''}${items.length ? ` (${items.length})` : ''}`;
          rightEl.innerHTML = '';
          pageContentEl.innerHTML = `
            ${items.length > 0 ? renderItemsGrid(items, { createUrl: objectUrls.create }) : renderEmpty('camera', '暂无衣服<br>点击下方按钮开始添加')}
            <div class="detail-action-panel">
              <div class="card app-action-card">
                <div class="card-content card-content-padding">
                  <p class="detail-action-hint">当前分类下的新照片会自动保存到本地数据库。</p>
                  <div class="app-button-stack">
                    ${renderActionButton({ action: 'js-add-photo', text: '拍照 / 从相册选图', icon: 'camera_fill' })}
                  </div>
                </div>
              </div>
            </div>
          `;
        }

        function renderViewMode() {
          titleEl.textContent = `${currentType}${items.length ? ` (${items.length})` : ''}`;
          rightEl.innerHTML = '<a class="link js-enter-edit">编辑</a>';
          pageContentEl.innerHTML = items.length > 0
            ? renderItemsGrid(items, { clickable: true, createUrl: objectUrls.create })
            : renderEmpty(
              'photo',
              '当前分类还没有衣服<br>点右上角「编辑」继续添加',
              `<div class="app-button-stack app-empty-actions">
                ${renderActionButton({ action: 'js-delete-type', text: '删除该分类', icon: 'trash_fill', color: 'red', tonal: true })}
              </div>`
            );
        }

        function renderEditMode() {
          titleEl.textContent = `${currentType}${items.length ? ` (${items.length})` : ''}`;
          rightEl.innerHTML = '<a class="link js-done-edit">完成</a>';
          pageContentEl.innerHTML = `
            <div class="list inset list-strong-ios list-dividers-ios media-list">
              <ul>
                <li>
                  <a class="item-link item-content js-rename-type">
                    <div class="item-media"><i class="f7-icons color-blue">pencil</i></div>
                    <div class="item-inner">
                      <div class="item-title">分类名称</div>
                      <div class="item-after">${escapeHtml(currentType)}</div>
                    </div>
                  </a>
                </li>
              </ul>
            </div>
            ${items.length > 0 ? renderItemsGrid(items, { selectable: true, selectedItems, createUrl: objectUrls.create }) : renderEmpty('photo', '暂无衣服')}
            <div class="detail-action-panel">
              <div class="card app-action-card">
                <div class="card-content card-content-padding">
                  <p class="detail-action-hint">编辑模式下的新增、重命名和删除都会即时保存；返回或点完成都会回到浏览模式。</p>
                  <div class="app-button-stack">
                    ${renderActionButton({ action: 'js-add-photo', text: '拍照添加', icon: 'camera_fill' })}
                    ${renderActionButton({ action: 'js-delete-selected', text: `删除所选 (${selectedItems.size})`, icon: 'trash_fill', color: 'red', tonal: true, disabled: selectedItems.size === 0 })}
                    ${items.length === 0 ? renderActionButton({ action: 'js-delete-type', text: '删除该分类', icon: 'trash_fill', color: 'red', outline: true }) : ''}
                  </div>
                </div>
              </div>
            </div>
          `;
        }

        function render() {
          objectUrls.revokeAll();
          if (mode === 'add' && addStep === 0) {
            renderAddTypeSelector();
            return;
          }
          if (mode === 'edit') {
            renderEditMode();
            return;
          }
          if (mode === 'view') {
            renderViewMode();
            return;
          }
          renderAddMode();
        }

        async function handleClick(event) {
          if (event.target.closest('.js-back')) {
            event.preventDefault();
            if (mode === 'edit') {
              router.navigate(detailViewRoute(currentType, 'view'), { reloadCurrent: true, ignoreCache: true });
            } else {
              navigateToWardrobeHome();
            }
            return;
          }

          const pickType = event.target.closest('.js-pick-type');
          if (pickType) {
            currentType = pickType.dataset.type;
            addStep = 1;
            await loadItems(currentType);
            render();
            return;
          }

          if (event.target.closest('.js-create-type')) {
            window.app.dialog.prompt('新分类名称', async (name) => {
              const nextName = name?.trim();
              if (!nextName) return;
              if (types.find((itemType) => itemType.name === nextName)) {
                showToast('已存在');
                return;
              }
              await putType({ name: nextName, scope: 'item', sortOrder: types.length + 1 });
              notifyDataChanged({ scope: 'item', source: 'type-create' });
              await loadTypes();
              currentType = nextName;
              addStep = 1;
              await loadItems(currentType);
              render();
            });
            return;
          }

          if (event.target.closest('.js-add-photo')) {
            if (photoInput) photoInput.click();
            return;
          }

          if (event.target.closest('.js-enter-edit')) {
            event.preventDefault();
            router.navigate(detailViewRoute(currentType, 'edit'), { reloadCurrent: true, ignoreCache: true });
            return;
          }

          if (event.target.closest('.js-done-edit')) {
            event.preventDefault();
            router.navigate(detailViewRoute(currentType, 'view'), { reloadCurrent: true, ignoreCache: true });
            return;
          }

          if (event.target.closest('.js-rename-type')) {
            window.app.dialog.prompt('修改分类名称', currentType, async (name) => {
              const nextName = name?.trim();
              if (!nextName) return;
              await saveTypeName(nextName);
              render();
            });
            return;
          }

          if (event.target.closest('.js-delete-type')) {
            window.app.dialog.confirm('确定删除这个空分类？删除后将无法在列表中继续使用。', '确认删除', async () => {
              await deleteCurrentType();
            });
            return;
          }

          const toggleSelect = event.target.closest('.js-toggle-select');
          if (toggleSelect) {
            const id = toggleSelect.dataset.id;
            if (selectedItems.has(id)) selectedItems.delete(id);
            else selectedItems.add(id);
            render();
            return;
          }

          if (event.target.closest('.js-delete-selected')) {
            if (selectedItems.size === 0) return;
            window.app.dialog.confirm(`确定删除 ${selectedItems.size} 件？不可撤销。`, '确认删除', async () => {
              await removeAll('items', Array.from(selectedItems));
              notifyDataChanged({ scope: 'item', source: 'items-delete' });
              showToast('已删除');
              await refreshCurrentItems();
              render();
            });
            return;
          }

          const openPhotoTrigger = event.target.closest('.js-open-photo');
          if (openPhotoTrigger) {
            openPhoto(Number(openPhotoTrigger.dataset.index));
          }
        }

        async function initData() {
          await syncData();
          render();
        }

        function handleInputChange(event) {
          const files = Array.from(event.target.files || []);
          event.target.value = '';
          handlePhotos(files);
        }

        pageEl.__detailClickHandler = handleClick;
        pageEl.__detailRefresh = async () => {
          await syncData();
          render();
        };
        pageEl.addEventListener('click', handleClick);
        if (photoInput) photoInput.addEventListener('change', handleInputChange);
        pageEl.__detailPhotoChange = handleInputChange;

        initData();
      },
      pageAfterIn(event, page) {
        if (page.el.__detailRefresh) page.el.__detailRefresh();
      },
      pageBeforeRemove(event, page) {
        const pageEl = page.el;
        const photoInput = document.getElementById('photoInput');
        pageEl.removeEventListener('click', pageEl.__detailClickHandler);
        if (photoInput && pageEl.__detailPhotoChange) {
          photoInput.removeEventListener('change', pageEl.__detailPhotoChange);
        }
        if (pageEl.__detailObjectUrls) pageEl.__detailObjectUrls.revokeAll();
        pageEl.__detailClickHandler = null;
        pageEl.__detailPhotoChange = null;
        pageEl.__detailRefresh = null;
        pageEl.__detailObjectUrls = null;
      },
    },
  };
}
