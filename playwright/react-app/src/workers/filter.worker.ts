import { expose } from 'comlink'
import { computeFilterResult } from '../core/filterEngine'
import type { MediaItem } from '../types/media'
import type { FilterWorkerApi } from './filterWorker.types'

let items: MediaItem[] = []

const api: FilterWorkerApi = {
  init(nextItems) {
    items = nextItems || []
  },
  compute(input) {
    return computeFilterResult(
      items,
      input.filter,
      input.refreshNonce,
      input.recommendLimit,
      input.recommenderPrefs,
      input.smartTagTerms,
      input.requestId,
    )
  },
}

expose(api)

export {}
