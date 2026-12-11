import { Pipe, PipeTransform } from '@angular/core';
import { IsoDate } from '@domain/models';
import { diffDays, parseIsoDate, todayIso } from '@domain/rules';

const numberFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const moneyFormat = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const compactMoney = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat('ar-SY-u-nu-latn', { day: 'numeric', month: 'short', year: 'numeric' });
const shortDate = new Intl.DateTimeFormat('ar-SY-u-nu-latn', { day: 'numeric', month: 'short' });
const dateTimeFormat = new Intl.DateTimeFormat('ar-SY-u-nu-latn', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

export const CURRENCY = '$';

export function formatMoney(value: number | null | undefined, compact = false): string {
  if (value === null || value === undefined) return '—';
  return `${(compact ? compactMoney : moneyFormat).format(value)} ${CURRENCY}`;
}

@Pipe({ name: 'money' })
export class MoneyPipe implements PipeTransform {
  transform(value: number | null | undefined, compact = false): string {
    return formatMoney(value, compact);
  }
}

@Pipe({ name: 'num' })
export class NumPipe implements PipeTransform {
  transform(value: number | null | undefined, suffix = ''): string {
    if (value === null || value === undefined) return '—';
    return numberFormat.format(value) + suffix;
  }
}

@Pipe({ name: 'arDate' })
export class ArDatePipe implements PipeTransform {
  transform(value: IsoDate | null | undefined, format: 'date' | 'short' | 'datetime' = 'date'): string {
    if (!value) return '—';
    if (format === 'datetime') return dateTimeFormat.format(new Date(value));
    const date = parseIsoDate(value);
    return (format === 'short' ? shortDate : dateFormat).format(date);
  }
}

@Pipe({ name: 'relativeDays' })
export class RelativeDaysPipe implements PipeTransform {
  transform(value: IsoDate | null | undefined): string {
    if (!value) return '—';
    const days = diffDays(todayIso(), value);
    if (days === 0) return 'اليوم';
    if (days === 1) return 'غداً';
    if (days === -1) return 'أمس';
    return days > 0 ? `بعد ${arCount(days, AR_COUNT_FORMS.day)}` : `منذ ${arCount(-days, AR_COUNT_FORMS.day)}`;
  }
}

/** Noun forms for Arabic number agreement: 1 and 2 stand alone, 3-10 take the plural, 11+ the singular after the digits. */
export interface ArCountForms {
  one: string;
  two: string;
  few: string;
  many: string;
}

/** Number + noun with Arabic agreement: 0 and 11+ → "45 مشروعاً", 1 → one, 2 → two (no digit), 3-10 → "5 مشاريع". */
export function arCount(n: number, forms: ArCountForms): string {
  const abs = Math.abs(Math.round(n));
  if (abs === 1) return forms.one;
  if (abs === 2) return forms.two;
  const digits = numberFormat.format(n);
  return abs >= 3 && abs <= 10 ? `${digits} ${forms.few}` : `${digits} ${forms.many}`;
}

const f = (one: string, two: string, few: string, many: string): ArCountForms => ({ one, two, few, many });

/** Ready-made forms used by `arCount`; pass the key to the pipe. */
export const AR_COUNT_FORMS = {
  day: f('يوم واحد', 'يومان', 'أيام', 'يوماً'),
  unit: f('وحدة واحدة', 'وحدتان', 'وحدات', 'وحدةً'),
  component: f('مكوّن واحد', 'مكوّنان', 'مكوّنات', 'مكوّناً'),
  project: f('مشروع واحد', 'مشروعان', 'مشاريع', 'مشروعاً'),
  projectActive: f('مشروع واحد قيد التنفيذ', 'مشروعان قيد التنفيذ', 'مشاريع قيد التنفيذ', 'مشروعاً قيد التنفيذ'),
  operationRunning: f('عملية واحدة جارية', 'عمليتان جاريتان', 'عمليات جارية', 'عملية جارية'),
  operationLate: f('عملية واحدة متأخرة', 'عمليتان متأخرتان', 'عمليات متأخرة', 'عملية متأخرة'),
  purchaseOpen: f('طلب شراء واحد مفتوح', 'طلبا شراء مفتوحان', 'طلبات شراء مفتوحة', 'طلب شراء مفتوحاً'),
  requestOpen: f('طلب واحد مفتوح', 'طلبان مفتوحان', 'طلبات مفتوحة', 'طلباً مفتوحاً'),
  requestLate: f('طلب واحد متأخر', 'طلبان متأخران', 'طلبات متأخرة', 'طلباً متأخراً'),
  attention: f('عنصر واحد يحتاج متابعة', 'عنصران يحتاجان متابعة', 'عناصر تحتاج متابعة', 'عنصراً يحتاج متابعة'),
  taskOverdue: f('مهمة واحدة متأخرة عن موعدها', 'مهمتان متأخرتان عن موعدها', 'مهام متأخرة عن موعدها', 'مهمة متأخرة عن موعدها'),
  cardLow: f('بطاقة واحدة تحت الحد الأدنى أو فارغة', 'بطاقتان تحت الحد الأدنى أو فارغتان', 'بطاقات تحت الحد الأدنى أو فارغة', 'بطاقةً تحت الحد الأدنى أو فارغة'),
  operation: f('عملية واحدة', 'عمليتان', 'عمليات', 'عملية'),
  item: f('عنصر واحد', 'عنصران', 'عناصر', 'عنصراً'),
  card: f('بطاقة واحدة', 'بطاقتان', 'بطاقات', 'بطاقةً'),
  supplier: f('مورد واحد', 'موردان', 'موردين', 'مورداً'),
  task: f('مهمة واحدة', 'مهمتان', 'مهام', 'مهمة'),
  taskNew: f('مهمة جديدة واحدة', 'مهمتان جديدتان', 'مهام جديدة', 'مهمة جديدة'),
  subComponent: f('مكوّن فرعي واحد', 'مكوّنان فرعيان', 'مكوّنات فرعية', 'مكوّناً فرعياً'),
  receipt: f('عملية إدخال واحدة', 'عمليتا إدخال', 'عمليات إدخال', 'عملية إدخال'),
  issue: f('عملية إخراج واحدة', 'عمليتا إخراج', 'عمليات إخراج', 'عملية إخراج'),
} satisfies Record<string, ArCountForms>;

export type ArCountKey = keyof typeof AR_COUNT_FORMS;

@Pipe({ name: 'arCount' })
export class ArCountPipe implements PipeTransform {
  transform(value: number | null | undefined, forms: ArCountKey | ArCountForms): string {
    if (value === null || value === undefined) return '—';
    return arCount(value, typeof forms === 'string' ? AR_COUNT_FORMS[forms] : forms);
  }
}
