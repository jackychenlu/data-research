export type SiteType = 'all' | 'tt1069' | '1069x' | 'other'

export type SourceType = 'social' | 'imagehost' | 'mixed' | 'forum' | 'external'

export type ContentMode = 'with-video' | 'multi-image' | 'single-image' | 'other'

export interface MediaItem {
  title: string
  thread_url: string
  image_links: string[]
  video_links: string[]
  _sourceType?: SourceType
  _siteType?: Exclude<SiteType, 'all'>
  _contentMode?: ContentMode
  _smartTerms?: string[]
  _imageCount?: number
  _videoCount?: number
  _smartRankWeight?: number
  _searchText?: string
}

export interface ChunkManifest {
  generated_at?: string
  total_threads?: number
  total_images?: number
  total_videos?: number
  chunk_size?: number
  total_chunks?: number
  chunk_files: string[]
}

export interface RecommenderPrefs {
  itemScores: Record<string, number>
  siteScores: Record<string, number>
  termScores: Record<string, number>
}

export interface AdminConfig {
  renderBatch: number
  recommendLimit: number
  maxConcurrentLoads: number
  preloadVisibleCount: number
}

export interface FilterState {
  query: string
  siteType: SiteType
  hasVideo: boolean
  autoLoad: boolean
  activeSmartTag: string
}

export type VideoEmbedMode = 'video' | 'iframe' | 'external'

export interface VideoEmbedPlan {
  sourceUrl: string
  host: string
  mode: VideoEmbedMode
  embedUrl?: string
  reason?: string
  label?: string
}