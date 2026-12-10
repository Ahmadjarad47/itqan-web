import { Routes } from '@angular/router';
import { needs, projectTree } from '@application/data-resolvers';

export default [
  {
    path: '',
    title: 'المشاريع',
    resolve: { data: needs('projects', 'programs') },
    loadComponent: () => import('./project-list/project-list-page').then((m) => m.ProjectListPage),
  },
  {
    path: ':projectId',
    title: 'شجرة المنتج',
    resolve: { data: needs('projects', 'programs', 'departments'), tree: projectTree },
    loadComponent: () => import('./bom-explorer/bom-explorer-page').then((m) => m.BomExplorerPage),
  },
  {
    path: ':projectId/items/:nodeId',
    title: 'تفاصيل المكون',
    resolve: { data: needs('projects', 'departments', 'materials', 'warehouses', 'customFields'), tree: projectTree },
    loadComponent: () => import('./item-detail/item-detail-page').then((m) => m.ItemDetailPage),
  },
  {
    path: ':projectId/items/:nodeId/files/:fileId',
    title: 'عرض الملف',
    resolve: { data: needs('projects') },
    loadComponent: () => import('./file-viewer/file-viewer-page').then((m) => m.FileViewerPage),
  },
] satisfies Routes;
