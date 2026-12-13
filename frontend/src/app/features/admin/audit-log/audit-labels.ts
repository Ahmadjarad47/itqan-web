import { AuditAction, AuditEntry } from '@domain/models';

/** The kinds of records the audit log holds, by table, grouped as the menu groups them. */
export const AUDIT_ENTITY_GROUPS: readonly { readonly label: string; readonly entities: readonly (readonly [string, string])[] }[] = [
  {
    label: 'المشاريع والتنظيم',
    entities: [
      ['org.programs', 'برنامج'],
      ['org.projects', 'مشروع'],
      ['org.project_models', 'نموذج مشروع'],
      ['org.serial_units', 'وحدة تسلسلية'],
      ['org.model_configuration_items', 'بند تكوين'],
      ['org.company_profile', 'بيانات الشركة'],
    ],
  },
  {
    label: 'شجرة المنتج',
    entities: [
      ['bom.nodes', 'مكوّن'],
      ['bom.node_versions', 'إصدار مكوّن'],
      ['bom.node_materials', 'مادة مكوّن'],
      ['bom.node_impacts', 'تأثير مكوّن'],
      ['bom.version_compatibility', 'توافق إصدارات'],
    ],
  },
  {
    label: 'المشتريات',
    entities: [
      ['procurement.purchase_requests', 'طلب شراء'],
      ['procurement.purchase_stages', 'مرحلة شراء'],
      ['procurement.purchase_awards', 'ترسية شراء'],
      ['procurement.supplier_quotes', 'عرض سعر'],
      ['procurement.eta_revisions', 'تعديل موعد وصول'],
      ['procurement.suppliers', 'مورد'],
      ['procurement.supplier_contacts', 'جهة اتصال مورد'],
    ],
  },
  {
    label: 'المستودعات',
    entities: [
      ['inventory.materials', 'صنف'],
      ['inventory.stock_movements', 'حركة مستودع'],
      ['inventory.stock_locations', 'رصيد موقع'],
      ['inventory.warehouses', 'مستودع'],
      ['inventory.shelves', 'رف'],
      ['inventory.requisitions', 'طلب صرف'],
      ['inventory.requisition_lines', 'سطر طلب صرف'],
      ['inventory.reservations', 'حجز'],
      ['inventory.production_orders', 'أمر إنتاج'],
      ['inventory.catalog_options', 'خيار تصنيف'],
    ],
  },
  {
    label: 'الإنتاج',
    entities: [
      ['production.operations', 'عملية مسار'],
      ['production.operation_inputs', 'مدخل عملية'],
      ['production.operation_consumables', 'مستهلك عملية'],
      ['production.operation_groups', 'مجموعة عمليات'],
      ['production.workstations', 'محطة عمل'],
      ['production.workstation_rates', 'سعر محطة'],
      ['production.station_operations', 'عملية محطة'],
      ['production.lines', 'خط إنتاج'],
    ],
  },
  {
    label: 'المهام',
    entities: [
      ['tasks.tasks', 'مهمة'],
      ['tasks.task_events', 'حدث مهمة'],
      ['tasks.task_messages', 'رسالة مهمة'],
      ['tasks.task_progress', 'تقدم مهمة'],
    ],
  },
  {
    label: 'الملفات',
    entities: [
      ['files.attachments', 'ملف'],
      ['files.folders', 'مجلد'],
      ['files.file_type_rules', 'أنواع الملفات'],
    ],
  },
  {
    label: 'إدارة النظام',
    entities: [
      ['people.employees', 'مستخدم'],
      ['people.roles', 'دور'],
      ['people.departments', 'قسم'],
      ['custom.field_definitions', 'حقل مخصص'],
      ['system.backups', 'نسخة احتياطية'],
    ],
  },
];

const ENTITY_LABELS = new Map(AUDIT_ENTITY_GROUPS.flatMap((g) => g.entities));

/** The kind of record in Arabic; an unknown table shows as it is. */
export function entityLabel(entity: string): string {
  return ENTITY_LABELS.get(entity) ?? entity;
}

