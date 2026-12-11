import { ToastService } from '@core/feedback/toast.service';

/** A spreadsheet beyond this is not usable, and reading it would take hundreds of requests. */
export const EXPORT_LIMIT = 100_000;

/**
 * Every record of a server-paged list, for an export. Refuses (and says so) when the filtered list is too long, so an
 * export is never silently cut short. Returns undefined when nothing should be written.
 */
export async function readAllPages<T>(
  read: (page: number) => Promise<{ items: readonly T[]; total: number }>,
  toast: ToastService,
  noun: string,
): Promise<T[] | undefined> {
  try {
    const first = await read(1);
    if (first.total > EXPORT_LIMIT) {
      toast.warning('النتائج كثيرة للتصدير', `${first.total.toLocaleString('en')} ${noun}. ضيّق الفلترة (مثلاً بالتاريخ) بحيث لا تزيد النتائج عن ${EXPORT_LIMIT.toLocaleString('en')}.`);
      return undefined;
    }
    if (first.total > 2000) toast.warning('جارٍ التصدير', `${first.total.toLocaleString('en')} ${noun}، قد يستغرق ذلك بعض الوقت.`);
    const items = [...first.items];
    for (let page = 2; items.length < first.total; page++) {
      const next = await read(page);
      if (!next.items.length) break;
      items.push(...next.items);
    }
    return items;
  } catch {
    toast.error('تعذّر التصدير', 'حاول مرة أخرى.');
    return undefined;
  }
}
