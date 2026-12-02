import { Routes } from '@angular/router';
import { componentTree, needs } from '@application/data-resolvers';

export default [
  { path: '', pathMatch: 'full', redirectTo: 'pool' },
  {
    path: 'pool',
    title: 'حوض التصنيع',
    resolve: { data: needs('projects') },
    loadComponent: () => import('./make-pool/make-pool-page').then((m) => m.MakePoolPage),
  },
  {
    path: 'routing/:nodeId',
    title: 'جدول مسار الإنتاج',
    resolve: { data: needs('projects', 'departments', 'workstations', 'materials', 'customFields'), tree: componentTree },
    loadComponent: () => import('./routing-editor/routing-editor-page').then((m) => m.RoutingEditorPage),
  },
  {
    path: 'workstations',
    title: 'محطات العمل',
    resolve: { data: needs('departments', 'workstations', 'lines') },
    loadComponent: () => import('./workstations/workstations-page').then((m) => m.WorkstationsPage),
  },
  {
    path: 'gantt',
    title: 'مخطط جانت',
    resolve: { data: needs('projects') },
    loadComponent: () => import('./gantt/gantt-page').then((m) => m.GanttPage),
  },
] satisfies Routes;
