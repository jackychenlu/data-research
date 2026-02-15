import {
  CJK_STOP_TERMS,
  IMAGE_HOST_HINTS,
  LATIN_STOP_TERMS,
  RECOMMENDER_CONFIG,
  SOCIAL_HOST_HINTS,
} from './constants'
import type { ChunkManifest, MediaItem, RecommenderPrefs, SiteType, VideoEmbedPlan } from '../types/media'

const DIRECT_VIDEO_EXT_RE = /\.(mp4|webm|mov|m3u8)(\?|#|$)/i
const NON_EMBED_HOST_HINTS = ['go.bluetrafficstream.com', 'rapidgator.net', 'pbs.twimg.com']

export function shuffleArray<T>(input: T[]): T[] {
  const arr = input.slice()
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

export function safeHost(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase()
  } catch {
    return ''
  }
}

function firstPathToken(pathname: string) {
  return pathname.split('/').filter(Boolean)[0] || ''
}

function getYouTubeId(url: URL): string | null {
  const host = (url.hostname || '').toLowerCase()
  if (host === 'youtu.be') {
    const token = firstPathToken(url.pathname)
    return token || null
  }
  if (host.includes('youtube.com')) {
    const watchId = url.searchParams.get('v')
    if (watchId) return watchId
    const parts = url.pathname.split('/').filter(Boolean)
    if (parts[0] === 'shorts' && parts[1]) return parts[1]
    if (parts[0] === 'embed' && parts[1]) return parts[1]
  }
  return null
}

function toExternalPlan(sourceUrl: string, host: string, reason: string, label?: string): VideoEmbedPlan {
  return {
    sourceUrl,
    host,
    mode: 'external',
    reason,
    label,
  }
}

function resolveVideoEmbedPlanInternal(url: string, depth = 0): VideoEmbedPlan {
  const sourceUrl = String(url || '').trim()
  if (!sourceUrl) {
    return toExternalPlan('', '', '空連結')
  }

  const host = safeHost(sourceUrl)
  if (!host) {
    return toExternalPlan(sourceUrl, host, '無法解析網址')
  }

  if (NON_EMBED_HOST_HINTS.some((hint) => host.includes(hint))) {
    return toExternalPlan(sourceUrl, host, '來源站限制嵌入，建議外開')
  }

  if (DIRECT_VIDEO_EXT_RE.test(sourceUrl)) {
    return {
      sourceUrl,
      host,
      mode: 'video',
      embedUrl: sourceUrl,
      label: '直接影片',
    }
  }

  try {
    const parsed = new URL(sourceUrl)
    const pathname = parsed.pathname || ''
    const lowerPath = pathname.toLowerCase()

    if (host.includes('tt1069.com') && lowerPath.includes('/videoplayer.php') && depth < 2) {
      const inner = parsed.searchParams.get('src')
      if (inner) return resolveVideoEmbedPlanInternal(inner, depth + 1)
    }

    if (host.includes('xvideos.com')) {
      if (lowerPath.includes('/embedframe/')) {
        return {
          sourceUrl,
          host,
          mode: 'iframe',
          embedUrl: sourceUrl,
          label: 'XVideos 嵌入',
        }
      }
      const idMatch = lowerPath.match(/\/video(\d+)/)
      if (idMatch?.[1]) {
        return {
          sourceUrl,
          host,
          mode: 'iframe',
          embedUrl: `https://www.xvideos.com/embedframe/${idMatch[1]}`,
          label: 'XVideos 轉嵌入',
        }
      }
      return toExternalPlan(sourceUrl, host, 'XVideos 非標準頁面，建議外開')
    }

    if (host.includes('pornhub.com')) {
      const viewKey = parsed.searchParams.get('viewkey')
      if (viewKey) {
        return {
          sourceUrl,
          host,
          mode: 'iframe',
          embedUrl: `https://www.pornhub.com/embed/${viewKey}`,
          label: 'Pornhub 轉嵌入',
        }
      }
      return toExternalPlan(sourceUrl, host, 'Pornhub 缺少 viewkey，建議外開')
    }

    if (host.includes('playvids.com')) {
      if (lowerPath.includes('/embed/')) {
        return {
          sourceUrl,
          host,
          mode: 'iframe',
          embedUrl: sourceUrl,
          label: 'PlayVids 嵌入',
        }
      }
      const token = firstPathToken(pathname)
      const parts = pathname.split('/').filter(Boolean)
      if (token === 'v' && parts[1]) {
        return {
          sourceUrl,
          host,
          mode: 'iframe',
          embedUrl: `https://www.playvids.com/embed/${parts[1]}`,
          label: 'PlayVids 轉嵌入',
        }
      }
    }

    if (host.includes('vimeo.com')) {
      if (host.includes('player.vimeo.com') && lowerPath.includes('/video/')) {
        return {
          sourceUrl,
          host,
          mode: 'iframe',
          embedUrl: sourceUrl,
          label: 'Vimeo 嵌入',
        }
      }
      const id = firstPathToken(pathname)
      if (/^\d+$/.test(id)) {
        return {
          sourceUrl,
          host,
          mode: 'iframe',
          embedUrl: `https://player.vimeo.com/video/${id}`,
          label: 'Vimeo 轉嵌入',
        }
      }
    }

    if (host === 'youtu.be' || host.includes('youtube.com')) {
      const ytId = getYouTubeId(parsed)
      if (ytId) {
        return {
          sourceUrl,
          host,
          mode: 'iframe',
          embedUrl: `https://www.youtube.com/embed/${ytId}`,
          label: 'YouTube 轉嵌入',
        }
      }
      return toExternalPlan(sourceUrl, host, 'YouTube 非單影片頁面，建議外開')
    }

    if (lowerPath.includes('/embed/')) {
      return {
        sourceUrl,
        host,
        mode: 'iframe',
        embedUrl: sourceUrl,
        label: '通用嵌入',
      }
    }

    return toExternalPlan(sourceUrl, host, '未知頁面型影片，建議外開')
  } catch {
    return toExternalPlan(sourceUrl, host, '網址格式異常')
  }
}

export function resolveVideoEmbedPlan(url: string): VideoEmbedPlan {
  return resolveVideoEmbedPlanInternal(url, 0)
}

export function resolveVideoEmbedPlans(urls: string[]): VideoEmbedPlan[] {
  const list = Array.isArray(urls) ? urls : []
  const seen = new Set<string>()
  const plans: VideoEmbedPlan[] = []

  for (const url of list) {
    const key = String(url || '').trim()
    if (!key || seen.has(key)) continue
    seen.add(key)
    plans.push(resolveVideoEmbedPlan(key))
  }

  return plans
}

function classifySource(item: MediaItem) {
  const links = [...(item.image_links || []), ...(item.video_links || [])]
  if (!links.length) return 'external' as const

  const hosts = links.map((url) => safeHost(url)).filter(Boolean)
  const hasForum = hosts.some((host) => host.includes('tt1069.com'))
  const hasExternal = hosts.some((host) => !host.includes('tt1069.com'))
  const hasSocial = hosts.some((host) => SOCIAL_HOST_HINTS.some((hint) => host.includes(hint)))
  const hasImageHost = hosts.some((host) => IMAGE_HOST_HINTS.some((hint) => host.includes(hint)))

  if (hasSocial) return 'social' as const
  if (hasImageHost) return 'imagehost' as const
  if (hasForum && hasExternal) return 'mixed' as const
  if (hasForum) return 'forum' as const
  return 'external' as const
}

function classifySite(item: MediaItem) {
  const host = safeHost(item.thread_url || '')
  if (!host) return 'other' as const
  if (host.includes('tt1069.com')) return 'tt1069' as const
  if (host.includes('1069x.ru')) return '1069x' as const
  return 'other' as const
}

function classifyContentMode(item: MediaItem) {
  const imageCount = (item.image_links || []).length
  const videoCount = (item.video_links || []).length
  if (videoCount > 0) return 'with-video' as const
  if (imageCount > 1) return 'multi-image' as const
  if (imageCount === 1) return 'single-image' as const
  return 'other' as const
}

function extractSmartTerms(title: string) {
  const src = String(title || '').toLowerCase()
  if (!src) return [] as string[]

  const terms = new Set<string>()
  const latin = src.match(/[a-z0-9]{2,24}/g) || []
  for (const token of latin) {
    if (!LATIN_STOP_TERMS.has(token)) terms.add(token)
  }

  const cjkBlocks = src.match(/[\u4e00-\u9fff]{2,20}/g) || []
  for (const block of cjkBlocks) {
    if (block.length <= 4 && !CJK_STOP_TERMS.has(block)) {
      terms.add(block)
    }
    for (let i = 0; i < block.length - 1; i++) {
      const bi = block.slice(i, i + 2)
      if (!CJK_STOP_TERMS.has(bi)) terms.add(bi)
    }
    for (let i = 0; i < block.length - 2; i++) {
      const tri = block.slice(i, i + 3)
      if (!CJK_STOP_TERMS.has(tri)) terms.add(tri)
    }
  }

  return Array.from(terms)
    .filter((term) => term.length >= 2 && term.length <= 24)
    .slice(0, 24)
}

export function enrichItems(items: MediaItem[]): MediaItem[] {
  return items.map((item) => {
    const imageCount = (item.image_links || []).length
    const videoCount = (item.video_links || []).length
    return {
      ...item,
      _sourceType: classifySource(item),
      _siteType: classifySite(item),
      _contentMode: classifyContentMode(item),
      _smartTerms: extractSmartTerms(item.title || ''),
      _imageCount: imageCount,
      _videoCount: videoCount,
      _smartRankWeight: 0,
      _searchText: [item.title || '', item.thread_url || '', ...(item.image_links || []), ...(item.video_links || [])]
        .join(' ')
        .toLowerCase(),
    }
  })
}

export function buildSmartTags(items: MediaItem[], limit = 16) {
  const freq = new Map<string, number>()
  for (const item of items) {
    const unique = new Set(item._smartTerms || [])
    for (const term of unique) {
      freq.set(term, (freq.get(term) || 0) + 1)
    }
  }

  const ranked = Array.from(freq.entries())
    .filter(([, count]) => count >= 3)
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, limit)
    .map(([term, count]) => ({ term, count }))

  const smartTagWeight = Object.fromEntries(ranked.map((item, idx) => [item.term, Math.max(1, ranked.length - idx)]))

  const weightedItems = items.map((item) => {
    const terms = item._smartTerms || []
    let weight = 0
    for (const term of terms) {
      weight += smartTagWeight[term] || 0
    }
    return {
      ...item,
      _smartRankWeight: weight,
    }
  })

  return {
    tags: ranked,
    items: weightedItems,
  }
}

