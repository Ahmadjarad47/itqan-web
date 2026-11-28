import { INPUT_KIND_LABELS } from './routing';

describe('operation input kinds', () => {
  it('offer only the kinds the server accepts: components and operation outputs', () => {
    expect(Object.keys(INPUT_KIND_LABELS)).toEqual(['component', 'operation']);
  });
});
