import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { MainList } from "../components/MainList";
import { Button } from "../components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "../components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../components/ui/dialog";
import { Input } from "../components/ui/input";
import { useFilterWorker } from "../hooks/useFilterWorker";
import { DEFAULT_ADMIN_CONFIG, DEFAULT_FILTER_STATE } from "../lib/constants";
import {
  buildSmartTags,
  enrichItems,
  loadMergedData,
  recommendationReason,
  recordPreference,
  resolveVideoEmbedPlans,
  scoreRelevance,
} from "../lib/media";
import {
  loadAdminConfig,
  loadFilterPrefs,
  loadRecommenderPrefs,
  saveFilterPrefs,
  saveRecommenderPrefs,
} from "../lib/storage";
import type { MediaItem, RecommenderPrefs } from "../types/media";

function DetailImage({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="flex h-28 w-full items-center justify-center rounded-md border border-border bg-muted text-xs text-mutedForeground">
        圖片載入失敗
      </div>
    );
  }

  return (
    <img
      src={src}
      alt="detail"
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className="h-28 w-full rounded-md border border-border object-cover"
      onError={() => setFailed(true)}
    />
  );
}

export function MainPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [manifestMeta, setManifestMeta] = useState("");
  const [allItems, setAllItems] = useState<MediaItem[]>([]);
  const [smartTags, setSmartTags] = useState<
    Array<{ term: string; count: number }>
  >([]);

  const [filter, setFilter] = useState(() => ({
    ...loadFilterPrefs(),
    autoLoad: true,
  }));
  const [adminConfig] = useState(() => {
    try {
      return loadAdminConfig();
    } catch {
      return DEFAULT_ADMIN_CONFIG;
    }
  });
  const [recommenderPrefs, setRecommenderPrefs] =
    useState<RecommenderPrefs>(loadRecommenderPrefs);
  const refreshNonce = 0;
  const [selected, setSelected] = useState<MediaItem | null>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [onlyEmbeddableVideoThreads, setOnlyEmbeddableVideoThreads] =
    useState(false);
  const [onlyEmbeddableVideos, setOnlyEmbeddableVideos] = useState(false);
  const wheelLockUntilRef = useRef(0);

  useEffect(() => {
    saveFilterPrefs(filter);
  }, [filter]);

  useEffect(() => {
    saveRecommenderPrefs(recommenderPrefs);
  }, [recommenderPrefs]);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setError("");
      try {
        const { manifest, items } = await loadMergedData(6);
        if (!active) return;
        const enriched = enrichItems(items);
        const tagged = buildSmartTags(enriched);
        setAllItems(tagged.items);
        setSmartTags(tagged.tags);
        setFilter((prev) => {
          const safeActiveTag =
            prev.activeSmartTag &&
            tagged.tags.some((tag) => tag.term === prev.activeSmartTag)
              ? prev.activeSmartTag
              : "";
          return { ...prev, activeSmartTag: safeActiveTag };
        });
        setManifestMeta(
          [
            `更新時間：${manifest.generated_at || "-"}`,
            `主題數：${manifest.total_threads ?? items.length}`,
            `圖片：${manifest.total_images ?? 0}`,
            `影片：${manifest.total_videos ?? 0}`,
            `分塊：${manifest.total_chunks ?? 0}`,
          ].join(" ｜ "),
        );
      } catch (e) {
        if (!active) return;
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const smartTagTerms = useMemo(
    () => smartTags.map((tag) => tag.term),
    [smartTags],
  );

  const {
    filteredIndexes,
    recommendations: workerRecommendations,
    chipHitCounts,
    isComputing,
  } = useFilterWorker({
    items: allItems,
    filter,
    recommenderPrefs,
    recommendLimit: adminConfig.recommendLimit,
    refreshNonce,
    smartTagTerms,
  });

  const workerFiltered = useMemo(
    () => filteredIndexes.map((index) => allItems[index]).filter(Boolean),
    [filteredIndexes, allItems],
  );

  const filtered = useMemo(() => {
    if (!onlyEmbeddableVideoThreads) return workerFiltered;
    return workerFiltered.filter((item) => {
      if (!item.video_links?.length) return false;
      return resolveVideoEmbedPlans(item.video_links).some(
        (plan) => plan.mode !== "external",
      );
    });
  }, [workerFiltered, onlyEmbeddableVideoThreads]);

  const recommendations = useMemo(
    () =>
      workerRecommendations
        .map(({ index, score }) => ({ item: allItems[index], score }))
        .filter((entry) => Boolean(entry.item)),
    [workerRecommendations, allItems],
  );

  const chipStats = useMemo(
    () =>
      smartTags
        .map((tag) => ({ ...tag, hitCount: chipHitCounts[tag.term] || 0 }))
        .filter((tag) => tag.hitCount > 0),
    [smartTags, chipHitCounts],
  );

  function resetFilters() {
    setFilter({
      ...DEFAULT_FILTER_STATE,
      autoLoad: true,
    });
    setOnlyEmbeddableVideoThreads(false);
  }

  function openRandomCard() {
    if (!filtered.length) return;
    const randomIndex = Math.floor(Math.random() * filtered.length);
    const randomItem = filtered[randomIndex];
    if (!randomItem) return;
    closeViewer();
    markPreference(randomItem, "expand");
    setSelected(randomItem);
  }

  function markPreference(
    item: MediaItem,
    action: "click" | "expand" | "recommend",
  ) {
    setRecommenderPrefs((prev) => recordPreference(prev, item, action));
  }

  const q = filter.query.trim().toLowerCase();
  const viewerImages = selected?.image_links || [];
  const videoEmbedPlans = useMemo(
    () => resolveVideoEmbedPlans(selected?.video_links || []),
    [selected?.video_links],
  );
  const embeddableVideoCount = useMemo(
    () => videoEmbedPlans.filter((plan) => plan.mode !== "external").length,
    [videoEmbedPlans],
  );
  const videoEmbedSuccessRate = useMemo(
    () =>
      videoEmbedPlans.length === 0
        ? 0
        : Math.round((embeddableVideoCount / videoEmbedPlans.length) * 100),
    [videoEmbedPlans.length, embeddableVideoCount],
  );
  const visibleVideoPlans = useMemo(
    () =>
      onlyEmbeddableVideos
        ? videoEmbedPlans.filter((plan) => plan.mode !== "external")
        : videoEmbedPlans,
    [videoEmbedPlans, onlyEmbeddableVideos],
  );
  const isViewerOpen = viewerIndex !== null && viewerImages.length > 0;
  const activeViewerIndex = viewerIndex ?? 0;
  const activeViewerImage = viewerImages[activeViewerIndex] || "";

  function openViewerAt(index: number) {
    setViewerIndex(index);
  }

  function closeViewer() {
    setViewerIndex(null);
  }

  function closeViewerAndCard() {
    setViewerIndex(null);
    setSelected(null);
  }

  useEffect(() => {
    setOnlyEmbeddableVideos(false);
  }, [selected?.thread_url]);

  function showPrevImage() {
    if (viewerImages.length === 0) return;
    setViewerIndex((prev) => {
      const current = prev ?? 0;
      return current === 0 ? viewerImages.length - 1 : current - 1;
    });
  }

  function showNextImage() {
    if (viewerImages.length === 0) return;
    setViewerIndex((prev) => {
      const current = prev ?? 0;
      return current === viewerImages.length - 1 ? 0 : current + 1;
    });
  }

  function handleViewerWheel(event: React.WheelEvent<HTMLDivElement>) {
    if (!isViewerOpen) return;
    if (Math.abs(event.deltaY) < 10) return;

    const now = Date.now();
    if (now < wheelLockUntilRef.current) {
      event.preventDefault();
      return;
    }

    wheelLockUntilRef.current = now + 180;
    event.preventDefault();

    if (event.deltaY > 0) {
      showNextImage();
      return;
    }
    showPrevImage();
  }

  return (
    <div className="mx-auto w-[min(1400px,96vw)] space-y-4 py-4">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-xl">
                🗂️ 媒體索引（React 高效版）
              </CardTitle>
              <p className="mt-1 text-sm text-mutedForeground">
                {loading
                  ? "初始化中..."
                  : error
                    ? `載入失敗：${error}`
                    : manifestMeta}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Link
                to="/stats"
                className="inline-flex h-9 items-center rounded-md border border-border px-4 text-sm hover:bg-muted"
              >
                統計
              </Link>
            </div>
          </div>
        </CardHeader>
      </Card>

      <Card className="shadow-sm">
        <CardContent className="pt-6">
          {" "}
          {/* 稍微增加 pt 讓比例更協調 */}
          <div className="flex flex-col gap-3">
            {/* 頂部功能列：確保橫向滾動時不破壞版面 */}
            <div className="flex flex-nowrap items-center gap-3 w-full overflow-x-auto scrollbar-hide pb-1">
              {/* 1. 搜尋欄：佔據剩餘空間，最小寬度設為 200px 避免過窄 */}
              <div className="flex-1 min-w-[200px]">
                <Input
                  aria-label="搜尋"
                  placeholder="搜尋標題、主題、連結..."
                  value={filter.query}
                  onChange={(e) =>
                    setFilter((prev) => ({ ...prev, query: e.target.value }))
                  }
                  className="w-full"
                />
              </div>

              {/* 2. 篩選群組：所有篩選器保持原樣寬度，且不被壓縮 */}
              <div className="flex flex-nowrap items-center gap-2 flex-shrink-0">
                {/* 網站篩選：使用高度統一的 Select 樣式 */}
                <select
                  className="h-9 w-[130px] rounded-md border border-input bg-background px-3 text-sm focus:ring-2 focus:ring-ring"
                  value={filter.siteType}
                  onChange={(e) =>
                    setFilter((prev) => ({
                      ...prev,
                      siteType: e.target.value as never,
                    }))
                  }
                >
                  <option value="all">全部網站</option>
                  <option value="tt1069">TT1069</option>
                  <option value="1069x">1069x</option>
                </select>

                {/* 功能按鈕：統一精簡文字內容，增加視覺連貫性 */}
                <Button
                  variant={filter.hasVideo ? "default" : "outline"}
                  onClick={() =>
                    setFilter((p) => ({ ...p, hasVideo: !p.hasVideo }))
                  }
                  className="whitespace-nowrap"
                >
                  {filter.hasVideo ? "有影片" : "有影片"}
                </Button>

                <Button
                  variant={onlyEmbeddableVideoThreads ? "default" : "outline"}
                  onClick={() => setOnlyEmbeddableVideoThreads((p) => !p)}
                  className="whitespace-nowrap"
                >
                  {onlyEmbeddableVideoThreads ? "可鑲嵌" : "可鑲嵌"}
                </Button>

                <Button
                  variant="outline"
                  onClick={openRandomCard}
                  disabled={filtered.length === 0}
                >
                  隨機抽卡
                </Button>

                <Button
                  variant="ghost"
                  onClick={resetFilters}
                  className="text-muted-foreground px-2"
                >
                  重設
                </Button>
              </div>
            </div>

            {/* 數據統計：與上方對齊，增加微動畫感 */}
            <div className="flex items-center gap-2 h-5">
              <div
                className={`w-2 h-2 rounded-full ${isComputing ? "bg-yellow-400 animate-pulse" : "bg-green-500"}`}
              />
              <p className="text-xs text-muted-foreground transition-all">
                {isComputing
                  ? "計算中..."
                  : loading
                    ? "讀取數據..."
                    : `已過濾 ${filtered.length.toLocaleString()} 筆結果`}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <section className="space-y-3">
          <Card>
            <CardContent className="pt-4">
              <div className="flex flex-wrap gap-2">
                {chipStats.map((chip) => {
                  const active = chip.term === filter.activeSmartTag;
                  return (
                    <button
                      key={chip.term}
                      type="button"
                      aria-label={`tag-${chip.term}`}
                      className={[
                        "rounded-full border px-3 py-1 text-xs",
                        active
                          ? "border-primary bg-primary/20 text-foreground"
                          : "border-border text-mutedForeground hover:text-foreground",
                      ].join(" ")}
                      onClick={() =>
                        setFilter((prev) => ({
                          ...prev,
                          activeSmartTag: active ? "" : chip.term,
                        }))
                      }
                    >
                      #{chip.term} ({chip.hitCount})
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          <MainList
            items={filtered}
            query={filter.query}
            activeSmartTag={filter.activeSmartTag}
            onMarkPreference={markPreference}
            onOpenDetail={(item) => setSelected(item)}
            onOpenImageViewer={(item, imageIndex) => {
              setSelected(item);
              openViewerAt(imageIndex);
            }}
          />
        </section>

        <aside className="space-y-3">
          <Card>
            <CardHeader>
              <CardTitle>智慧推薦</CardTitle>
            </CardHeader>
            <CardContent>
              <AnimatePresence initial={false}>
                <div className="space-y-2">
                  {recommendations.map(({ item, score }) => (
                    <motion.button
                      key={`rec-${item.thread_url || item.title}`}
                      type="button"
                      className="w-full rounded-md border border-border bg-muted/40 p-3 text-left hover:bg-muted"
                      onClick={() => {
                        markPreference(item, "recommend");
                        setSelected(item);
                      }}
                      initial={{ opacity: 0, y: 5 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -5 }}
                    >
                      <p className="line-clamp-2 text-sm font-medium">
                        {item.title || "(未命名)"}
                      </p>
                      <p className="mt-1 text-xs text-mutedForeground">
                        總分 {score.toFixed(2)}
                      </p>
                      <p className="mt-1 text-xs text-mutedForeground">
                        {recommendationReason(item, q, recommenderPrefs)}
                      </p>
                    </motion.button>
                  ))}
                </div>
              </AnimatePresence>
            </CardContent>
          </Card>
        </aside>
      </div>

      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) {
            setSelected(null);
            closeViewer();
          }
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {selected.title}
                  <span className="ml-2 inline-flex rounded-md border border-border bg-muted px-2 py-0.5 text-xs text-foreground">
                    共 {selected.image_links.length} 張圖片
                  </span>
                </DialogTitle>
                <DialogDescription>
                  網站：{selected._siteType || "-"} ｜ 來源：
                  {selected._sourceType || "-"} ｜ 型態：
                  {selected._contentMode || "-"}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3">
                <a
                  href={selected.thread_url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sm text-blue-300"
                >
                  {selected.thread_url}
                </a>
                <p className="text-sm text-mutedForeground">
                  圖片：{selected.image_links.length} ｜ 影片：
                  {selected.video_links.length} ｜ 相關分數{" "}
                  {scoreRelevance(selected, q, filter.activeSmartTag).toFixed(
                    2,
                  )}
                </p>
                {videoEmbedPlans.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm text-mutedForeground">
                        影片預覽（依來源自動判斷）
                      </p>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-mutedForeground">
                          嵌入成功率：{embeddableVideoCount}/
                          {videoEmbedPlans.length}（{videoEmbedSuccessRate}%）
                        </span>
                        <Button
                          variant={onlyEmbeddableVideos ? "default" : "outline"}
                          size="sm"
                          onClick={() =>
                            setOnlyEmbeddableVideos((prev) => !prev)
                          }
                          aria-label="僅顯示可嵌入影片"
                        >
                          {onlyEmbeddableVideos ? "顯示全部" : "僅顯示可嵌入"}
                        </Button>
                      </div>
                    </div>
                    <div className="space-y-3">
                      {visibleVideoPlans.length === 0 && (
                        <p className="text-xs text-mutedForeground">
                          目前沒有可嵌入影片，請改用外開連結。
                        </p>
                      )}
                      {visibleVideoPlans.map((plan, index) => (
                        <div
                          key={`${plan.sourceUrl}-${index}`}
                          className="space-y-1 rounded-md border border-border bg-muted/30 p-2"
                        >
                          <p className="truncate text-xs text-mutedForeground">
                            {plan.label || "影片連結"} ｜{" "}
                            {plan.host || "unknown"}
                          </p>

                          {plan.mode === "video" && plan.embedUrl && (
                            <video
                              controls
                              preload="metadata"
                              className="h-52 w-full rounded-md border border-border bg-black object-contain"
                              src={plan.embedUrl}
                            />
                          )}

                          {plan.mode === "iframe" && plan.embedUrl && (
                            <iframe
                              src={plan.embedUrl}
                              className="h-52 w-full rounded-md border border-border bg-black"
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                              allowFullScreen
                              title={`video-embed-${index + 1}`}
                            />
                          )}

                          {plan.mode === "external" && (
                            <div className="space-y-1">
                              <p className="text-xs text-mutedForeground">
                                {plan.reason || "此來源不支援站內嵌入"}
                              </p>
                              <a
                                href={plan.sourceUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-sm text-blue-300 hover:text-blue-200"
                              >
                                開啟影片連結
                              </a>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {(selected._smartTerms || []).length > 0 && (
                  <p className="text-sm text-mutedForeground">
                    標籤：
                    {(selected._smartTerms || []).slice(0, 12).join(" / ")}
                  </p>
                )}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {selected.image_links.map((url, index) => (
                    <button
                      key={url}
                      type="button"
                      onClick={() => openViewerAt(index)}
                      className="text-left"
                      aria-label={`detail-image-${index + 1}`}
                    >
                      <DetailImage src={url} />
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={isViewerOpen}
        onOpenChange={(open) => !open && closeViewerAndCard()}
      >
        <DialogContent className="w-[min(96vw,1100px)] max-h-[92vh] overflow-hidden">
          {isViewerOpen && (
            <>
              <DialogHeader>
                <DialogTitle>圖片放大瀏覽</DialogTitle>
                <DialogDescription>
                  第 {activeViewerIndex + 1} / {viewerImages.length} 張
                </DialogDescription>
              </DialogHeader>

              <div className="flex items-center justify-between gap-2">
                <Button
                  variant="outline"
                  onClick={showPrevImage}
                  aria-label="上一張"
                >
                  上一張
                </Button>
                <a
                  href={activeViewerImage}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sm text-blue-300 hover:text-blue-200"
                >
                  開啟原圖
                </a>
                <Button
                  variant="outline"
                  onClick={showNextImage}
                  aria-label="下一張"
                >
                  下一張
                </Button>
              </div>

              <div
                className="flex h-[70vh] items-center justify-center rounded-md border border-border bg-muted/40 p-2"
                onWheel={handleViewerWheel}
              >
                <img
                  src={activeViewerImage}
                  alt={`viewer-${activeViewerIndex + 1}`}
                  loading="eager"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain"
                />
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
