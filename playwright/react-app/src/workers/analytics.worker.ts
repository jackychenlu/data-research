import { expose } from 'comlink'
import { computeAnalytics } from '../core/analyticsEngine'
import type { MediaItem } from '../types/media'

const api = {
  analyze(items: MediaItem[]) {
    return computeAnalytics(items)
  },
}

expose(api)

export {}
