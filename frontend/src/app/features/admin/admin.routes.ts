import { Routes } from '@angular/router';
import { needs } from '@application/data-resolvers';
import { landingUrl, requirePermission } from '@core/auth/permission.guard';

export default [
  { path: '', pathMatch: 'full', redirectTo: () => landingUrl() },
  {
    path: 'roles',
    title: 'الأدوار والصلاحيات',
    resolve: { data: needs('roles', 'departments', 'employees') },
    canActivate: [requirePermission('admin.roles')],
    loadComponent: () => import('./roles/roles-page').then((m) => m.RolesPage),
  },
  {
    path: 'users',
    title: 'المستخدمون',
    resolve: { data: needs('roles', 'departments', 'employees') },
    canActivate: [requirePermission('admin.users')],
    loadComponent: () => import('./users/users-page').then((m) => m.UsersPage),
  },
  {
    path: 'departments',
    title: 'الأقسام',
    resolve: { data: needs('departments') },
    canActivate: [requirePermission('admin.users')],
    loadComponent: () => import('./departments/departments-page').then((m) => m.DepartmentsPage),
  },
  {
    path: 'fields',
    title: 'الحقول المخصصة',
    resolve: { data: needs('customFields') },
    canActivate: [requirePermission('admin.fields')],
    loadComponent: () => import('./custom-fields/custom-fields-page').then((m) => m.CustomFieldsPage),
  },
  {
    path: 'file-types',
    title: 'أنواع الملفات',
    canActivate: [requirePermission('admin.fields')],
    loadComponent: () => import('./file-types/file-types-page').then((m) => m.FileTypesPage),
  },
  {
    path: 'audit-log',
    title: 'سجل العمليات',
    resolve: { data: needs('employees') },
    canActivate: [requirePermission('admin.audit')],
    loadComponent: () => import('./audit-log/audit-log-page').then((m) => m.AuditLogPage),
  },
] satisfies Routes;
