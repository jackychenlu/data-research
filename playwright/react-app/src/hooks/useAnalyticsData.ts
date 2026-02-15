import { useEffect, useState } from 'react'
import { wrap } from 'comlink'
import type { AnalyticsResult } from '../core/analyticsEngine'
import { computeAnalytics } from '../core/analyticsEngine'
import type { MediaItem } from '../types/media'

type AnalyticsWorkerApi = {
  analyze: (items: MediaItem[]) => Promise<AnalyticsResult>
}

export function useAnalyticsData(items: MediaItem[]) {
  const [data, setData] = useState<AnalyticsResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let disposed = false

    if (!items.length) {
      setData(null)
      return
    }

    if (typeof Worker === 'undefined') {
      setData(computeAnalytics(items))
      return
    }

    const worker = new Worker(new URL('../workers/analytics.worker.ts', import.meta.url), { type: 'module' })
    const api = wrap<AnalyticsWorkerApi>(worker)

    ;(async () => {
      try {
        setLoading(true)
        setError('')
        const result = await api.analyze(items)
        if (!disposed) {
          setData(result)
        }
      } catch (e) {
        if (!disposed) {
          setError(e instanceof Error ? e.message : String(e))
          setData(computeAnalytics(items))
        }
      } finally {
        if (!disposed) {
          setLoading(false)
        }
      }
    })()

    return () => {
      disposed = true
      worker.terminate()
    }
  }, [items])

  return { data, loading, error }
}
