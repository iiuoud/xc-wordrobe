// ===== 衣橱主页组件 =====
import { getTypesByScope, getItemsByType, putTypes } from '../db.js';
import { createObjectURLScope, onDataChanged } from '../utils.js';

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderEmptyState() {
  return `
    <div class="app-empty">
      <div class="block block-strong inset">
        <div class="app-empty-icon"><i class="f7-icons">tray_full</i></div>
        <p class="app-empty-title">还没有衣服</p>
        <p class="app-empty-text">先从右上角新增开始，把你的常用单品整理进衣橱。</p>
        <div class="app-button-stack app-empty-actions">
          <button class="button button-fill button-large js-add-item">
            <i class="f7-icons app-button-icon">plus</i>
            <span>新增衣服</span>
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderCards(types, typeItems, collapsedTypes, sortMode, createUrl) {
  return types.map((type) => {
    const items = typeItems[type.name] || [];
    const isCollapsed = collapsedTypes.has(type.name);
    const thumbs = items.length > 0
      ? `
        <div class="type-card-scroll" style="${isCollapsed ? 'display:none;' : ''}">
          ${items.slice(0, 20).map((item) => `
            <div class="type-card-thumb img-placeholder">
              <img src="${createUrl(item.thumb || item.image)}" class="wardrobe-thumb" alt="">
            </div>
          `).join('')}
        </div>
      `
      : `
        <div class="wardrobe-card-empty" style="${isCollapsed ? 'display:none;' : ''}">
          <i class="f7-icons">tray</i>
          <span>当前分类还没有衣服</span>
        </div>
      `;

    return `
        <div class="card wardrobe-card">
          <div class="card-header">
            <div class="wardrobe-card-meta">
              <p class="wardrobe-card-title">${escapeHtml(type.name)}</p>
              <p class="wardrobe-card-count">${items.length} 件单品</p>
            </div>
            <div class="wardrobe-card-actions">
              <a class="button button-small button-tonal wardrobe-collapse-button js-toggle-collapse" data-type="${escapeHtml(type.name)}">
                <i class="f7-icons">${isCollapsed ? 'chevron_down' : 'chevron_up'}</i>
                <span>${isCollapsed ? '展开' : '收起'}</span>
              </a>
              ${sortMode ? `
                <div class="sort-btns">
                  <a class="js-move-up${type._sortFirst ? ' disabled' : ''}" data-type="${escapeHtml(type.name)}"><i class="f7-icons">chevron_up</i></a>
                  <a class="js-move-down${type._sortLast ? ' disabled' : ''}" data-type="${escapeHtml(type.name)}"><i class="f7-icons">chevron_down</i></a>
                </div>
              ` : ''}
            </div>
        </div>
        <div class="card-content card-content-padding js-type-card" data-type="${escapeHtml(type.name)}">
          ${thumbs}
        </div>
      </div>
    `;
  }).join('');
}

export default function createWardrobePage() {
  return {
    content: `
      <div class="page" data-name="wardrobe-main">
        <div class="navbar">
          <div class="navbar-bg"></div>
          <div class="navbar-inner">
            <div class="title">衣橱</div>
            <div class="right js-wardrobe-navbar-right">
              <a class="link js-refresh-wardrobe"><i class="f7-icons">arrow_clockwise</i></a>
              <a class="link js-toggle-sort"><i class="f7-icons">arrow_up_arrow_down</i></a>
              <a class="link js-add-item"><i class="f7-icons">plus</i></a>
            </div>
          </div>
        </div>
        <div class="page-content">
          <div class="js-wardrobe-content"></div>
        </div>
      </div>
    `,
    on: {
      pageInit(event, page) {
        const pageEl = page.el;
        const contentEl = pageEl.querySelector('.js-wardrobe-content');
        const router = page.route?.router || page.router;
        let destroyed = false;
        let sortMode = false;
        const collapsedTypes = new Set();
        let allTypes = [];
        let visibleTypes = [];
        let typeItems = {};
        const objectUrls = createObjectURLScope();
        pageEl.__wardrobeObjectUrls = objectUrls;

        async function render() {
          objectUrls.revokeAll();
          allTypes = await getTypesByScope('item');
          typeItems = {};
          for (const type of allTypes) {
            typeItems[type.name] = await getItemsByType(type.name);
          }
          visibleTypes = allTypes.slice();
          visibleTypes.forEach((type, index) => {
            type._sortFirst = index === 0;
            type._sortLast = index === visibleTypes.length - 1;
          });
          if (destroyed) return;
          pageEl.querySelector('.title').textContent = sortMode ? '排序' : '衣橱';
          pageEl.querySelector('.js-wardrobe-navbar-right').innerHTML = sortMode
            ? '<a class="link navbar-action-link js-toggle-sort"><i class="f7-icons">checkmark</i></a>'
            : '<a class="link navbar-action-link js-refresh-wardrobe"><i class="f7-icons">arrow_clockwise</i></a><a class="link navbar-action-link js-toggle-sort"><i class="f7-icons">arrow_up_arrow_down</i></a><a class="link navbar-action-link js-add-item"><i class="f7-icons">plus</i></a>';
          contentEl.innerHTML = visibleTypes.length ? renderCards(visibleTypes, typeItems, collapsedTypes, sortMode, objectUrls.create) : renderEmptyState();
        }

        async function moveType(typeName, direction) {
          const index = visibleTypes.findIndex((type) => type.name === typeName);
          const swapIndex = direction === 'up' ? index - 1 : index + 1;
          if (index < 0 || swapIndex < 0 || swapIndex >= visibleTypes.length) return;

          const currentType = visibleTypes[index];
          const targetType = visibleTypes[swapIndex];
          const nextOrder = currentType.sortOrder;
          currentType.sortOrder = targetType.sortOrder;
          targetType.sortOrder = nextOrder;

          await putTypes([
            { name: currentType.name, scope: currentType.scope, sortOrder: currentType.sortOrder },
            { name: targetType.name, scope: targetType.scope, sortOrder: targetType.sortOrder },
          ]);
          await render();
        }

        async function handleClick(event) {
          const addTrigger = event.target.closest('.js-add-item');
          if (addTrigger) {
            router.navigate('/detail/_/add/');
            return;
          }

          if (event.target.closest('.js-refresh-wardrobe')) {
            await render();
            return;
          }

          const sortTrigger = event.target.closest('.js-toggle-sort');
          if (sortTrigger) {
            sortMode = !sortMode;
            await render();
            return;
          }

          const collapseTrigger = event.target.closest('.js-toggle-collapse');
          if (collapseTrigger) {
            const typeName = collapseTrigger.dataset.type;
            if (collapsedTypes.has(typeName)) collapsedTypes.delete(typeName);
            else collapsedTypes.add(typeName);
            await render();
            return;
          }

          const moveUpTrigger = event.target.closest('.js-move-up:not(.disabled)');
          if (moveUpTrigger) {
            await moveType(moveUpTrigger.dataset.type, 'up');
            return;
          }

          const moveDownTrigger = event.target.closest('.js-move-down:not(.disabled)');
          if (moveDownTrigger) {
            await moveType(moveDownTrigger.dataset.type, 'down');
            return;
          }

          const card = event.target.closest('.js-type-card');
          if (card && !sortMode) {
            router.navigate(`/detail/${encodeURIComponent(card.dataset.type)}/view/`);
          }
        }

        pageEl.__renderWardrobe = render;
        pageEl.__handleWardrobeClick = handleClick;
        pageEl.__removeWardrobeDataChanged = onDataChanged((dataEvent) => {
          const scope = dataEvent.detail?.scope;
          if (!scope || scope === 'item' || scope === 'all') render();
        });
        pageEl.addEventListener('click', handleClick);
        render();
      },
      pageAfterIn(event, page) {
        if (page.el.__renderWardrobe) page.el.__renderWardrobe();
      },
      pageAfterBack(event, page) {
        if (page.el.__renderWardrobe) page.el.__renderWardrobe();
      },
      pageBeforeRemove(event, page) {
        page.el.removeEventListener('click', page.el.__handleWardrobeClick);
        if (page.el.__removeWardrobeDataChanged) page.el.__removeWardrobeDataChanged();
        if (page.el.__wardrobeObjectUrls) page.el.__wardrobeObjectUrls.revokeAll();
        page.el.__renderWardrobe = null;
        page.el.__handleWardrobeClick = null;
        page.el.__removeWardrobeDataChanged = null;
        page.el.__wardrobeObjectUrls = null;
      },
    },
  };
}
