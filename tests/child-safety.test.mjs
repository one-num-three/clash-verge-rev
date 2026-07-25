import assert from 'node:assert/strict'
import test from 'node:test'

import { normalizeChildSafetyDomain } from '../src/utils/child-safety.ts'

test('normalizes a pasted URL for the kids page', () => {
  assert.equal(
    normalizeChildSafetyDomain(' https://WWW.Example.com/path '),
    'example.com',
  )
})

test('rejects empty, IP, wildcard, and whitespace-containing input', () => {
  for (const value of ['', '127.0.0.1', '*.example.com', 'bad domain.com']) {
    assert.equal(normalizeChildSafetyDomain(value), undefined)
  }
})
