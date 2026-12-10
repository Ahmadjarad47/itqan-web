import { describe, expect, it } from 'vitest';
import { parseCsv } from './text-viewer';

describe('parseCsv', () => {
  it('handles quotes, doubled quotes and semicolons', () => {
    expect(parseCsv('a,"b,c","d""e"\r\n1,2,3')).toEqual([['a', 'b,c', 'd"e'], ['1', '2', '3']]);
    expect(parseCsv('a;b\n1;2')).toEqual([['a', 'b'], ['1', '2']]);
  });
});
