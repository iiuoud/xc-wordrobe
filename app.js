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
  colors: { primary: '#3b82f6' },
});
window.app = app;

function createViews() {
  app.views.create('#view-wardrobe', {
    main: true,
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

  app.views.create('#view-outfit', {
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

  app.views.create('#view-settings', {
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
}

// DB 就绪后再创建 View，确保数据可用
async function init() {
  try {
    await openDB();
    await initDefaultTypes();
  } catch (err) {
    console.error('[init] 初始化失败:', err);
  }
  createViews();
}
init();
