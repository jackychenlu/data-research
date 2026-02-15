import {
  ADMIN_CONFIG_KEY,
  DEFAULT_ADMIN_CONFIG,
  DEFAULT_FILTER_STATE,
  DEFAULT_RECOMMENDER_PREFS,
  PREFS_KEY,
  RECOMMENDER_PREFS_KEY,
} from './constants'
import type { AdminConfig, FilterState, RecommenderPrefs } from '../types/media'

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.min(max, Math.max(min, Math.round(num)))
}

export function loadFilterPrefs(): FilterState {
  const data = safeParse<Partial<FilterState>>(localStorage.getItem(PREFS_KEY), DEFAULT_FILTER_STATE)
  return {
    query: data.query ?? DEFAULT_FILTER_STATE.query,
    siteType: data.siteType ?? DEFAULT_FILTER_STATE.siteType,
    hasVideo: !!data.hasVideo,
    autoLoad: data.autoLoad !== false,
    activeSmartTag: data.activeSmartTag ?? DEFAULT_FILTER_STATE.activeSmartTag,
  }
}

export function saveFilterPrefs(input: FilterState) {
  localStorage.setItem(PREFS_KEY, JSON.stringify(input))
}

export function loadAdminConfig(): AdminConfig {
  const data = safeParse<Partial<AdminConfig>>(localStorage.getItem(ADMIN_CONFIG_KEY), DEFAULT_ADMIN_CONFIG)
  return {
    renderBatch: clampInt(data.renderBatch, 4, 200, DEFAULT_ADMIN_CONFIG.renderBatch),
    recommendLimit: clampInt(data.recommendLimit, 1, 30, DEFAULT_ADMIN_CONFIG.recommendLimit),
    maxConcurrentLoads: clampInt(data.maxConcurrentLoads, 1, 24, DEFAULT_ADMIN_CONFIG.maxConcurrentLoads),
    preloadVisibleCount: clampInt(data.preloadVisibleCount, 1, 120, DEFAULT_ADMIN_CONFIG.preloadVisibleCount),
  }
}

export function saveAdminConfig(config: AdminConfig) {
  localStorage.setItem(ADMIN_CONFIG_KEY, JSON.stringify(config))
}

export function resetAdminConfig() {
  localStorage.removeItem(ADMIN_CONFIG_KEY)
}

export function loadRecommenderPrefs(): RecommenderPrefs {
  const data = safeParse<Partial<RecommenderPrefs>>(localStorage.getItem(RECOMMENDER_PREFS_KEY), DEFAULT_RECOMMENDER_PREFS)
  return {
    itemScores: data.itemScores ?? {},
    siteScores: data.siteScores ?? {},
    termScores: data.termScores ?? {},
  }
}

export function saveRecommenderPrefs(prefs: RecommenderPrefs) {
  localStorage.setItem(RECOMMENDER_PREFS_KEY, JSON.stringify(prefs))
}

export function clearAllPrefs() {
  localStorage.removeItem(PREFS_KEY)
  localStorage.removeItem(RECOMMENDER_PREFS_KEY)
  localStorage.removeItem(ADMIN_CONFIG_KEY)
}
