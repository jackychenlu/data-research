import type { AdminConfig, FilterState, RecommenderPrefs } from '../types/media'

export const PREFS_KEY = 'tt1069_media_index_prefs_v1'
export const RECOMMENDER_PREFS_KEY = 'tt1069_recommender_prefs_v1'
export const ADMIN_CONFIG_KEY = 'tt1069_admin_config_v1'

export const DEFAULT_FILTER_STATE: FilterState = {
  query: '',
  siteType: 'all',
  hasVideo: false,
  autoLoad: true,
  activeSmartTag: '',
}

export const DEFAULT_ADMIN_CONFIG: AdminConfig = {
  renderBatch: 20,
  recommendLimit: 5,
  maxConcurrentLoads: 8,
  preloadVisibleCount: 18,
}

export const DEFAULT_RECOMMENDER_PREFS: RecommenderPrefs = {
  itemScores: {},
  siteScores: {},
  termScores: {},
}

export const CJK_STOP_TERMS = new Set([
  '影片', '圖片', '連結', '主題', '顯示', '全部', '內容', '資源', '原圖', '開啟',
  '一個', '這個', '那個', '就是', '真的', '分享', '更新', '完整', '合集', '系列',
])

export const LATIN_STOP_TERMS = new Set([
  'http', 'https', 'www', 'com', 'net', 'org', 'forum', 'thread', 'viewthread', 'tid',
  'mod', 'page', 'extra', 'image', 'video', 'with', 'only', 'the', 'and', 'for',
])

export const SOCIAL_HOST_HINTS = ['instagram.com', 'fbcdn.net', 'facebook.com', 'x.com', 'twitter.com', 'tiktok.com', 'youtube.com', 'youtu.be']
export const IMAGE_HOST_HINTS = ['imagebam.com', 'imgbox.com', 'imagevenue.com', 'postimg.cc', 'fastpic.org', 'turboimagehost.com']

export const RECOMMENDER_CONFIG = {
  actionWeights: {
    click: 4,
    expand: 2,
    recommend: 6,
  },
  siteWeightFactor: 0.7,
  termWeightFactor: 0.35,
  termPreferenceScoreFactor: 0.25,
  maxTermsPerAction: 8,
  siteReasonThreshold: 0.5,
  termReasonThreshold: 0.5,
}
