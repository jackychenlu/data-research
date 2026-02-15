import {
  matchHasVideo,
  matchSite,
  matchSmartTag,
  recommendationScore,
} from '../lib/media'
import type { FilterState, MediaItem, RecommenderPrefs } from '../types/media'
import type { WorkerRecommendation, WorkerResult } from '../workers/filterWorker.types'

function rotateArray<T>(input: T[], offset: number): T[] {
  if (!input.length) return input
  const normalized = ((offset % input.length) + input.length) % input.length
  if (!normalized) return input
  return input.slice(normalized).concat(input.slice(0, normalized))
}

export function computeFilterResult(
  items: MediaItem[],
  filter: FilterState,
  refreshNonce: number,
  recommendLimit: number,
  recommenderPrefs: RecommenderPrefs,
  smartTagTerms: string[],
  requestId: number,
): WorkerResult {
  const q = filter.query.trim().toLowerCase()

  const filteredIndexes: number[] = []
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index]
    if (!matchSite(item, filter.siteType)) continue
    if (!matchHasVideo(item, filter.hasVideo)) continue
    if (!matchSmartTag(item, filter.activeSmartTag)) continue
    if (q && !(item._searchText || '').includes(q)) continue
    filteredIndexes.push(index)
  }

  const normalizedFilteredIndexes = refreshNonce > 0
    ? rotateArray(filteredIndexes, refreshNonce)
    : filteredIndexes

  const chipHitCounts: Record<string, number> = {}
  for (const term of smartTagTerms) {
    chipHitCounts[term] = 0
  }
  for (const index of normalizedFilteredIndexes) {
    const terms = items[index]?._smartTerms || []
    for (const term of terms) {
      chipHitCounts[term] = (chipHitCounts[term] || 0) + 1
    }
  }

  const recommendationPool: WorkerRecommendation[] = []
  for (const index of normalizedFilteredIndexes) {
    const item = items[index]
    recommendationPool.push({
      index,
      score: recommendationScore(item, q, filter.activeSmartTag, recommenderPrefs),
    })
  }

  recommendationPool.sort((a, b) => b.score - a.score)
  const upperBound = Math.max(recommendLimit, recommendLimit * 4)
  const recommendations = recommendationPool.slice(0, upperBound).slice(0, recommendLimit)

  return {
    requestId,
    filteredIndexes: normalizedFilteredIndexes,
    recommendations,
    chipHitCounts,
  }
}
