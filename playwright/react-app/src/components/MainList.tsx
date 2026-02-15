import { useWindowVirtualizer } from '@tanstack/react-virtual'
import { ExternalLink, Film, Image as ImageIcon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { MediaItem, VideoEmbedPlan } from '../types/media'
import { resolveVideoEmbedPlans } from '../lib/media'
import { Button } from './ui/button'
import { Card, CardContent, CardHeader, CardTitle } from './ui/card'
import { Skeleton } from './ui/skeleton'

interface MainListProps {
  items: MediaItem[]
  onOpenDetail: (item: MediaItem) => void
  onOpenImageViewer: (item: MediaItem, imageIndex: number) => void
  onMarkPreference: (item: MediaItem, action: 'click' | 'expand' | 'recommend') => void
  query: string
  activeSmartTag: string
  estimateSize?: number
}

function MediaThumb({ src, alt }: { src: string; alt: string }) {
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    return () => {
      if (src.startsWith('blob:')) {
        URL.revokeObjectURL(src)
      }
    }
  }, [src])

  return (
    <div className="relative overflow-hidden rounded-md border border-border bg-muted w-full h-28">
      {!loaded && !failed && (
        <div className="absolute left-0 top-0 w-full h-full">
          <Skeleton className="w-full h-full" />
        </div>
      )}
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        className={[
          'absolute left-0 top-0 w-full h-full object-cover transition-opacity',
          loaded ? 'opacity-100' : 'opacity-0',
          failed ? 'hidden' : '',
        ].join(' ')}
        onLoad={() => setLoaded(true)}
        onError={() => {
          setFailed(true)
          setLoaded(false)
        }}
      />
      {failed && (
        <div className="flex absolute left-0 top-0 w-full h-full items-center justify-center text-xs text-mutedForeground bg-muted">
          圖片載入失敗
        </div>
      )}
    </div>
  )
}

export function MainList({
  items,
  onOpenDetail,
  onOpenImageViewer,
  onMarkPreference,
  query,
  activeSmartTag,
  estimateSize = 360,
}: MainListProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [scrollMargin, setScrollMargin] = useState(0)

  useEffect(() => {
    const updateScrollMargin = () => {
      setScrollMargin(containerRef.current?.offsetTop ?? 0)
    }

    updateScrollMargin()
    window.addEventListener('resize', updateScrollMargin)
    return () => {
      window.removeEventListener('resize', updateScrollMargin)
    }
  }, [])

  const rowVirtualizer = useWindowVirtualizer({
    count: items.length,
    estimateSize: () => estimateSize,
    getItemKey: (index) => items[index]?.thread_url || items[index]?.title || index,
    measureElement: (element) => element.getBoundingClientRect().height,
    scrollMargin,
    overscan: 5,
  })

  const virtualItems = rowVirtualizer.getVirtualItems()

  const relevanceHint = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (item: MediaItem) => {
      let score = 0
      if (q && (item.title || '').toLowerCase().includes(q)) score += 8
      if (activeSmartTag && (item._smartTerms || []).includes(activeSmartTag)) score += 10
      score += Math.min(item._smartRankWeight || 0, 50) * 0.2
      return score.toFixed(2)
    }
  }, [query, activeSmartTag])

  return (
    <div ref={containerRef} className="rounded-lg border border-border bg-card/60 p-3">
      <div
        style={{
          height: `${rowVirtualizer.getTotalSize()}px`,
          width: '100%',
          position: 'relative',
        }}
      >
        {virtualItems.map((virtualRow) => {
            const item = items[virtualRow.index]
            if (!item) return null

            const previewImages = (item.image_links || []).slice(0, 6)
            const previewVideos = (item.video_links || []).slice(0, 3)

            return (
              <div
                key={virtualRow.key}
                data-index={virtualRow.index}
                className="absolute left-0 top-0 w-full px-1 py-1"
                ref={rowVirtualizer.measureElement}
                style={{ transform: `translateY(${virtualRow.start - scrollMargin}px)` }}
              >
                <Card>
                  <CardHeader>
                    <div className="flex items-start justify-between gap-3">
                      <CardTitle className="line-clamp-2">{item.title || '(未命名)'}</CardTitle>
                      <div className="flex flex-wrap gap-1 text-xs text-mutedForeground">
                        <span className="rounded-md border border-border px-2 py-0.5">{item._siteType || 'other'}</span>
                        <span className="rounded-md border border-border px-2 py-0.5">圖 {item._imageCount || 0}</span>
                        <span className="rounded-md border border-border px-2 py-0.5">影 {item._videoCount || 0}</span>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <a
                      href={item.thread_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-sm text-blue-300 hover:text-blue-200"
                    >
                      <ExternalLink className="h-4 w-4" />
                      開啟主題
                    </a>

                    {previewImages.length > 0 && (
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                        {previewImages.map((url, imageIndex) => (
                          <button
                            key={url}
                            type="button"
                            onClick={() => onOpenImageViewer(item, imageIndex)}
                            className="text-left"
                            aria-label="open image"
                          >
                            <MediaThumb src={url} alt="preview" />
                          </button>
                        ))}
                      </div>
                    )}

                    {previewVideos.length > 0 && (() => {
                      const embedPlans = resolveVideoEmbedPlans(previewVideos)
                      return (
                        <div className="space-y-1">
                          {embedPlans.map((plan: VideoEmbedPlan, idx: number) => {
                            if (plan.mode === 'video' && plan.embedUrl) {
                              return (
                                <div
                                  key={plan.sourceUrl + idx}
                                  className="relative w-full pt-[56.25%] rounded-md border border-border bg-black overflow-hidden"
                                >
                                  <video
                                    controls
                                    preload="metadata"
                                    src={plan.embedUrl}
                                    className="absolute left-0 top-0 h-full w-full object-contain rounded-md"
                                  />
                                </div>
                              )
                            }
                            if (plan.mode === 'iframe' && plan.embedUrl) {
                              return (
                                <div
                                  key={plan.sourceUrl + idx}
                                  className="relative w-full pt-[56.25%] rounded-md border border-border bg-black overflow-hidden"
                                >
                                  <iframe
                                    src={plan.embedUrl}
                                    className="absolute left-0 top-0 h-full w-full rounded-md"
                                    loading="lazy"
                                    referrerPolicy="no-referrer"
                                    allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                                    allowFullScreen
                                    title={`video-embed-preview-${idx + 1}`}
                                  />
                                </div>
                              )
                            }
                            // external 或不支援嵌入
                            return (
                              <a
                                key={plan.sourceUrl + idx}
                                href={plan.sourceUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center gap-2 truncate text-xs text-mutedForeground hover:text-foreground"
                              >
                                <Film className="h-3.5 w-3.5" />
                                <span className="truncate">{plan.label || plan.sourceUrl}</span>
                                {plan.reason && (
                                  <span className="ml-2 text-xs text-mutedForeground">{plan.reason}</span>
                                )}
                              </a>
                            )
                          })}
                        </div>
                      )
                    })()}

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          onMarkPreference(item, 'click')
                          onOpenDetail(item)
                        }}
                        aria-label="open detail"
                      >
                        <ImageIcon className="mr-1 h-3.5 w-3.5" />
                        查看詳情
                      </Button>
                      <span className="rounded-md border border-border bg-muted px-2 py-0.5 text-xs text-foreground">
                        共 {item.image_links.length} 張
                      </span>
                      <span className="text-xs text-mutedForeground">相關分數 {relevanceHint(item)}</span>
                    </div>
                  </CardContent>
                </Card>
              </div>
            )
          })}
      </div>
    </div>
  )
}
