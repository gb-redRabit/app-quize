export default [
  {
    path: '/admin',
    name: 'AdminView',
    component: () => import('../views/AdminView.vue'),
    meta: { requiresAuth: true, requiresAdmin: true },
  },
  {
    path: '/admin/import/paste',
    name: 'AdminPasteImport',
    component: () => import('../views/AdminPasteImportView.vue'),
    meta: { requiresAuth: true, requiresAdmin: true },
  },
];
