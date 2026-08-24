// dsh-moyu-video — 摸鱼背景视频插件（host 半）
//
// 通过官方 `webServer.tapIndex` 接缝，向每一次 index.html 响应注入：
//   1) 仅在背景模式开启时生效的基础 CSS
//   2) <video> 背景层元素（插在 <body> 起始处，位于 #root 之前）
//
// 视频的源、模糊、快捷键、设置面板等全部逻辑在 client 半（client.js）中。

export const name = 'moyu-video'

// 默认状态不覆盖 DSH 的任何背景或透明度。只有 client 给 html/body 加上
// dsh-moyu-video-active 时，背景视频才显示，且整个 #root 同步降到 20%。
const BASE_CSS = `
#dsh-moyu-video-bg {
  position: fixed; inset: 0; width: 100%; height: 100%;
  object-fit: cover; z-index: -1; pointer-events: none;
  opacity: 0; visibility: hidden; filter: none !important;
}
html.dsh-moyu-video-active,
html.dsh-moyu-video-active body,
html.dsh-moyu-video-active #root {
  background: transparent !important;
}
html.dsh-moyu-video-active #dsh-moyu-video-bg {
  opacity: 1; visibility: visible;
}
html.dsh-moyu-video-active #root {
  opacity: 0.2 !important;
}
`

/**
 * 向 index.html 注入背景层。
 * @param {string} html 原始 index.html 文本
 * @returns {string} 注入后的 html
 */
export function injectBackgroundLayer(html) {
  const style = '<style id="dsh-moyu-video-base">' + BASE_CSS + '</style>'
  const layers = '<video id="dsh-moyu-video-bg" muted loop playsinline preload="auto"></video>'

  let out = html

  // 样式注入到 </head> 之前，保证在样式表之后、靠后层叠，便于覆盖。
  const headEnd = /<\/head>/i.exec(out)
  if (headEnd) {
    out = out.slice(0, headEnd.index) + style + out.slice(headEnd.index)
  }

  // 背景层注入到 <body ...> 起始标签之后、#root 之前。
  const bodyOpen = /<body[^>]*>/i.exec(out)
  if (bodyOpen) {
    const at = bodyOpen.index + bodyOpen[0].length
    out = out.slice(0, at) + layers + out.slice(at)
  }

  return out
}

/**
 * Host 插件入口。
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {object} config
 */
export function apply(ctx, config) {
  ctx.inject(['webServer'], (httpCtx) => {
    httpCtx.effect(
      () => httpCtx.webServer.tapIndex((html) => injectBackgroundLayer(html)),
      'dsh-moyu-video: inject background video layer into index responses',
    )
  })
}
