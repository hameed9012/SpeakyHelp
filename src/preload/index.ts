import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { SnipApi, SpeakyApi } from '../shared/types'

function on<T>(channel: string) {
  return (cb: (payload: T) => void): (() => void) => {
    const listener = (_e: IpcRendererEvent, payload: T): void => cb(payload)
    ipcRenderer.on(channel, listener)
    return () => ipcRenderer.removeListener(channel, listener)
  }
}

const api: SpeakyApi = {
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    set: (patch) => ipcRenderer.invoke('settings:set', patch),
    setApiKey: (key) => ipcRenderer.invoke('settings:setApiKey', key),
    testApiKey: (key) => ipcRenderer.invoke('settings:testApiKey', key),
    listModels: () => ipcRenderer.invoke('settings:listModels'),
    clearApiKey: () => ipcRenderer.invoke('settings:clearApiKey'),
    importResume: () => ipcRenderer.invoke('settings:importResume')
  },
  session: {
    start: (mode, role) => ipcRenderer.invoke('session:start', mode, role),
    stop: () => ipcRenderer.invoke('session:stop'),
    sendAudio: (speaker, pcm, rms) => ipcRenderer.send('session:audio', speaker, pcm, rms),
    answerNow: () => ipcRenderer.invoke('session:answerNow'),
    ask: (text) => ipcRenderer.invoke('session:ask', text),
    setAiHears: (speaker, on) => ipcRenderer.send('session:setAiHears', speaker, on),
    reportError: (m) => ipcRenderer.send('session:reportError', m)
  },
  screen: {
    capture: () => ipcRenderer.invoke('screen:capture'),
    startSnip: () => ipcRenderer.invoke('screen:startSnip'),
    analyzeSnip: (q) => ipcRenderer.invoke('screen:analyzeSnip', q),
    discardSnip: () => ipcRenderer.invoke('screen:discardSnip')
  },
  history: {
    list: (q) => ipcRenderer.invoke('history:list', q),
    get: (id) => ipcRenderer.invoke('history:get', id),
    remove: (id) => ipcRenderer.invoke('history:remove', id),
    exportAs: (id, f) => ipcRenderer.invoke('history:export', id, f),
    summarize: (id) => ipcRenderer.invoke('history:summarize', id)
  },
  practice: {
    nextQuestion: () => ipcRenderer.invoke('practice:next'),
    feedback: (a) => ipcRenderer.invoke('practice:feedback', a)
  },
  win: {
    toggleCollapse: () => ipcRenderer.invoke('win:toggleCollapse'),
    toggleLarge: () => ipcRenderer.invoke('win:toggleLarge'),
    setOpacity: (v) => ipcRenderer.send('win:setOpacity', v),
    setClickThrough: (on) => ipcRenderer.send('win:setClickThrough', on),
    ignoreMouse: (ignore) => ipcRenderer.send('win:ignoreMouse', ignore),
    resizeTo: (w, h) => ipcRenderer.send('win:resizeTo', w, h),
    getSize: () => ipcRenderer.invoke('win:getSize'),
    setLayout: (l) => ipcRenderer.send('win:layout', l),
    fitHeight: (h) => ipcRenderer.send('win:fitHeight', h),
    close: () => ipcRenderer.send('win:close'),
    openDevTools: () => ipcRenderer.send('win:devtools')
  },
  on: {
    transcript: on('ev:transcript'),
    answer: on('ev:answer'),
    stream: on('ev:stream'),
    status: on('ev:status'),
    error: on('ev:error'),
    collapsed: on('ev:collapsed'),
    large: on('ev:large'),
    snipReady: on('ev:snipReady'),
    focusTab: on('ev:focusTab'),
    requestStart: on('ev:requestStart')
  }
}

const snip: SnipApi = {
  info: async () => {
    const q = new URLSearchParams(location.search)
    return { displayId: Number(q.get('displayId')), scaleFactor: Number(q.get('scale') || 1) }
  },
  done: (rect) => ipcRenderer.send('snip:done', rect),
  cancel: () => ipcRenderer.send('snip:cancel')
}

contextBridge.exposeInMainWorld('speaky', api)
contextBridge.exposeInMainWorld('snip', snip)
