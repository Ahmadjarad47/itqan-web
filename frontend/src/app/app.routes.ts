import { Routes } from '@angular/router';
import { needs } from '@application/data-resolvers';
import { redirectIfSignedIn, requirePasswordChange, requireSignIn } from '@core/auth/auth.guard';
import { landingUrl, requirePermission } from '@core/auth/permission.guard';
import { Shell } from '@core/layout/shell';

export const routes: Routes = [
  {
    path: 'login',
    title: 'تسجيل الدخول',
    canActivate: [redirectIfSignedIn],
    loadComponent: () => import('@features/auth/login-page').then((m) => m.LoginPage),
  },
  {
    path: 'change-password',
    title: 'تغيير كلمة السر',
    canActivate: [requirePasswordChange],
    loadComponent: () => import('@features/auth/change-password-page').then((m) => m.ChangePasswordPage),
  },
  {
    path: '',
    component: Shell,
    canActivate: [requireSignIn],
    children: [
      { path: '', pathMatch: 'full', redirectTo: () => landingUrl() },
      {
        path: 'dashboard',
        title: 'لوحة القيادة',
        canActivate: [requirePermission('dashboard.view')],
        loadComponent: () => import('@features/dashboard/dashboard-page').then((m) => m.DashboardPage),
      },
      {
        path: 'projects',
        canActivate: [requirePermission('projects.view')],
        loadChildren: () => import('@features/projects/projects.routes'),
      },
      {
        path: 'production-projects',
        title: 'قيد الإنتاج',
        canActivate: [requirePermission('projects.view')],
        data: { kind: 'production' },
        resolve: { data: needs('projects', 'programs') },
        loadComponent: () => import('@features/projects/project-list/project-list-page').then((m) => m.ProjectListPage),
      },
      {
        path: 'costing',
        title: 'التكلفة التراكمية',
        canActivate: [requirePermission('costing.view')],
    resolve: { data: needs('projects') },
        loadComponent: () => import('@features/costing/costing-page').then((m) => m.CostingPage),
      },
      {
        path: 'procurement',
        canActivate: [requirePermission('procurement.view')],
        loadChildren: () => import('@features/procurement/procurement.routes'),
      },
      { path: 'inventory', redirectTo: 'warehouse' },
      {
        path: 'warehouse',
        canActivate: [requirePermission('inventory.view')],
        loadChildren: () => import('@features/warehouse/warehouse.routes'),
      },
      {
        path: 'production',
        canActivate: [requirePermission('production.view')],
        loadChildren: () => import('@features/production/production.routes'),
      },
      {
        path: 'configuration',
        canActivate: [requirePermission('projects.view')],
        loadChildren: () => import('@features/configuration/configuration.routes'),
      },
      { path: 'tasks', loadChildren: () => import('@features/tasks/tasks.routes') },
      { path: 'admin', loadChildren: () => import('@features/admin/admin.routes') },
      {
        path: 'forbidden',
        title: 'غير مصرّح',
        loadComponent: () => import('@core/auth/forbidden-page').then((m) => m.ForbiddenPage),
      },
      { path: '**', redirectTo: () => landingUrl() },
    ],
  },
];
