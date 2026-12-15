import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { beforeEach, afterEach, vi } from 'vitest';

beforeEach(() => {
  if (typeof window !== 'undefined' && !URL.createObjectURL) {
    URL.createObjectURL = () => 'blob:local-clip';
    URL.revokeObjectURL = () => {};
  }
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  // passwordKey.test.ts runs in the node environment, which has no DOM.
  if (typeof window !== 'undefined') {
    localStorage.clear();
    window.history.replaceState(null, '', '/');
  }
});
