// ===== 衣橱 App 主入口 =====
const Framework7 = window.Framework7;
import { openDB, initDefaultTypes } from './js/db.js';
import createWardrobePage from './js/pages/wardrobe-main.js';
import createDetailPage from './js/pages/detail.js';
import createOutfitMainPage from './js/pages/outfit-main.js';
import createOutfitEditorPage from './js/pages/outfit-editor.js';
import createOutfitDetailPage from './js/pages/outfit-detail.js';
import createSettingsPage from './js/pages/settings.js';

const app = new Framework7({
  el: '#app',
  theme: 'ios',
  name: '衣橱',
  colors: { primary: '#8c468f' },
});
window.app = app;

const NAV_STATE_KEY = 'wardrobe-nav-state';
const VIEW_META = {
  wardrobe: { selector: '#view-wardrobe', defaultRoute: '/' },
  outfit: { selector: '#view-outfit', defaultRoute: '/' },
  settings: { selector: '#view-settings', defaultRoute: '/' },
};

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = Boolean(navigator.serviceWorker.controller);
  try {
    let updatePromptShown = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || updatePromptShown) return;
      updatePromptShown = true;
      app.dialog.confirm('检测到新版本，是否立即刷新以使用最新功能？', '应用已更新', () => {
        window.location.reload();
      });
    });
    const registration = await navigator.serviceWorker.register('./sw.js');
    registration.update();
    console.log('[sw] registered:', registration.scope);
  } catch (error) {
    console.error('[sw] register failed:', error);
  }
}

function readNavState() {
  try {
    const raw = window.localStorage.getItem(NAV_STATE_KEY);
    if (!raw) {
      return {
        activeTab: 'wardrobe',
        routes: {
          wardrobe: '/',
          outfit: '/',
          settings: '/',
        },
      };
    }
    const parsed = JSON.parse(raw);
    return {
      activeTab: parsed.activeTab || 'wardrobe',
      routes: {
        wardrobe: parsed.routes?.wardrobe || '/',
        outfit: parsed.routes?.outfit || '/',
        settings: parsed.routes?.settings || '/',
      },
    };
  } catch (error) {
    console.warn('[nav-state] 读取失败，回退默认值:', error);
    return {
      activeTab: 'wardrobe',
      routes: {
        wardrobe: '/',
        outfit: '/',
        settings: '/',
      },
    };
  }
}

function writeNavState(nextState) {
  try {
    window.localStorage.setItem(NAV_STATE_KEY, JSON.stringify(nextState));
  } catch (error) {
    console.warn('[nav-state] 写入失败:', error);
  }
}

function updateStoredRoute(viewKey, routeUrl) {
  const current = readNavState();
  current.routes[viewKey] = routeUrl || VIEW_META[viewKey].defaultRoute;
  writeNavState(current);
}

function updateActiveTab(viewKey) {
  const current = readNavState();
  current.activeTab = viewKey;
  writeNavState(current);
}

window.__wardrobeNavState = {
  read: readNavState,
  write: writeNavState,
  updateStoredRoute,
  updateActiveTab,
};

function createViews() {
  const wardrobeView = app.views.create('#view-wardrobe', {
    main: true,
    url: '/',
    routes: [
      {
        path: '/',
        async({ resolve }) {
          const page = createWardrobePage();
          resolve({ content: page.content }, { on: page.on });
        },
      },
      {
        path: '/detail/:type/:mode/',
        async({ to, resolve }) {
          const page = createDetailPage(to);
          resolve({ content: page.content }, { on: page.on });
        },
      },
    ],
  });

  const outfitView = app.views.create('#view-outfit', {
    url: '/',
    routes: [
      {
        path: '/',
        async({ resolve }) {
          const page = createOutfitMainPage();
          resolve({ content: page.content }, { on: page.on });
        },
      },
      {
        path: '/editor/',
        async({ resolve }) {
          const page = createOutfitEditorPage();
          resolve({ content: page.content }, { on: page.on });
        },
      },
      {
        path: '/outfit/:type/:mode/',
        async({ to, resolve }) {
          const page = createOutfitDetailPage(to);
          resolve({ content: page.content }, { on: page.on });
        },
      },
    ],
  });

  const settingsView = app.views.create('#view-settings', {
    url: '/',
    routes: [
      {
        path: '/',
        async({ resolve }) {
          const page = createSettingsPage();
          resolve({ content: page.content }, { on: page.on });
        },
      },
    ],
  });

  const views = { wardrobe: wardrobeView, outfit: outfitView, settings: settingsView };

  Object.entries(views).forEach(([viewKey, view]) => {
    view.router.on('routeChanged', (newRoute) => {
      updateStoredRoute(viewKey, newRoute?.url || VIEW_META[viewKey].defaultRoute);
      if (view.$el.hasClass('tab-active')) {
        updateActiveTab(viewKey);
      }
    });
  });

  document.querySelectorAll('.tab-link[data-tab]').forEach((tabLinkEl) => {
    tabLinkEl.addEventListener('click', () => {
      const selector = tabLinkEl.getAttribute('data-tab');
      const viewKey = Object.keys(VIEW_META).find((key) => VIEW_META[key].selector === selector);
      if (viewKey) updateActiveTab(viewKey);
    });
  });

  Object.entries(VIEW_META).forEach(([viewKey, meta]) => {
    const viewEl = document.querySelector(meta.selector);
    if (!viewEl) return;
    viewEl.addEventListener('tab:show', () => {
      updateActiveTab(viewKey);
      const currentRouteUrl = views[viewKey].router.currentRoute?.url || meta.defaultRoute;
      updateStoredRoute(viewKey, currentRouteUrl);
    });
  });

  bootstrapViews(views);
}

function bootstrapViews(views) {
  Object.entries(views).forEach(([viewKey, view]) => {
    try {
      view.router.navigate(VIEW_META[viewKey].defaultRoute, {
        reloadCurrent: true,
        ignoreCache: true,
      });
    } catch (error) {
      console.error(`[bootstrap] ${viewKey} 首页注入失败:`, error);
    }
  });

  restoreNavigationState(views);
}

function restoreNavigationState(views) {
  const navState = readNavState();
  const activeTab = VIEW_META[navState.activeTab] ? navState.activeTab : 'wardrobe';

  if (activeTab !== 'wardrobe') {
    app.tab.show(VIEW_META[activeTab].selector);
  }
  updateActiveTab(activeTab);

  const routeToRestore = navState.routes[activeTab];
  if (routeToRestore && routeToRestore !== VIEW_META[activeTab].defaultRoute) {
    views[activeTab].router.navigate(routeToRestore, {
      reloadCurrent: true,
      ignoreCache: true,
    });
  }
}

// DB 就绪后再创建 View，确保数据可用
async function init() {
  await registerServiceWorker();
  try {
    await openDB();
    await initDefaultTypes();
  } catch (err) {
    console.error('[init] 初始化失败:', err);
    app.dialog.alert('本地数据初始化失败，请关闭其他页面后刷新重试。若仍失败，再清除站点数据。', '初始化失败');
  }
  createViews();
}
init();
