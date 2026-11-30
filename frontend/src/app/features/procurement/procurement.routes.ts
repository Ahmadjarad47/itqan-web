import { Routes } from '@angular/router';
import { needs } from '@application/data-resolvers';

export default [
  { path: '', pathMatch: 'full', redirectTo: 'requests' },
  {
    path: 'requests',
    title: 'طلبات الشراء',
    resolve: { data: needs('projects', 'suppliers') },
    loadComponent: () => import('./purchase-list/purchase-list-page').then((m) => m.PurchaseListPage),
  },
  {
    path: 'requests/:requestId',
    title: 'متابعة طلب الشراء',
    resolve: { data: needs('projects', 'suppliers', 'customFields') },
    loadComponent: () => import('./purchase-detail/purchase-detail-page').then((m) => m.PurchaseDetailPage),
  },
  {
    path: 'suppliers',
    title: 'الموردون',
    resolve: { data: needs('customFields') },
    loadComponent: () => import('./suppliers/suppliers-page').then((m) => m.SuppliersPage),
  },
] satisfies Routes;
