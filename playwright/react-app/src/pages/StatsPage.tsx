import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Button } from '../components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu'
import { useAnalyticsData } from '../hooks/useAnalyticsData'
import { enrichItems, loadMergedData } from '../lib/media'
import type { MediaItem } from '../types/media'

export function StatsPage() {
  const [items, setItems] = useState<MediaItem[]>([])
  const [meta, setMeta] = useState('資料讀取中...')
  const [error, setError] = useState('')
  const [metric, setMetric] = useState<'threads' | 'videos'>('threads')

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const { manifest, items: loaded } = await loadMergedData(6)
        if (!active) return
        const enriched = enrichItems(loaded)
        setItems(enriched)
        setMeta([
          `更新時間：${manifest.generated_at || '-'}`,
          `分塊：${manifest.total_chunks || manifest.chunk_files.length}`,
          `主題：${loaded.length}`,
        ].join(' ｜ '))
      } catch (e) {
        if (!active) return
        const msg = e instanceof Error ? e.message : String(e)
        setError(msg)
      }
    })()

    return () => {
      active = false
    }
  }, [])

  const { data, loading, error: analyticsError } = useAnalyticsData(items)
  const summaryRows = useMemo(() => {
    if (!data) return []
    return [
      { label: '主題總數', value: data.summary.totalThreads },
      { label: '圖片總數', value: data.summary.totalImages },
      { label: '影片總數', value: data.summary.totalVideos },
      { label: '含影片主題', value: data.summary.threadsWithVideo },
      { label: '僅圖片主題', value: data.summary.threadsImageOnly },
      { label: '無媒體主題', value: data.summary.threadsNoMedia },
      { label: '可鑲嵌圖片', value: `${data.summary.embeddableImages} / ${data.summary.totalImages}` },
      { label: '圖片鑲嵌成功率', value: `${data.summary.imageEmbedSuccessRate}%` },
      { label: '可鑲嵌影片', value: `${data.summary.embeddableVideos} / ${data.summary.totalVideos}` },
      { label: '影片鑲嵌成功率', value: `${data.summary.videoEmbedSuccessRate}%` },
    ]
  }, [data])

  const embedRateData = useMemo(() => {
    if (!data) return []
    return [
      {
        type: '圖片',
        successRate: data.summary.imageEmbedSuccessRate,
        embeddable: data.summary.embeddableImages,
        total: data.summary.totalImages,
      },
      {
        type: '影片',
        successRate: data.summary.videoEmbedSuccessRate,
        embeddable: data.summary.embeddableVideos,
        total: data.summary.totalVideos,
      },
    ]
  }, [data])

  return (
    <div className="mx-auto w-[min(1600px,98vw)] space-y-4 py-4">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-xl">📊 統計數據頁面（AnalyticsView）</CardTitle>
              <p className="mt-1 text-sm text-mutedForeground">{meta}</p>
            </div>
            <div className="flex items-center gap-2">
              <Link to="/" className="inline-flex h-9 items-center rounded-md border border-border px-4 text-sm hover:bg-muted">主頁</Link>
            </div>
          </div>
        </CardHeader>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {summaryRows.map((row) => (
          <Card key={row.label}>
            <CardContent className="pt-4">
              <p className="text-xs text-mutedForeground">{row.label}</p>
              <p className="mt-1 text-2xl font-semibold">{row.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>站點趨勢圖</CardTitle>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" aria-label="chart metric selector">
                    指標：{metric === 'threads' ? '主題數' : '影片數'}
                    <ChevronDown className="ml-2 h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setMetric('threads')}>主題數</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setMetric('videos')}>影片數</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-[520px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.siteTrend || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(224 28% 30%)" />
                  <XAxis dataKey="site" stroke="hsl(224 40% 75%)" fontSize={12} />
                  <YAxis stroke="hsl(224 40% 75%)" fontSize={12} />
                  <Tooltip
                    formatter={(value: number | undefined) => [
                      `${(value ?? 0).toLocaleString()} 筆`,
                      metric === 'threads' ? '主題數' : '影片數',
                    ]}
                  />
                  <Legend />
                  <Bar dataKey={metric} fill="hsl(222 100% 68%)" radius={[6, 6, 0, 0]} name={metric === 'threads' ? '主題數' : '影片數'} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>鑲嵌成功率對比</CardTitle>
            <p className="text-sm text-mutedForeground">圖片 vs 影片（0-100%）</p>
          </CardHeader>
          <CardContent>
            <div className="h-[520px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={embedRateData} layout="vertical" margin={{ left: 12, right: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(224 28% 30%)" />
                  <XAxis type="number" domain={[0, 100]} stroke="hsl(224 40% 75%)" fontSize={12} unit="%" />
                  <YAxis type="category" dataKey="type" stroke="hsl(224 40% 75%)" fontSize={12} width={44} />
                  <Tooltip
                    formatter={(value: number | undefined, _name, item) => {
                      const payload = item?.payload as { embeddable?: number; total?: number } | undefined
                      const embeddable = payload?.embeddable ?? 0
                      const total = payload?.total ?? 0
                      return [`${value ?? 0}%（${embeddable}/${total}）`, '成功率']
                    }}
                  />
                  <Legend />
                  <Bar dataKey="successRate" fill="hsl(160 84% 45%)" radius={[0, 6, 6, 0]} name="鑲嵌成功率" />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-3 space-y-1 text-sm text-mutedForeground">
              {embedRateData.map((row) => (
                <p key={row.type}>{row.type}：{row.embeddable}/{row.total} 可鑲嵌（{row.successRate}%）</p>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="mt-1 flex gap-2">
        {loading && <span className="text-sm text-mutedForeground">統計計算中（Worker）...</span>}
      </div>

      {(error || analyticsError) && (
        <Card>
          <CardContent className="pt-4 text-sm text-red-300">
            {error || analyticsError}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
