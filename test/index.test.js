import test from 'node:test'
import assert from 'node:assert/strict'

import { injectBackgroundLayer } from '../index.js'

test('injects one background video before the app root', () => {
  const html = '<!doctype html><html><head><title>DSH</title></head><body><div id="root"></div></body></html>'
  const output = injectBackgroundLayer(html)

  assert.match(output, /<style id="dsh-moyu-video-base">/)
  assert.match(output, /<video id="dsh-moyu-video-bg" muted loop playsinline preload="auto"><\/video>/)
  assert.ok(output.indexOf('dsh-moyu-video-bg') < output.indexOf('<div id="root">'))
  assert.doesNotMatch(output, /id="dsh-moyu-video-scrim"/)
})

test('scopes transparency to the active background mode', () => {
  const output = injectBackgroundLayer('<html><head></head><body><div id="root"></div></body></html>')

  assert.match(output, /html\.dsh-moyu-video-active #root \{\s*opacity: 0\.2 !important;/)
  assert.match(output, /#dsh-moyu-video-bg \{[\s\S]*opacity: 0; visibility: hidden;/)
  assert.match(output, /html\.dsh-moyu-video-active #dsh-moyu-video-bg \{\s*opacity: 1; visibility: visible;/)
  assert.doesNotMatch(output, /html, body \{ background: transparent/)
})

test('keeps input html intact when head or body is absent', () => {
  assert.equal(injectBackgroundLayer('<main>fragment</main>'), '<main>fragment</main>')
})