export function scoreRelevance(item: MediaItem, query: string, activeSmartTag: string) {
  let score = 0
  const q = query.toLowerCase().trim()
  const title = (item.title || '').toLowerCase()
  const thread = (item.thread_url || '').toLowerCase()

  if (q) {
    if (title.includes(q)) score += 8
    if (thread.includes(q)) score += 3
    if ((item._searchText || '').includes(q)) score += 2
  }

  if (activeSmartTag && (item._smartTerms || []).includes(activeSmartTag)) {
    score += 10
  }

  score += Math.min(item._smartRankWeight || 0, 50) * 0.2
  score += Math.min(item._imageCount || 0, 10) * 0.05
  score += Math.min(item._videoCount || 0, 10) * 0.08

  return score
}

export function matchSite(item: MediaItem, siteType: SiteType) {
  if (siteType === 'all') return true
  return item._siteType === siteType
}

export function matchHasVideo(item: MediaItem, hasVideo: boolean) {
  if (!hasVideo) return true
  return (item._videoCount || 0) > 0
}

export function matchSmartTag(item: MediaItem, tag: string) {
  if (!tag) return true
  return (item._smartTerms || []).includes(tag)
}

export function getItemKey(item: MediaItem) {
  return item.thread_url || item.title || ''
}

function addPreferenceScore(map: Record<string, number>, key: string | undefined, weight: number) {
  if (!key) return
  map[key] = (map[key] || 0) + weight
}

