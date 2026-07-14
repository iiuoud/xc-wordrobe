import { getOutfitsByType, removeAll, removeType } from '../db.js';
import { createObjectURLScope, notifyDataChanged, showToast } from '../utils.js';

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderEmpty(text, actions = '') {
  return `
    <div class="app-empty">
      <div class="block block-strong inset">
        <div class="app-empty-icon"><i class="f7-icons">square_on_square</i></div>
        <p class="app-empty-title">还没有搭配</p>
        <p class="app-empty-text">${text}</p>
        ${actions}
      </div>
    </div>
  `;
}

function renderGrid(outfits, options = {}) {
  const { selectable = false, selectedItems = new Set(), clickable = false } = options;
  const createUrl = options.createUrl || URL.createObjectURL;
  return `
    <div class="detail-grid outfit-detail-grid">
      ${outfits.map((outfit, index) => `
        <div
          class="detail-grid-item${selectable && selectedItems.has(outfit.id) ? ' selected' : ''}${clickable ? ' js-open-photo' : ''}${selectable ? ' js-toggle-select' : ''}"
          data-id="${escapeHtml(outfit.id)}"
          data-index="${index}"
        >
          <img src="${createUrl(outfit.thumb || outfit.image)}" alt="">
          ${selectable ? `<div class="select-overlay">${selectedItems.has(outfit.id) ? '<i class="f7-icons" style="font-size:14px;">checkmark_alt</i>' : ''}</div>` : ''}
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

export default function createOutfitDetailPage(routeTo) {
  const routeType = routeTo.params.type || '';
  const type = routeType.includes('%') ? decodeURIComponent(routeType) : routeType;
  const { mode } = routeTo.params;

  return {
    content: `
      <div class="page" data-name="outfit-detail">
        <div class="navbar">
          <div class="navbar-bg"></div>
          <div class="navbar-inner">
            <div class="left"><a class="link back js-back-outfit-detail"><i class="icon icon-back"></i></a></div>
            <div class="title js-outfit-detail-title"></div>
            <div class="right js-outfit-detail-right"></div>
          </div>
        </div>
        <div class="page-content"></div>
      </div>
    `,
    on: {
      async pageInit(event, page) {
        const pageEl = page.el;
        const router = page.route?.router || page.router;
        const pageContentEl = pageEl.querySelector('.page-content');
        const titleEl = pageEl.querySelector('.js-outfit-detail-title');
        const rightEl = pageEl.querySelector('.js-outfit-detail-right');
        let currentMode = mode;
        let outfits = [];
        let selectedItems = new Set();
        const objectUrls = createObjectURLScope();
        pageEl.__outfitDetailObjectUrls = objectUrls;

        function navigateToOutfitHome() {
          window.__wardrobeNavState?.updateActiveTab('outfit');
          window.__wardrobeNavState?.updateStoredRoute('outfit', '/');
          router.navigate('/', { reloadCurrent: true, ignoreCache: true });
        }

        async function loadOutfits() {
          outfits = await getOutfitsByType(type);
        }

        async function deleteCurrentType() {
          await removeType('outfit', type);
          notifyDataChanged({ scope: 'outfit', source: 'type-delete' });
          showToast('分类已删除');
          navigateToOutfitHome();
        }

        function openPhoto(index) {
          if (!outfits.length) return;
          const photoUrls = createObjectURLScope();
          const photoBrowser = window.app.photoBrowser.create({
            photos: outfits.map((outfit) => photoUrls.create(outfit.image)),
            type: 'popup',
            theme: 'dark',
          });
          photoBrowser.on('closed', () => {
            photoUrls.revokeAll();
            photoBrowser.destroy();
          });
          photoBrowser.open(index);
        }

        function renderViewMode() {
          titleEl.textContent = `${type}${outfits.length ? ` (${outfits.length})` : ''}`;
          rightEl.innerHTML = outfits.length ? '<a class="link js-enter-outfit-edit">编辑</a>' : '';
          pageContentEl.innerHTML = outfits.length
            ? renderGrid(outfits, { clickable: true, createUrl: objectUrls.create })
            : renderEmpty(
              '这个分类下还没有搭配，回到搭配首页继续新建。',
              `<div class="app-button-stack app-empty-actions">
                ${renderActionButton({ action: 'js-delete-outfit-type', text: '删除该分类', icon: 'trash_fill', color: 'red', tonal: true })}
              </div>`
            );
        }

        function renderEditMode() {
          titleEl.textContent = `${type}${outfits.length ? ` (${outfits.length})` : ''}`;
          rightEl.innerHTML = '<a class="link js-done-outfit-edit">完成</a>';
          pageContentEl.innerHTML = outfits.length
            ? `
              ${renderGrid(outfits, { selectable: true, selectedItems, createUrl: objectUrls.create })}
              <div class="detail-action-panel">
                <div class="card app-action-card">
                  <div class="card-content card-content-padding">
                    <p class="detail-action-hint">搭配不可重编辑，删除后需要重新创建；当前选择会即时反映到删除操作中。</p>
                    <div class="app-button-stack">
                      ${renderActionButton({ action: 'js-delete-outfits', text: `删除所选 (${selectedItems.size})`, icon: 'trash_fill', color: 'red', tonal: true, disabled: selectedItems.size === 0 })}
                    </div>
                  </div>
                </div>
              </div>
            `
            : renderEmpty(
              '这个分类下已经没有搭配，返回首页即可。',
              `<div class="app-button-stack app-empty-actions">
                ${renderActionButton({ action: 'js-delete-outfit-type', text: '删除该分类', icon: 'trash_fill', color: 'red', tonal: true })}
              </div>`
            );
        }

        function render() {
          objectUrls.revokeAll();
          if (currentMode === 'edit') {
            renderEditMode();
            return;
          }
          renderViewMode();
        }

        async function refresh() {
          await loadOutfits();
          if (!outfits.length) selectedItems = new Set();
          render();
        }

        async function handleClick(clickEvent) {
          if (clickEvent.target.closest('.js-back-outfit-detail')) {
            clickEvent.preventDefault();
            if (currentMode === 'edit') {
              currentMode = 'view';
              selectedItems = new Set();
              render();
            } else {
              navigateToOutfitHome();
            }
            return;
          }

          if (clickEvent.target.closest('.js-enter-outfit-edit')) {
            clickEvent.preventDefault();
            currentMode = 'edit';
            selectedItems = new Set();
            render();
            return;
          }

          if (clickEvent.target.closest('.js-done-outfit-edit')) {
            clickEvent.preventDefault();
            currentMode = 'view';
            selectedItems = new Set();
            render();
            return;
          }

          const toggleSelect = clickEvent.target.closest('.js-toggle-select');
          if (toggleSelect) {
            const id = toggleSelect.dataset.id;
            if (selectedItems.has(id)) selectedItems.delete(id);
            else selectedItems.add(id);
            render();
            return;
          }

          if (clickEvent.target.closest('.js-delete-outfits')) {
            if (!selectedItems.size) return;
            window.app.dialog.confirm(`确定删除 ${selectedItems.size} 套搭配？这个操作不可撤销。`, '确认删除', async () => {
              await removeAll('outfits', Array.from(selectedItems));
              notifyDataChanged({ scope: 'outfit', source: 'outfits-delete' });
              showToast('已删除');
              selectedItems = new Set();
              await loadOutfits();
              if (!outfits.length) {
                currentMode = 'view';
              }
              render();
            });
            return;
          }

          if (clickEvent.target.closest('.js-delete-outfit-type')) {
            window.app.dialog.confirm('确定删除这个空分类？删除后将无法在列表中继续使用。', '确认删除', async () => {
              await deleteCurrentType();
            });
            return;
          }

          const photoTrigger = clickEvent.target.closest('.js-open-photo');
          if (photoTrigger && currentMode === 'view') {
            openPhoto(Number(photoTrigger.dataset.index));
          }
        }

        pageEl.__outfitDetailRefresh = refresh;
        pageEl.__outfitDetailClick = handleClick;
        pageEl.addEventListener('click', handleClick);
        refresh();
      },
      pageAfterIn(event, page) {
        if (page.el.__outfitDetailRefresh) page.el.__outfitDetailRefresh();
      },
      pageBeforeRemove(event, page) {
        page.el.removeEventListener('click', page.el.__outfitDetailClick);
        if (page.el.__outfitDetailObjectUrls) page.el.__outfitDetailObjectUrls.revokeAll();
        page.el.__outfitDetailRefresh = null;
        page.el.__outfitDetailClick = null;
        page.el.__outfitDetailObjectUrls = null;
      },
    },
  };
}
