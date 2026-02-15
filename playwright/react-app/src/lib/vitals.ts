import { onCLS, onINP, onLCP, onTTFB, type Metric } from 'web-vitals'

const FRAME_BUDGET_MS = 16

function warnMetric(metric: Metric) {
  if (metric.value > FRAME_BUDGET_MS) {
    console.warn(`[web-vitals] ${metric.name} exceeds ${FRAME_BUDGET_MS}ms`, metric)
  }
}

export function setupVitalsMonitoring() {
  onCLS(warnMetric)
  onINP(warnMetric)
  onLCP(warnMetric)
  onTTFB(warnMetric)

  if ('PerformanceObserver' in window) {
    const observer = new PerformanceObserver((entryList) => {
      for (const entry of entryList.getEntries()) {
        if (entry.duration > FRAME_BUDGET_MS) {
          console.warn('[render] long task >16ms', {
            name: entry.name,
            duration: Number(entry.duration.toFixed(2)),
          })
        }
      }
    })

    try {
      observer.observe({ type: 'longtask', buffered: true })
    } catch {
      return
    }
  }
}
