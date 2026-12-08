import { test, expect } from '@playwright/test'

test('broken on purpose (issue 148 check)', () => {
  expect(1).toBe(2)
})
