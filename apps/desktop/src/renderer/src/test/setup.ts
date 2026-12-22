/**
 * Test setup for the renderer: DOM matchers, and the few browser APIs jsdom
 * does not have but the menu (Radix) needs.
 */
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { MotionGlobalConfig } from 'motion/react'
import { afterEach } from 'vitest'

afterEach(() => cleanup())

// Motion's animations finish instantly in tests: they check what is shown, not the tween.
MotionGlobalConfig.skipAnimations = true

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver
Element.prototype.scrollIntoView ??= function scrollIntoView(): void {}
Element.prototype.hasPointerCapture ??= function hasPointerCapture(): boolean {
  return false
}
Element.prototype.releasePointerCapture ??= function releasePointerCapture(): void {}
