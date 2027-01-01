import './dom.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPinia, setActivePinia } from 'pinia';
import { useThemeStore } from '../src/stores/theme.ts';

const fresh = (stored?: string) => {
  localStorage.clear();
  if (stored) localStorage.setItem('sf-theme', stored);
  setActivePinia(createPinia());
  return useThemeStore();
};

test('theme store reads sf-theme and defaults to dark', () => {
  assert.equal(fresh().theme, 'dark');
  assert.equal(fresh('light').theme, 'light');
  assert.equal(fresh('purple').theme, 'dark');
});

test('toggling applies the theme to the page and remembers it', () => {
  const store = fresh();
  assert.equal(document.documentElement.dataset.theme, 'dark');

  store.toggle();

  assert.equal(store.theme, 'light');
  assert.equal(document.documentElement.dataset.theme, 'light');
  assert.equal(localStorage.getItem('sf-theme'), 'light');
});
