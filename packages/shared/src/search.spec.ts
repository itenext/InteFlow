import { describe, expect, it } from 'vitest';
import { searchSnippet, searchTerms } from './search.js';

describe('searchTerms', () => {
  it('splits on spaces, lower-cases and removes duplicates', () => {
    expect(searchTerms('  Login  PAGE login ')).toEqual(['login', 'page']);
  });

  it('keeps at most 8 words', () => {
    expect(searchTerms('a b c d e f g h i j')).toHaveLength(8);
  });
});

describe('searchSnippet', () => {
  it('returns short text whole, without Markdown markers', () => {
    expect(
      searchSnippet('## Release **plan**\n- [x] ship `v2` [docs](https://x)', [
        'plan',
      ]),
    ).toBe('Release plan ship v2 docs');
  });

  it('cuts long text around the first match', () => {
    const text = `${'intro words '.repeat(30)}the invoice is late ${'tail words '.repeat(30)}`;
    const snippet = searchSnippet(text, ['invoice'], 60);
    expect(snippet).toContain('invoice');
    expect(snippet.startsWith('…')).toBe(true);
    expect(snippet.endsWith('…')).toBe(true);
    expect(snippet.length).toBeLessThanOrEqual(62);
  });

  it('starts at the beginning when nothing matches', () => {
    const snippet = searchSnippet('word '.repeat(100), ['zzz'], 40);
    expect(snippet.startsWith('word')).toBe(true);
    expect(snippet.endsWith('…')).toBe(true);
  });
});
