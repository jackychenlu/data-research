import { useEffect, useMemo, useRef, useState } from 'react'
import { wrap, releaseProxy, type Remote } from 'comlink'
import { computeFilterResult } from '../core/filterEngine'
import type { FilterState, MediaItem, RecommenderPrefs } from '../types/media'
import type { FilterWorkerApi, WorkerRecommendation } from '../workers/filterWorker.types'

interface UseFilterWorkerOptions {
  items: MediaItem[]
  filter: FilterState
  recommenderPrefs: RecommenderPrefs
  recommendLimit: number
  refreshNonce: number
  smartTagTerms: string[]
}

interface UseFilterWorkerResult {
  filteredIndexes: number[]
  recommendations: WorkerRecommendation[]
  chipHitCounts: Record<string, number>
  isComputing: boolean
}

export function useFilterWorker({
  items,
  filter,
  recommenderPrefs,
  recommendLimit,
  refreshNonce,
  smartTagTerms,
}: UseFilterWorkerOptions): UseFilterWorkerResult {
  const workerRef = useRef<Worker | null>(null)
  const workerApiRef = useRef<Remote<FilterWorkerApi> | null>(null)
  const requestIdRef = useRef(0)
  const latestHandledRequestRef = useRef(0)
  const [isReady, setIsReady] = useState(false)
  const [isComputing, setIsComputing] = useState(false)
  const [filteredIndexes, setFilteredIndexes] = useState<number[]>([])
  const [recommendations, setRecommendations] = useState<WorkerRecommendation[]>([])
  const [chipHitCounts, setChipHitCounts] = useState<Record<string, number>>({})

  const fallbackResult = useMemo(
    () => computeFilterResult(items, filter, refreshNonce, recommendLimit, recommenderPrefs, smartTagTerms, 0),
    [items, filter, refreshNonce, recommendLimit, recommenderPrefs, smartTagTerms],
  )

  useEffect(() => {
    if (typeof Worker === 'undefined') {
      setIsComputing(false)
      return
    }

    const worker = new Worker(new URL('../workers/filter.worker.ts', import.meta.url), { type: 'module' })
    workerRef.current = worker
    const workerApi = wrap<FilterWorkerApi>(worker)
    workerApiRef.current = workerApi
    
    // Initial setup complete, but not ready until first init(items)
    
    return () => {
      setIsComputing(false)
      setIsReady(false)
      if (workerApiRef.current) {
        ;(workerApiRef.current as unknown as { [releaseProxy]: () => void })[releaseProxy]()
        workerApiRef.current = null
      }
      worker.terminate()
      workerRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!workerApiRef.current) return
    
    let cancelled = false
    ;(async () => {
      try {
        await workerApiRef.current?.init(items)
        if (!cancelled) {
          setIsReady(true)
        }
      } catch {
        if (!cancelled) {
          setIsReady(false)
        }
      }
    })()
    
    return () => {
      cancelled = true
    }
  }, [items])

  useEffect(() => {
    if (typeof Worker === 'undefined') return
    if (!isReady || !workerRef.current || !workerApiRef.current) return

    const nextRequestId = requestIdRef.current + 1
    requestIdRef.current = nextRequestId
    setIsComputing(true)

    let cancelled = false
    ;(async () => {
      try {
        const payload = await workerApiRef.current?.compute({
          requestId: nextRequestId,
          filter,
          refreshNonce,
          recommendLimit,
          recommenderPrefs,
          smartTagTerms,
        })
        if (!payload || cancelled) return
        if (payload.requestId < latestHandledRequestRef.current) {
          return
        }
        latestHandledRequestRef.current = payload.requestId
        setFilteredIndexes(payload.filteredIndexes)
        setRecommendations(payload.recommendations)
        setChipHitCounts(payload.chipHitCounts)
      } finally {
        if (!cancelled) {
          setIsComputing(false)
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [isReady, filter, refreshNonce, recommendLimit, recommenderPrefs, smartTagTerms])

  useEffect(() => {
    if (typeof Worker !== 'undefined') return
    setFilteredIndexes(fallbackResult.filteredIndexes)
    setRecommendations(fallbackResult.recommendations)
    setChipHitCounts(fallbackResult.chipHitCounts)
  }, [fallbackResult.filteredIndexes, fallbackResult.recommendations, fallbackResult.chipHitCounts])

  return {
    filteredIndexes,
    recommendations,
    chipHitCounts,
    isComputing,
  }
}
