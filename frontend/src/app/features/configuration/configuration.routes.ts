import { Routes } from '@angular/router';
import { needs } from '@application/data-resolvers';

/** Spec 13: versions and compatibility, the contract wizard, production orders and the serial units. */
export default [
  { path: '', pathMatch: 'full', redirectTo: 'orders' },
  {
    path: 'orders',
    title: 'أوامر الإنتاج',
    loadComponent: () => import('./orders/orders-page').then((m) => m.OrdersPage),
  },
  {
    path: 'orders/:id',
    title: 'أمر إنتاج',
    loadComponent: () => import('./orders/order-detail-page').then((m) => m.OrderDetailPage),
  },
  {
    path: ':projectId',
    title: 'الإصدارات والمواءمة',
    resolve: { data: needs('projects') },
    loadComponent: () => import('./items/project-items-page').then((m) => m.ProjectItemsPage),
  },
  {
    path: ':projectId/contract',
    title: 'توقيع عقد',
    resolve: { data: needs('projects') },
    loadComponent: () => import('./contract/contract-page').then((m) => m.ContractPage),
  },
] satisfies Routes;