export function recordPreference(prefs: RecommenderPrefs, item: MediaItem, action: keyof typeof RECOMMENDER_CONFIG.actionWeights): RecommenderPrefs {
  const next: RecommenderPrefs = {
    itemScores: { ...prefs.itemScores },
    siteScores: { ...prefs.siteScores },
    termScores: { ...prefs.termScores },
  }

  const key = getItemKey(item)
  if (!key) return next

  const weight = RECOMMENDER_CONFIG.actionWeights[action] || 1
  addPreferenceScore(next.itemScores, key, weight)
  addPreferenceScore(next.siteScores, item._siteType, weight * RECOMMENDER_CONFIG.siteWeightFactor)

  const terms = (item._smartTerms || []).slice(0, RECOMMENDER_CONFIG.maxTermsPerAction)
  for (const term of terms) {
    addPreferenceScore(next.termScores, term, weight * RECOMMENDER_CONFIG.termWeightFactor)
  }

  return next
}

function getPreferenceScore(item: MediaItem, prefs: RecommenderPrefs) {
  const key = getItemKey(item)
  let score = 0
  score += prefs.itemScores[key] || 0
  score += prefs.siteScores[item._siteType || ''] || 0

  for (const term of item._smartTerms || []) {
    score += (prefs.termScores[term] || 0) * RECOMMENDER_CONFIG.termPreferenceScoreFactor
  }

  return score
}

export function recommendationScore(item: MediaItem, query: string, activeSmartTag: string, prefs: RecommenderPrefs) {
  return scoreRelevance(item, query, activeSmartTag) + getPreferenceScore(item, prefs)
}

export function recommendationReason(item: MediaItem, query: string, prefs: RecommenderPrefs): string {
  const reasons: string[] = []
  const q = query.trim().toLowerCase()

  if (q && (item.title || '').toLowerCase().includes(q)) {
    reasons.push('標題命中關鍵字')
  }

  const siteBias = prefs.siteScores[item._siteType || ''] || 0
  if (siteBias > RECOMMENDER_CONFIG.siteReasonThreshold) {
    reasons.push(`命中網站偏好(${item._siteType || 'other'})`)
  }

  const hitTerms = (item._smartTerms || []).filter(
    (term) => (prefs.termScores[term] || 0) > RECOMMENDER_CONFIG.termReasonThreshold,
  )
  if (hitTerms.length > 0) {
    reasons.push(`命中偏好詞:${hitTerms.slice(0, 2).join('/')}`)
  }

  if (!reasons.length) {
    reasons.push('相關度排序前段')
  }

  return reasons.join(' · ')
}

