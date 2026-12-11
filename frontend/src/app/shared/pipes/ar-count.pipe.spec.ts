import { AR_COUNT_FORMS, ArCountPipe, arCount } from './format.pipes';

const forms = { one: 'مشروع واحد', two: 'مشروعان', few: 'مشاريع', many: 'مشروعاً' };

describe('arCount agrees the noun with the number', () => {
  it('zero and eleven or more take the singular after the digits', () => {
    expect(arCount(0, forms)).toBe('0 مشروعاً');
    expect(arCount(11, forms)).toBe('11 مشروعاً');
    expect(arCount(45, forms)).toBe('45 مشروعاً');
  });

  it('one and two stand alone', () => {
    expect(arCount(1, forms)).toBe('مشروع واحد');
    expect(arCount(2, forms)).toBe('مشروعان');
  });

  it('three to ten take the plural', () => {
    expect(arCount(3, forms)).toBe('3 مشاريع');
    expect(arCount(10, forms)).toBe('10 مشاريع');
  });

  it('formats big numbers like the num pipe', () => {
    expect(arCount(1200, forms)).toBe('1,200 مشروعاً');
  });
});

describe('arCount pipe', () => {
  const pipe = new ArCountPipe();

  it('takes ready-made forms by key', () => {
    expect(pipe.transform(5, 'day')).toBe('5 أيام');
    expect(pipe.transform(2, 'day')).toBe('يومان');
    expect(pipe.transform(28, 'operationRunning')).toBe('28 عملية جارية');
    expect(pipe.transform(15, AR_COUNT_FORMS.unit)).toBe('15 وحدةً');
  });

  it('shows a dash for a missing number', () => {
    expect(pipe.transform(null, 'day')).toBe('—');
  });
});
