import { BomNode, Project, RoutingOperation } from '@domain/models';
import { makeTask } from '../../testing/factories';
import { STANDALONE_CONTEXT, taskContext, taskName, taskTitle } from './task-display';

const node = { id: 'n1', name: 'غلاف' } as BomNode;
const project = { id: 'p1', code: 'ATL-1' } as Project;
const operation = { id: 'o1', sequence: 20, name: 'قص' } as RoutingOperation;

describe('taskTitle', () => {
  it('builds an operation title from the loaded operation', () => {
    expect(taskTitle(makeTask({ kind: 'operation', title: 'ignored' }), operation)).toBe('20 — قص');
  });

  it('uses the title the server sent when the routing is not readable', () => {
    expect(taskTitle(makeTask({ kind: 'operation', title: '20 — قص' }), undefined)).toBe('20 — قص');
  });

  it('keeps the custom title and a default for an empty one', () => {
    expect(taskTitle(makeTask({ title: 'جرد الورشة' }), undefined)).toBe('جرد الورشة');
    expect(taskTitle(makeTask(), undefined)).toBe('مهمة');
  });
});

describe('taskContext', () => {
  it('prefers the loaded component and project', () => {
    const task = makeTask({ nodeName: 'اسم من الخادم', projectCode: 'X-9' });
    expect(taskContext(task, node, project)).toBe('غلاف · ATL-1');
  });

  it('falls back to the names the server sent when the stores are empty', () => {
    expect(taskContext(makeTask({ nodeName: 'غلاف', projectCode: 'ATL-1' }), undefined, undefined)).toBe('غلاف · ATL-1');
    expect(taskContext(makeTask({ projectCode: 'ATL-1' }), undefined, undefined)).toBe('ATL-1');
  });

  it('uses the server context line, then the standalone text', () => {
    expect(taskContext(makeTask({ context: 'طلب شراء PR-4' }), undefined, undefined)).toBe('طلب شراء PR-4');
    expect(taskContext(makeTask(), undefined, undefined)).toBe(STANDALONE_CONTEXT);
  });
});

describe('taskName', () => {
  it('takes the loaded record first, then the sent name, else nothing', () => {
    expect(taskName({ name: 'علي' }, 'نسخة الخادم')).toBe('علي');
    expect(taskName(undefined, 'نسخة الخادم')).toBe('نسخة الخادم');
    expect(taskName(undefined, '')).toBeUndefined();
    expect(taskName(undefined, undefined)).toBeUndefined();
  });
});
