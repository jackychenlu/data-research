import type { MediaItem } from '../types/media'
import { resolveVideoEmbedPlans, safeHost } from '../lib/media'

const IMAGE_EXT_RE = /\.(jpg|jpeg|png|webp|gif|avif|bmp|svg)(\?|#|$)/i

export interface SiteTrendPoint {
  site: string
  threads: number
  videos: number
}

export interface AnalyticsSummary {
  totalThreads: number
  totalImages: number
  totalVideos: number
  threadsWithVideo: number
  threadsImageOnly: number
  threadsNoMedia: number
  embeddableImages: number
  embeddableVideos: number
  imageEmbedSuccessRate: number
  videoEmbedSuccessRate: number
}

export interface AnalyticsResult {
  summary: AnalyticsSummary
  siteTrend: SiteTrendPoint[]
}

function isLikelyEmbeddableImage(url: string) {
  const src = String(url || '').trim()
  if (!src) return false
  if (IMAGE_EXT_RE.test(src)) return true

  const host = safeHost(src)
  if (!host) return false

  if (host.includes('twitter.com') || host.includes('x.com')) return false
  if (src.toLowerCase().includes('/video/')) return false
  return false
}

export function computeAnalytics(items: MediaItem[]): AnalyticsResult {
  let totalImages = 0
  let totalVideos = 0
  let threadsWithVideo = 0
  let threadsImageOnly = 0
  let threadsNoMedia = 0
  let embeddableImages = 0
  let embeddableVideos = 0

  const siteMap = new Map<string, { threads: number; videos: number }>()

  for (const item of items) {
    const imageCount = item.image_links.length
    const videoCount = item.video_links.length

    totalImages += imageCount
    totalVideos += videoCount

    embeddableImages += item.image_links.filter((url) => isLikelyEmbeddableImage(url)).length
    embeddableVideos += resolveVideoEmbedPlans(item.video_links).filter((plan) => plan.mode !== 'external').length

    if (videoCount > 0) threadsWithVideo += 1
    else if (imageCount > 0) threadsImageOnly += 1
    else threadsNoMedia += 1

    const site = item._siteType || 'other'
    const current = siteMap.get(site) || { threads: 0, videos: 0 }
    current.threads += 1
    current.videos += videoCount
    siteMap.set(site, current)
  }

  const siteTrend = Array.from(siteMap.entries())
    .map(([site, value]) => ({ site, threads: value.threads, videos: value.videos }))
    .sort((a, b) => b.threads - a.threads)
    .slice(0, 12)

  return {
    summary: {
      totalThreads: items.length,
      totalImages,
      totalVideos,
      threadsWithVideo,
      threadsImageOnly,
      threadsNoMedia,
      embeddableImages,
      embeddableVideos,
      imageEmbedSuccessRate: totalImages > 0 ? Math.round((embeddableImages / totalImages) * 100) : 0,
      videoEmbedSuccessRate: totalVideos > 0 ? Math.round((embeddableVideos / totalVideos) * 100) : 0,
    },
    siteTrend,
  }
}