export function buildOverview(items: MediaItem[]) {
  let totalImages = 0
  let totalVideos = 0
  let threadsWithVideo = 0
  let threadsImageOnly = 0
  let threadsNoMedia = 0
  const siteCounter = new Map<string, number>()
  const videoHostCounter = new Map<string, number>()

  for (const item of items) {
    const site = safeHost(item.thread_url || '') || '(未知)'
    siteCounter.set(site, (siteCounter.get(site) || 0) + 1)

    const images = (item.image_links || []).length
    const videos = (item.video_links || []).length
    totalImages += images
    totalVideos += videos

    if (videos > 0) threadsWithVideo += 1
    else if (images > 0) threadsImageOnly += 1
    else threadsNoMedia += 1

    for (const url of item.video_links || []) {
      const host = safeHost(url) || '(未知)'
      videoHostCounter.set(host, (videoHostCounter.get(host) || 0) + 1)
    }
  }

  const toRows = (map: Map<string, number>, limit?: number) => {
    const rows = Array.from(map.entries()).sort((a, b) => b[1] - a[1])
    return typeof limit === 'number' ? rows.slice(0, limit) : rows
  }

  return {
    totalThreads: items.length,
    totalImages,
    totalVideos,
    threadsWithVideo,
    threadsImageOnly,
    threadsNoMedia,
    siteRows: toRows(siteCounter),
    videoHostRows: toRows(videoHostCounter, 30),
  }
}

export async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`載入失敗: ${url}`)
  }
  return response.json() as Promise<T>
}

async function parseJsonResponse<T>(response: Response, url: string): Promise<T> {
  const contentType = (response.headers.get('content-type') || '').toLowerCase()
  const raw = await response.text()
  const trimmed = raw.trimStart()

  if (
    contentType.includes('text/html')
    || trimmed.startsWith('<!doctype html')
    || trimmed.startsWith('<html')
  ) {
    throw new Error(`${url} 回傳 HTML（可能命中前端 fallback）`)
  }

  try {
    return JSON.parse(raw) as T
  } catch {
    throw new Error(`${url} 回傳非 JSON 內容`)
  }
}

async function fetchJsonWithFallback<T>(urls: string[]): Promise<{ data: T; resolvedUrl: string }> {
  const uniqueUrls = Array.from(new Set(urls.filter(Boolean)))
  const errors: string[] = []
  for (const url of uniqueUrls) {
    try {
      const response = await fetch(url)
      if (!response.ok) {
        errors.push(`${url} => ${response.status}`)
        continue
      }
      const data = await parseJsonResponse<T>(response, url)
      return { data, resolvedUrl: response.url || url }
    } catch (e) {
      errors.push(`${url} => ${(e as Error).message}`)
    }
  }
  throw new Error(`載入失敗（已嘗試 ${uniqueUrls.length} 種路徑）: ${errors.join(' | ')}`)
}

export async function loadMergedData(concurrency = 6): Promise<{ manifest: ChunkManifest; items: MediaItem[] }> {
  const baseUrl = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '')
  const manifestCandidates = [
    '/index_data/chunks/merged/manifest.json',
    baseUrl && baseUrl !== '/' ? `${baseUrl}/index_data/chunks/merged/manifest.json` : '',
  ]

  const { data: manifest, resolvedUrl: manifestUrl } = await fetchJsonWithFallback<ChunkManifest>(manifestCandidates)
  const chunkFiles = manifest.chunk_files || []

  const results: MediaItem[][] = new Array(chunkFiles.length)
  let cursor = 0
  const chunkBase = manifestUrl.replace(/manifest\.json(?:\?.*)?$/, '')

  async function worker() {
    while (cursor < chunkFiles.length) {
      const current = cursor
      cursor += 1
      const filename = chunkFiles[current]
      const chunkCandidates = [
        `${chunkBase}${filename}`,
        `/index_data/chunks/merged/${filename}`,
        baseUrl && baseUrl !== '/' ? `${baseUrl}/index_data/chunks/merged/${filename}` : '',
      ]
      const { data } = await fetchJsonWithFallback<MediaItem[]>(chunkCandidates)
      results[current] = data
    }
  }

  const workerCount = Math.min(concurrency, chunkFiles.length || 1)
  await Promise.all(Array.from({ length: workerCount }, () => worker()))

  return {
    manifest,
    items: results.flat(),
  }
}
