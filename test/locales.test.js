import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('every translated README keeps the install command, examples and all link destinations', async () => {
  const english = await readFile('README.md', 'utf8');
  const references = (text) =>
    [...text.matchAll(/\]\(([^)]+)\)|(?:href|src)="([^"]+)"/g)].map((m) => m[1] ?? m[2]).sort();
  const snippets = (text) => text.replaceAll('\r', '').match(/```[\s\S]*?```/g);
  for (const language of ['ja', 'zh', 'hi', 'es', 'fr', 'it', 'pt-BR']) {
    const text = await readFile('README.' + language + '.md', 'utf8');
    assert.deepEqual(references(text), references(english), language);
    assert.deepEqual(snippets(text), snippets(english), language);
    assert.equal(text.includes('⟦'), false, language);
  }
});
