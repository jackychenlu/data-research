import type { FilterState, MediaItem, RecommenderPrefs } from '../types/media'

export interface WorkerRecommendation {
  index: number
  score: number
}

export interface WorkerResult {
  requestId: number
  filteredIndexes: number[]
  recommendations: WorkerRecommendation[]
  chipHitCounts: Record<string, number>
}

export interface FilterComputeInput {
  requestId: number
  filter: FilterState
  refreshNonce: number
  recommendLimit: number
  recommenderPrefs: RecommenderPrefs
  smartTagTerms: string[]
}

export interface FilterWorkerApi {
  init(items: MediaItem[]): void
  compute(input: FilterComputeInput): WorkerResult
}
