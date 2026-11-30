import { Routes } from '@angular/router';
import { needs } from '@application/data-resolvers';

export default [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  {
    path: 'dashboard',
    title: 'لوحة المستودعات',
    resolve: { data: needs('warehouses', 'employees') },
    loadComponent: () => import('./dashboard/warehouse-dashboard-page').then((m) => m.WarehouseDashboardPage),
  },
  {
    path: 'sites/:warehouseId',
    title: 'تفاصيل المستودع',
    resolve: { data: needs('warehouses', 'employees', 'catalog') },
    loadComponent: () => import('./warehouse-detail/warehouse-detail-page').then((m) => m.WarehouseDetailPage),
  },
  {
    path: 'items',
    title: 'بطاقات المنتجات',
    resolve: { data: needs('warehouses', 'catalog', 'customFields') },
    loadComponent: () => import('./items/item-list-page').then((m) => m.ItemListPage),
  },
  {
    path: 'items/:materialId',
    title: 'بطاقة المنتج',
    resolve: { data: needs('warehouses', 'catalog', 'customFields') },
    loadComponent: () => import('./item-card/item-card-page').then((m) => m.ItemCardPage),
  },
  {
    path: 'supply',
    title: 'طلبات التوريد للمستودعات',
    resolve: { data: needs('warehouses', 'materials') },
    loadComponent: () => import('./supply/supply-requests-page').then((m) => m.SupplyRequestsPage),
  },
  {
    path: 'movements',
    title: 'حركة المستودع',
    resolve: { data: needs('warehouses', 'materials', 'departments', 'employees', 'projects', 'suppliers', 'requisitions') },
    loadComponent: () => import('./movements/movements-page').then((m) => m.MovementsPage),
  },
] satisfies Routes;
