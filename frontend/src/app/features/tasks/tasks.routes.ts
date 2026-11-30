import { Routes } from '@angular/router';
import { needs } from '@application/data-resolvers';
import { landingUrl, requirePermission } from '@core/auth/permission.guard';

export default [
  { path: '', pathMatch: 'full', redirectTo: () => landingUrl() },
  {
    path: 'manage',
    title: 'إدارة المهام',
    resolve: { data: needs('projects', 'departments', 'employees', 'workstations') },
    canActivate: [requirePermission('tasks.manage')],
    loadComponent: () => import('./task-manager/task-manager-page').then((m) => m.TaskManagerPage),
  },
  {
    path: 'mine',
    title: 'مهامي',
    resolve: { data: needs('departments', 'employees') },
    canActivate: [requirePermission('tasks.own')],
    loadComponent: () => import('./my-tasks/my-tasks-page').then((m) => m.MyTasksPage),
  },
] satisfies Routes;