export const ACTION_LABELS: Readonly<Record<AuditAction, string>> = {
  insert: 'إضافة',
  update: 'تعديل',
  delete: 'حذف',
};

const FIELD_LABELS: Readonly<Record<string, string>> = {
  id: 'المعرّف',
  name: 'الاسم',
  code: 'الرمز',
  title: 'العنوان',
  number: 'الرقم',
  description: 'الوصف',
  notes: 'ملاحظات',
  status: 'الحالة',
  stage: 'المرحلة',
  kind: 'النوع',
  type: 'النوع',
  category: 'الفئة',
  quantity: 'الكمية',
  unit: 'الوحدة',
  unitCost: 'تكلفة الوحدة',
  unitPrice: 'سعر الوحدة',
  price: 'السعر',
  total: 'الإجمالي',
  email: 'البريد',
  phone: 'الهاتف',
  city: 'المدينة',
  rating: 'التقييم',
  color: 'اللون',
  label: 'التسمية',
  event: 'الحدث',
  message: 'الرسالة',
  progress: 'التقدم',
  permissions: 'الصلاحيات',
  customFields: 'الحقول المخصصة',
  roleId: 'الدور',
  departmentId: 'القسم',
  projectId: 'المشروع',
  parentId: 'الأب',
  nodeId: 'المكوّن',
  materialId: 'الصنف',
  warehouseId: 'المستودع',
  supplierId: 'المورد',
  workstationId: 'المحطة',
  assigneeId: 'المكلَّف',
  startDate: 'تاريخ البدء',
  endDate: 'تاريخ الانتهاء',
  dueDate: 'الموعد',
  date: 'التاريخ',
  active: 'نشط',
  isActive: 'نشط',
  isDeleted: 'محذوف',
  deletedAt: 'تاريخ الحذف',
  deletedBy: 'حذفه',
  createdAt: 'تاريخ الإنشاء',
  createdBy: 'أنشأه',
  updatedAt: 'آخر تعديل',
  updatedBy: 'عدّله',
};

/** Columns that only stamp the change itself: left out of the short summary of an update. */
const STAMPS = new Set(['createdAt', 'createdBy', 'updatedAt', 'updatedBy', 'deletedAt', 'deletedBy', 'version']);

export function fieldLabel(field: string): string {
  return FIELD_LABELS[field] ?? field;
}

const NAME_FIELDS = ['name', 'title', 'code', 'number', 'label', 'event', 'message'];

/** A readable name of the record from its values (its name, title, code…), or empty when it has none. */
export function recordName(entry: AuditEntry): string {
  if (entry.recordName) return entry.recordName;
  for (const values of [entry.after, entry.before]) {
    if (!values) continue;
    for (const field of NAME_FIELDS) {
      const value = values[field];
      if (typeof value === 'string' && value.trim()) return value.trim();
      if (typeof value === 'number') return String(value);
    }
  }
  return '';
}

/** The names of the columns an update changed, stamps left out. */
export function changedFields(entry: AuditEntry): string[] {
  if (entry.action !== 'update') return [];
  return Object.keys(entry.after ?? entry.before ?? {}).filter((field) => !STAMPS.has(field));
}

export interface AuditRow {
  readonly field: string;
  readonly label: string;
  readonly before: string;
  readonly after: string;
}

/** Every column of the entry, with its value before and after the change, as text. */
export function auditRows(entry: AuditEntry): AuditRow[] {
  const fields = [...new Set([...Object.keys(entry.before ?? {}), ...Object.keys(entry.after ?? {})])];
  return fields.map((field) => ({
    field,
    label: fieldLabel(field),
    before: entry.before ? formatValue(entry.before[field]) : '',
    after: entry.after ? formatValue(entry.after[field]) : '',
  }));
}

export function formatValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'boolean') return value ? 'نعم' : 'لا';
  if (typeof value === 'string') return value === '' ? '—' : value;
  if (typeof value === 'number') return String(value);
  if (Array.isArray(value) && value.every((item) => typeof item !== 'object')) return value.length ? value.join('، ') : '—';
  return JSON.stringify(value);
}

