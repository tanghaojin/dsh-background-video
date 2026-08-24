// dsh-moyu-video — 背景视频插件（client 半）
// 浏览器侧：F8 切换背景播放；设置面板先预览，点击播放后才应用。

window.__ModuleLoader__.load({
  id: 'dsh-moyu-video',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    const React = require('react')

    const STORE_KEY = 'dsh-moyu-video:config'
    const DB_NAME = 'dsh-moyu-video'
    const DB_STORE = 'files'
    const LEGACY_FILE_KEY = 'video'
    const VIDEO_ID = 'dsh-moyu-video-bg'
    const ACTIVE_CLASS = 'dsh-moyu-video-active'
    const DEFAULT_PLAY_KEY = { key: 'F8', code: 'F8' }

    function emptySource() {
      return { type: 'url', url: '', localId: '', localName: '' }
    }

    function defaults() {
      return {
        configVersion: 2,
        draftSource: emptySource(),
        appliedSource: null,
        playback: { muted: false, volume: 1, rate: 1, currentTime: 0 },
        playKey: { key: 'F8', code: 'F8' },
      }
    }

    function clamp(value, min, max, fallback) {
      const n = Number(value)
      return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback
    }

    function normalizeKey(value) {
      if (value && typeof value === 'object' && value.code) {
        return { key: value.key || value.code, code: value.code }
      }
      if (typeof value === 'string' && value) return { key: value, code: value }
      return { key: DEFAULT_PLAY_KEY.key, code: DEFAULT_PLAY_KEY.code }
    }

    function normalizeSource(value) {
      const source = value && typeof value === 'object' ? value : {}
      return {
        type: source.type === 'local' ? 'local' : 'url',
        url: typeof source.url === 'string' ? source.url : '',
        localId: typeof source.localId === 'string' ? source.localId : '',
        localName: typeof source.localName === 'string' ? source.localName : '',
      }
    }

    function legacySource(raw) {
      if (!raw || typeof raw !== 'object') return emptySource()
      return normalizeSource({
        type: raw.sourceType,
        url: raw.url,
        localId: raw.sourceType === 'local' && raw.localName ? LEGACY_FILE_KEY : '',
        localName: raw.localName,
      })
    }

    function isUsableSource(source) {
      if (!source) return false
      return source.type === 'local' ? !!source.localId : !!String(source.url || '').trim()
    }

    function sameSource(a, b) {
      if (!a || !b || a.type !== b.type) return false
      return a.type === 'local'
        ? a.localId === b.localId
        : String(a.url || '').trim() === String(b.url || '').trim()
    }

    function sourceKey(source) {
      if (!isUsableSource(source)) return ''
      return source.type === 'local'
        ? 'local:' + source.localId
        : 'url:' + String(source.url || '').trim()
    }

    function normalizeConfig(raw) {
      const input = raw && typeof raw === 'object' ? raw : {}
      const hasNewDraft = input.draftSource && typeof input.draftSource === 'object'
      const draftSource = hasNewDraft ? normalizeSource(input.draftSource) : legacySource(input)
      let appliedSource = null
      if (Object.prototype.hasOwnProperty.call(input, 'appliedSource')) {
        const normalized = normalizeSource(input.appliedSource)
        appliedSource = isUsableSource(normalized) ? normalized : null
      } else if (isUsableSource(draftSource)) {
        // 旧版本只有一个立即应用的源；迁移后让 F8 仍可继续播放它。
        appliedSource = normalizeSource(draftSource)
      }
      const oldPlayback = input.playback && typeof input.playback === 'object' ? input.playback : {}
      // v0.2 首版错误地把默认值设为了静音。无版本配置在迁移时改为有声；
      // 迁移完成后继续尊重用户在预览播放器中明确设置的静音状态。
      const hasSoundPreference = Number(input.configVersion) >= 2 && typeof oldPlayback.muted === 'boolean'
      return {
        configVersion: 2,
        draftSource,
        appliedSource,
        playback: {
          muted: hasSoundPreference ? oldPlayback.muted : false,
          volume: clamp(oldPlayback.volume, 0, 1, 1),
          rate: clamp(oldPlayback.rate, 0.25, 4, 1),
          currentTime: Math.max(0, Number.isFinite(Number(oldPlayback.currentTime)) ? Number(oldPlayback.currentTime) : 0),
        },
        playKey: normalizeKey(input.playKey),
      }
    }

    function loadConfig() {
      try {
        const raw = window.localStorage.getItem(STORE_KEY)
        return raw ? JSON.parse(raw) : null
      } catch (e) { return null }
    }

    function saveConfig(cfg) {
      try { window.localStorage.setItem(STORE_KEY, JSON.stringify(cfg)) } catch (e) {}
    }

    function idbOpen() {
      return new Promise((resolve, reject) => {
        let req
        try { req = window.indexedDB.open(DB_NAME, 1) } catch (e) { reject(e); return }
        req.onupgradeneeded = () => {
          const db = req.result
          if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE)
        }
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
    }

    function idbPut(key, value) {
      return idbOpen().then((db) => new Promise((resolve, reject) => {
        const tx = db.transaction(DB_STORE, 'readwrite')
        tx.objectStore(DB_STORE).put(value, key)
        tx.oncomplete = () => { db.close(); resolve() }
        tx.onerror = () => { db.close(); reject(tx.error) }
      }))
    }

    function idbGet(key) {
      return idbOpen().then((db) => new Promise((resolve, reject) => {
        const tx = db.transaction(DB_STORE, 'readonly')
        const req = tx.objectStore(DB_STORE).get(key)
        req.onsuccess = () => { db.close(); resolve(req.result || null) }
        req.onerror = () => { db.close(); reject(req.error) }
      }))
    }

    function idbDelete(key) {
      if (!key) return Promise.resolve()
      return idbOpen().then((db) => new Promise((resolve, reject) => {
        const tx = db.transaction(DB_STORE, 'readwrite')
        tx.objectStore(DB_STORE).delete(key)
        tx.oncomplete = () => { db.close(); resolve() }
        tx.onerror = () => { db.close(); reject(tx.error) }
      }))
    }

    function ensureEl(id, tag) {
      let el = document.getElementById(id)
      if (!el) {
        el = document.createElement(tag)
        el.id = id
        document.body.insertBefore(el, document.body.firstChild)
      }
      return el
    }

    function waitForMetadata(video) {
      if (video.readyState >= 1) return Promise.resolve()
      return new Promise((resolve, reject) => {
        const timeout = window.setTimeout(() => finish(new Error('视频加载超时')), 15000)
        const onLoaded = () => finish()
        const onError = () => finish(new Error('视频地址无法加载或格式不受支持'))
        function finish(error) {
          window.clearTimeout(timeout)
          video.removeEventListener('loadedmetadata', onLoaded)
          video.removeEventListener('error', onError)
          if (error) reject(error)
          else resolve()
        }
        video.addEventListener('loadedmetadata', onLoaded)
        video.addEventListener('error', onError)
      })
    }

    function setMediaTime(video, seconds) {
      if (!video || !Number.isFinite(Number(seconds))) return
      const duration = Number(video.duration)
      const max = Number.isFinite(duration) && duration > 0 ? Math.max(0, duration - 0.05) : Number(seconds)
      try { video.currentTime = Math.max(0, Math.min(Number(seconds), max)) } catch (e) {}
    }

    const controller = {
      cfg: null,
      video: null,
      active: false,
      captureTarget: false,
      appliedSourceKey: '',
      backgroundObjectUrl: null,
      localFiles: new Map(),
      listeners: new Set(),
      message: '',
      progressSaveAt: 0,
      busy: false,
      subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn) },
      notify() { this.listeners.forEach((fn) => fn()) },
      commit() { saveConfig(this.cfg); this.notify() },
      setMessage(message) { this.message = message || ''; this.notify() },
      setDraftSource(patch) {
        this.cfg.draftSource = normalizeSource(Object.assign({}, this.cfg.draftSource, patch))
        this.commit()
      },
      setPlayKey(key) { this.cfg.playKey = normalizeKey(key); this.commit() },
      rememberLocalFile(id, file) { this.localFiles.set(id, file) },
      setActiveClass(active) {
        document.documentElement.classList.toggle(ACTIVE_CLASS, active)
        document.body.classList.toggle(ACTIVE_CLASS, active)
      },
      persistProgress(forceNotify) {
        if (!this.video || !this.cfg || !this.cfg.appliedSource) return
        const time = Number(this.video.currentTime)
        if (Number.isFinite(time)) this.cfg.playback.currentTime = Math.max(0, time)
        this.cfg.playback.volume = clamp(this.video.volume, 0, 1, this.cfg.playback.volume)
        this.cfg.playback.muted = !!this.video.muted
        this.cfg.playback.rate = clamp(this.video.playbackRate, 0.25, 4, this.cfg.playback.rate)
        saveConfig(this.cfg)
        if (forceNotify) this.notify()
      },
      stop() {
        if (this.video) { this.persistProgress(false); this.video.pause() }
        this.active = false
        this.setActiveClass(false)
        this.persistProgress(true)
      },
      async resolveLocalSource(source) {
        const memoryFile = this.localFiles.get(source.localId)
        const blob = memoryFile || await idbGet(source.localId)
        if (!blob) throw new Error('本地视频文件已不存在，请重新选择')
        return URL.createObjectURL(blob)
      },
      async loadBackgroundSource(source) {
        if (!isUsableSource(source)) throw new Error('请先选择并应用一个视频')
        const key = sourceKey(source)
        if (this.appliedSourceKey === key && this.video.getAttribute('src')) {
          await waitForMetadata(this.video)
          return
        }
        this.video.pause()
        if (this.backgroundObjectUrl) {
          URL.revokeObjectURL(this.backgroundObjectUrl)
          this.backgroundObjectUrl = null
        }
        let src
        if (source.type === 'local') {
          src = await this.resolveLocalSource(source)
          this.backgroundObjectUrl = src
        } else {
          src = String(source.url || '').trim()
        }
        this.appliedSourceKey = key
        this.video.src = src
        this.video.load()
        try { await waitForMetadata(this.video) } catch (error) { this.appliedSourceKey = ''; throw error }
      },
      applyPlayback(playback) {
        this.video.loop = true
        this.video.defaultMuted = false
        this.video.removeAttribute('muted')
        this.video.volume = clamp(playback.volume, 0, 1, 1)
        this.video.muted = !!playback.muted
        this.video.playbackRate = clamp(playback.rate, 0.25, 4, 1)
        setMediaTime(this.video, playback.currentTime)
      },
      async start() {
        if (this.active || this.busy) return
        if (!isUsableSource(this.cfg.appliedSource)) {
          this.setMessage('请先在视频预览中点击“播放”，再使用快捷键。')
          return
        }
        this.busy = true
        try {
          await this.loadBackgroundSource(this.cfg.appliedSource)
          this.applyPlayback(this.cfg.playback)
          this.setActiveClass(true)
          await this.video.play()
          this.active = true
          this.message = ''
          this.notify()
        } catch (error) {
          this.active = false
          this.setActiveClass(false)
          this.setMessage(error && error.message ? error.message : '背景视频播放失败')
        } finally {
          this.busy = false
        }
      },
      toggle() {
        if (this.busy) return
        if (this.active) this.stop()
        else this.start()
      },
      async applyPreview(preview, previewSource) {
        if (this.busy) throw new Error('背景视频正在切换，请稍候')
        const source = normalizeSource(previewSource || this.cfg.draftSource)
        if (!preview || preview.readyState < 1 || !isUsableSource(source)) throw new Error('预览尚未加载完成')
        this.busy = true
        preview.pause()
        if (this.active) this.persistProgress(false)
        const previousConfig = normalizeConfig(this.cfg)
        const previousWasActive = this.active
        const nextPlayback = {
          muted: !!preview.muted,
          volume: clamp(preview.volume, 0, 1, 1),
          rate: clamp(preview.playbackRate, 0.25, 4, 1),
          currentTime: Math.max(0, Number(preview.currentTime) || 0),
        }
        try {
          await this.loadBackgroundSource(source)
          this.cfg.appliedSource = normalizeSource(source)
          this.cfg.playback = nextPlayback
          this.applyPlayback(nextPlayback)
          this.setActiveClass(true)
          await this.video.play()
          this.active = true
          this.message = ''
          saveConfig(this.cfg)
          this.notify()
          const oldLocalId = previousConfig.appliedSource && previousConfig.appliedSource.type === 'local'
            ? previousConfig.appliedSource.localId : ''
          if (oldLocalId && oldLocalId !== source.localId && oldLocalId !== this.cfg.draftSource.localId) {
            this.localFiles.delete(oldLocalId)
            idbDelete(oldLocalId).catch(() => {})
          }
        } catch (error) {
          this.cfg = previousConfig
          saveConfig(this.cfg)
          this.active = false
          this.setActiveClass(false)
          if (previousWasActive && isUsableSource(previousConfig.appliedSource)) {
            try {
              await this.loadBackgroundSource(previousConfig.appliedSource)
              this.applyPlayback(previousConfig.playback)
              this.setActiveClass(true)
              await this.video.play()
              this.active = true
            } catch (restoreError) {}
          }
          this.setMessage(error && error.message ? error.message : '背景视频播放失败')
          throw error
        } finally {
          this.busy = false
        }
      },
      async clear() {
        this.stop()
        const ids = new Set([LEGACY_FILE_KEY])
        const draft = this.cfg.draftSource
        const applied = this.cfg.appliedSource
        if (draft && draft.localId) ids.add(draft.localId)
        if (applied && applied.localId) ids.add(applied.localId)
        const retainedPlayKey = normalizeKey(this.cfg.playKey)
        this.cfg = defaults()
        this.cfg.playKey = retainedPlayKey
        this.appliedSourceKey = ''
        this.captureTarget = false
        this.message = ''
        this.localFiles.clear()
        if (this.backgroundObjectUrl) { URL.revokeObjectURL(this.backgroundObjectUrl); this.backgroundObjectUrl = null }
        this.video.removeAttribute('src')
        this.video.load()
        saveConfig(this.cfg)
        this.notify()
        await Promise.all(Array.from(ids).map((id) => idbDelete(id).catch(() => {})))
      },
    }

    function matchesKey(event, key) { return !!key && (event.code === key.code || event.key === key.key) }
    function isFnKey(key) { return !!key && /^F\d+$/i.test(key.code || key.key || '') }
    function isEditable(element) {
      if (!element) return false
      const tag = element.tagName
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!element.isContentEditable
    }

    exports.name = 'moyu-video'
    exports.inject = ['slots']
    exports.apply = function (ctx, config) {
      const slots = ctx.get('slots')
      if (slots === undefined) return
      const video = ensureEl(VIDEO_ID, 'video')
      // 旧 Host 注入的视频带 muted 属性；运行态声音完全由预览设置控制。
      video.defaultMuted = false
      video.removeAttribute('muted')
      video.muted = false
      const legacyScrim = document.getElementById('dsh-moyu-video-scrim')
      if (legacyScrim) legacyScrim.remove()
      controller.video = video
      controller.active = false
      controller.appliedSourceKey = ''
      controller.setActiveClass(false)
      // 单独规范化浏览器配置，避免新版 bundle 默认字段遮住旧 localStorage 字段。
      controller.cfg = normalizeConfig(loadConfig() || config || {})
      saveConfig(controller.cfg)
      if (isUsableSource(controller.cfg.appliedSource)) {
        controller.loadBackgroundSource(controller.cfg.appliedSource)
          .then(() => controller.applyPlayback(controller.cfg.playback)).catch(() => {})
      }

      function onKeydown(event) {
        if (controller.captureTarget) {
          event.preventDefault()
          event.stopPropagation()
          controller.captureTarget = false
          controller.setPlayKey({ key: event.key || event.code, code: event.code || event.key })
          return
        }
        const key = controller.cfg && controller.cfg.playKey
        if (!matchesKey(event, key)) return
        if (isEditable(event.target) && !isFnKey(key)) return
        event.preventDefault()
        controller.toggle()
      }
      function onTimeUpdate() {
        if (!controller.active) return
        const now = Date.now()
        if (now - controller.progressSaveAt >= 2000) {
          controller.progressSaveAt = now
          controller.persistProgress(false)
        }
      }
      function onBeforeUnload() { controller.persistProgress(false) }
      window.addEventListener('keydown', onKeydown, true)
      window.addEventListener('beforeunload', onBeforeUnload)
      video.addEventListener('timeupdate', onTimeUpdate)
      ctx.effect(() => () => {
        window.removeEventListener('keydown', onKeydown, true)
        window.removeEventListener('beforeunload', onBeforeUnload)
        video.removeEventListener('timeupdate', onTimeUpdate)
        controller.stop()
      }, 'dsh-moyu-video: playback controls')
      slots.inject('settings.section', () => slots.register(
        { name: 'settings.section', id: 'moyu-video', order: 300, label: '背景视频' },
        () => React.createElement(SettingsPanel),
      ))
    }

    function SettingsPanel() {
      const [, force] = React.useReducer((value) => value + 1, 0)
      React.useEffect(() => controller.subscribe(force), [])
      const cfg = controller.cfg || defaults()
      const draft = cfg.draftSource || emptySource()
      const previewRef = React.useRef(null)
      const [debouncedSource, setDebouncedSource] = React.useState(normalizeSource(draft))
      const [previewSrc, setPreviewSrc] = React.useState('')
      const [previewReady, setPreviewReady] = React.useState(false)
      const [previewError, setPreviewError] = React.useState('')
      const [applying, setApplying] = React.useState(false)

      React.useEffect(() => {
        if (draft.type === 'local') { setDebouncedSource(normalizeSource(draft)); return undefined }
        const timer = window.setTimeout(() => setDebouncedSource(normalizeSource(draft)), 500)
        return () => window.clearTimeout(timer)
      }, [draft.type, draft.url, draft.localId, draft.localName])

      React.useEffect(() => {
        let cancelled = false
        let objectUrl = ''
        setPreviewReady(false)
        setPreviewError('')
        setPreviewSrc('')
        if (!isUsableSource(debouncedSource)) return undefined
        if (debouncedSource.type === 'url') { setPreviewSrc(String(debouncedSource.url || '').trim()); return undefined }
        const memoryFile = controller.localFiles.get(debouncedSource.localId)
        const blobPromise = memoryFile ? Promise.resolve(memoryFile) : idbGet(debouncedSource.localId)
        blobPromise.then((blob) => {
          if (!blob) throw new Error('本地视频文件已不存在，请重新选择')
          objectUrl = URL.createObjectURL(blob)
          if (!cancelled) setPreviewSrc(objectUrl)
        }).catch((error) => { if (!cancelled) setPreviewError(error.message || '本地视频读取失败') })
        return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl) }
      }, [debouncedSource.type, debouncedSource.url, debouncedSource.localId])

      React.useEffect(() => {
        const preview = previewRef.current
        if (!preview || controller.active || !sameSource(debouncedSource, cfg.appliedSource)) return
        preview.volume = clamp(cfg.playback.volume, 0, 1, 1)
        preview.muted = !!cfg.playback.muted
        preview.playbackRate = clamp(cfg.playback.rate, 0.25, 4, 1)
        if (preview.readyState >= 1) setMediaTime(preview, cfg.playback.currentTime)
      }, [controller.active, cfg.playback.currentTime, cfg.playback.volume, cfg.playback.muted, cfg.playback.rate, previewReady])

      const styles = {
        section: { display: 'flex', flexDirection: 'column', gap: '16px' },
        row: { display: 'flex', flexDirection: 'column', gap: '6px' },
        label: { fontSize: '12px', lineHeight: '18px', color: 'var(--dsw-alias-label-secondary)' },
        hint: { fontSize: '12px', lineHeight: '18px', color: 'var(--dsw-alias-label-caption)' },
        error: { fontSize: '12px', lineHeight: '18px', color: 'var(--dsw-alias-status-error, #d44)' },
        input: { minWidth: 0, flex: 1, padding: '5px 8px', borderRadius: '6px', border: '1px solid var(--dsw-alias-border-l2)', background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)', fontSize: '13px' },
        button: { flexShrink: 0, padding: '4px 12px', borderRadius: '6px', cursor: 'pointer', fontSize: '13px', lineHeight: '20px', border: '1px solid var(--dsw-alias-border-l2)', background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)' },
      }

      const previewMatchesDraft = sameSource(draft, debouncedSource)
      const applyButton = React.createElement('button', {
        type: 'button',
        style: Object.assign({}, styles.button, (!previewReady || applying || !previewMatchesDraft) ? { opacity: 0.5, cursor: 'not-allowed' } : {}),
        disabled: !previewReady || applying || !previewMatchesDraft,
        onClick: async () => {
          setApplying(true); setPreviewError('')
          try { await controller.applyPreview(previewRef.current, debouncedSource) }
          catch (error) { setPreviewError(error.message || '背景视频播放失败') }
          finally { setApplying(false) }
        },
      }, applying ? '应用中…' : '▶ 播放')

      const onFile = async (event) => {
        const file = event.target.files && event.target.files[0]
        if (!file) return
        const id = 'local:' + Date.now() + ':' + Math.random().toString(36).slice(2)
        const oldDraftId = draft.type === 'local' ? draft.localId : ''
        try {
          await idbPut(id, file)
          controller.rememberLocalFile(id, file)
          controller.setDraftSource({ type: 'local', localId: id, localName: file.name })
          if (oldDraftId && oldDraftId !== id && (!cfg.appliedSource || oldDraftId !== cfg.appliedSource.localId)) {
            controller.localFiles.delete(oldDraftId)
            idbDelete(oldDraftId).catch(() => {})
          }
        } catch (error) { setPreviewError('本地视频保存失败') }
      }

      const onLoadedMetadata = (event) => {
        const preview = event.currentTarget
        preview.volume = clamp(cfg.playback.volume, 0, 1, 1)
        preview.muted = !!cfg.playback.muted
        preview.playbackRate = clamp(cfg.playback.rate, 0.25, 4, 1)
        if (sameSource(debouncedSource, cfg.appliedSource)) setMediaTime(preview, cfg.playback.currentTime)
        setPreviewReady(true); setPreviewError('')
      }

      const radio = (value, text) => React.createElement('label', {
        style: { display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: 'var(--dsw-alias-label-primary)' },
      }, React.createElement('input', {
        type: 'radio', name: 'moyu-source', checked: draft.type === value,
        onChange: () => controller.setDraftSource({ type: value }),
      }), text)

      const sourceEditor = draft.type === 'url'
        ? React.createElement('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
            React.createElement('input', {
              type: 'text', placeholder: 'https://…（视频直链）', style: styles.input,
              value: draft.url || '', onChange: (event) => controller.setDraftSource({ type: 'url', url: event.target.value }),
            }), applyButton)
        : React.createElement('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
            React.createElement('input', { type: 'file', accept: 'video/*', onChange: onFile, style: { minWidth: 0, flex: 1, fontSize: '13px' } }),
            applyButton,
            draft.localName ? React.createElement('span', { style: styles.hint }, draft.localName) : null)

      const preview = previewSrc ? React.createElement('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } },
        React.createElement('video', {
          ref: previewRef, src: previewSrc, controls: true, playsInline: true, preload: 'metadata',
          onLoadedMetadata,
          onError: () => { setPreviewReady(false); setPreviewError('视频地址无法加载或格式不受支持') },
          style: { width: '100%', maxHeight: '280px', borderRadius: '8px', background: '#000' },
        })) : null

      return React.createElement('div', { style: styles.section },
        React.createElement('div', { style: styles.row },
          React.createElement('div', { style: styles.label }, '视频源'),
          React.createElement('div', { style: { display: 'flex', gap: '12px' } }, radio('url', 'URL 链接'), radio('local', '本地文件')),
          sourceEditor,
          React.createElement('div', { style: styles.hint }, '先在下方预览并调整进度、声音和倍速，再点击播放同步到背景。'),
          preview,
          previewError ? React.createElement('div', { style: styles.error }, previewError) : null,
          controller.message ? React.createElement('div', { style: styles.error }, controller.message) : null),
        React.createElement('div', { style: styles.row },
          React.createElement('div', { style: styles.label }, '快捷键（点击后按下新键）'),
          React.createElement('button', {
            type: 'button',
            style: Object.assign({}, styles.button, controller.captureTarget ? { borderColor: 'var(--dsw-alias-brand-primary)' } : {}),
            onClick: () => { controller.captureTarget = true; controller.notify() },
          }, controller.captureTarget ? '请按键…' : '背景播放/暂停：' + (cfg.playKey.key || cfg.playKey.code)),
          React.createElement('div', { style: styles.hint }, '播放时背景完整显示，整个 UI 同步为 20%；暂停时立即恢复默认界面。')),
        React.createElement('div', { style: styles.row },
          React.createElement('button', { type: 'button', style: styles.button, onClick: () => controller.clear() }, '清除背景')))
    }

    return module.exports
  },
})
