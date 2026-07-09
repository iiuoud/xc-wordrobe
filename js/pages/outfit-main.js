import { getTypesByScope, getOutfitsByType, putTypes } from '../db.js';
import { createObjectURL, revokeAllObjectURLs } from '../utils.js';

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
        <div class="app-empty-icon"><i class="f7-icons">square_on_square</i></div>
        <p class="app-empty-title">还没有搭配</p>
        <p class="app-empty-text">从右上角新增一套，把常用组合保存成随时可翻看的搭配卡片。</p>
      </div>
    </div>
  `;
}

function renderCards(types, outfitMap, collapsedTypes, sortMode) {
  return types.map((type) => {
    const outfits = outfitMap[type.name] || [];
    const isCollapsed = collapsedTypes.has(type.name);
    const bodyContent = outfits.length > 0
      ? `
        <div class="outfit-card-scroll" style="${isCollapsed ? 'display:none;' : ''}">
          ${outfits.slice(0, 12).map((outfit) => `
            <div class="outfit-card-thumb img-placeholder">
              <img src="${createObjectURL(outfit.image)}" class="outfit-thumb" alt="">
            </div>
          `).join('')}
        </div>
      `
      : `
        <div class="wardrobe-card-empty" style="${isCollapsed ? 'display:none;' : ''}">
          <i class="f7-icons">photo</i>
          <span>当前分类还没有保存的搭配</span>
        </div>
      `;

    return `
      <div class="card outfit-card">
        <div class="card-header">
          <div class="wardrobe-card-meta">
            <p class="wardrobe-card-title">${escapeHtml(type.name)}</p>
            <p class="wardrobe-card-count">${outfits.length} 套搭配</p>
          </div>
          <div class="wardrobe-card-actions">
            <a class="link wardrobe-collapse-link js-toggle-outfit-collapse" data-type="${escapeHtml(type.name)}">
              ${isCollapsed ? '展开 ▼' : '收起 ▲'}
            </a>
            ${sortMode ? `
              <div class="sort-btns">
                <a class="js-move-up${type._sortFirst ? ' disabled' : ''}" data-type="${escapeHtml(type.name)}">▲</a>
                <a class="js-move-down${type._sortLast ? ' disabled' : ''}" data-type="${escapeHtml(type.name)}">▼</a>
              </div>
            ` : ''}
          </div>
        </div>
        <div class="card-content card-content-padding js-open-outfit-group" data-type="${escapeHtml(type.name)}">
          ${bodyContent}
        </div>
      </div>
    `;
  }).join('');
}

export default function createOutfitMainPage() {
  return {
    content: `
      <div class="page" data-name="outfit-main">
        <div class="navbar">
          <div class="navbar-bg"></div>
          <div class="navbar-inner">
            <div class="title">搭配</div>
            <div class="right js-outfit-navbar-right">
              <a class="link js-toggle-outfit-sort"><i class="f7-icons">arrow_up_arrow_down</i></a>
              <a class="link js-create-outfit"><i class="f7-icons">plus</i></a>
            </div>
          </div>
        </div>
        <div class="page-content">
          <div class="wardrobe-page-head">
            <div class="block block-strong inset">
              <div>
                <p class="wardrobe-page-title">搭配灵感板</p>
                <p class="wardrobe-page-subtitle">把常穿组合排进画布，保存成按场景归档的搭配卡片。</p>
              </div>
              <a class="button button-fill button-tonal js-create-outfit">新建</a>
            </div>
          </div>
          <div class="js-outfit-main-content"></div>
        </div>
      </div>
    `,
    on: {
      pageInit(event, page) {
        const pageEl = page.el;
        const router = page.route?.router || page.router;
        const contentEl = pageEl.querySelector('.js-outfit-main-content');
        pageEl.__outfitMainDestroyed = false;
        let sortMode = false;
        const collapsedTypes = new Set();
        let visibleTypes = [];
        let outfitMap = {};

        async function render() {
          revokeAllObjectURLs();
          const allTypes = await getTypesByScope('outfit');
          outfitMap = {};
          for (const type of allTypes) {
            outfitMap[type.name] = await getOutfitsByType(type.name);
          }
          visibleTypes = allTypes.slice();
          visibleTypes.forEach((type, index) => {
            type._sortFirst = index === 0;
            type._sortLast = index === visibleTypes.length - 1;
          });
          if (pageEl.__outfitMainDestroyed) return;
          pageEl.querySelector('.title').textContent = sortMode ? '排序' : '搭配';
          pageEl.querySelector('.wardrobe-page-title').textContent = sortMode ? '调整搭配分类顺序' : '搭配灵感板';
          pageEl.querySelector('.wardrobe-page-subtitle').textContent = sortMode
            ? '点右上角完成结束排序；顺序会在本地即时保存。'
            : '把常穿组合排进画布，保存成按场景归档的搭配卡片。';
          pageEl.querySelector('.js-outfit-navbar-right').innerHTML = sortMode
            ? '<a class="link js-toggle-outfit-sort"><i class="f7-icons">checkmark</i><span>完成</span></a>'
            : '<a class="link js-toggle-outfit-sort"><i class="f7-icons">arrow_up_arrow_down</i></a><a class="link js-create-outfit"><i class="f7-icons">plus</i></a>';
          contentEl.innerHTML = visibleTypes.length ? renderCards(visibleTypes, outfitMap, collapsedTypes, sortMode) : renderEmptyState();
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

        async function handleClick(clickEvent) {
          if (clickEvent.target.closest('.js-create-outfit')) {
            router.navigate('/editor/');
            return;
          }

          const sortTrigger = clickEvent.target.closest('.js-toggle-outfit-sort');
          if (sortTrigger) {
            sortMode = !sortMode;
            await render();
            return;
          }

          const moveUpTrigger = clickEvent.target.closest('.js-move-up:not(.disabled)');
          if (moveUpTrigger) {
            await moveType(moveUpTrigger.dataset.type, 'up');
            return;
          }

          const moveDownTrigger = clickEvent.target.closest('.js-move-down:not(.disabled)');
          if (moveDownTrigger) {
            await moveType(moveDownTrigger.dataset.type, 'down');
            return;
          }

          const collapseTrigger = clickEvent.target.closest('.js-toggle-outfit-collapse');
          if (collapseTrigger) {
            const typeName = collapseTrigger.dataset.type;
            if (collapsedTypes.has(typeName)) collapsedTypes.delete(typeName);
            else collapsedTypes.add(typeName);
            await render();
            return;
          }

          const groupCard = clickEvent.target.closest('.js-open-outfit-group');
          if (groupCard && !sortMode) {
            router.navigate(`/outfit/${encodeURIComponent(groupCard.dataset.type)}/view/`);
          }
        }

        pageEl.__renderOutfitMain = render;
        pageEl.__handleOutfitMainClick = handleClick;
        pageEl.addEventListener('click', handleClick);
        render();
      },
      pageAfterIn(event, page) {
        if (page.el.__renderOutfitMain) page.el.__renderOutfitMain();
      },
      pageBeforeIn(event, page) {
        if (page.el.__renderOutfitMain) page.el.__renderOutfitMain();
      },
      pageAfterBack(event, page) {
        if (page.el.__renderOutfitMain) page.el.__renderOutfitMain();
      },
      pageBeforeRemove(event, page) {
        page.el.__outfitMainDestroyed = true;
        page.el.removeEventListener('click', page.el.__handleOutfitMainClick);
        revokeAllObjectURLs();
        page.el.__renderOutfitMain = null;
        page.el.__handleOutfitMainClick = null;
      },
      pageBeforeUnmount() {
        revokeAllObjectURLs();
      },
    },
  };
}
