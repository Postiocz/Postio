/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useState, useMemo, useEffect } from "react";
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  Cell,
} from "recharts";
import {
  BarChart3,
  Eye,
  Heart,
  MessageCircle,
  Repeat,
  MousePointerClick,
  Bookmark,
  TrendingUp,
  Zap,
  CalendarDays,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  FileText,
  ThumbsUp,
  Info,
  Award,
  ExternalLink,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Tooltip as InfoTooltip,
  TooltipContent as InfoTooltipContent,
  TooltipProvider as InfoTooltipProvider,
  TooltipTrigger as InfoTooltipTrigger,
} from "@/components/ui/tooltip";
import { TagBreakdown, type TagBreakdownData } from "@/components/analytics/tag-breakdown";
import { platformIconFor } from "@/components/ui/social-icons";
import {
  aggregateByPlatform,
  engagementRateForPlatform,
  engagementRateForPlatforms,
  filterRowsByPlatforms,
  platformMetricValue,
  type PlatformSummary,
} from "@/lib/analytics/aggregate-by-platform";
import {
  PLATFORM_ANALYTICS_STATUS,
  PLATFORM_ORDER,
  metricState,
  supportsMetric,
  type AnalyticsMetric,
} from "@/lib/analytics/metric-support";
import {
  pickBestPlatform,
  summarizePostPerformance,
  targetShare,
  type PostMetricKey,
  type PostSummary,
} from "@/lib/analytics/post-performance";
import {
  buildPlatformChartData,
  type PlatformChartMetric,
  type PlatformChartRow,
} from "@/lib/analytics/platform-chart";
import { platformColor } from "@/lib/analytics/platform-colors";
import { buildLiveUrlInfo } from "@/lib/live-url";
import { getTagBreakdown, syncAnalyticsInsights } from "./actions";

type AnalyticsRecord = {
  id: string;
  post_id: string;
  post_platform_id: string | null;
  impressions: number;
  engagements: number;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  clicks: number | null;
  saves: number | null;
  comment_likes: number | null;
  recorded_at: string;
};

type PostRecord = {
  id: string;
  content: string;
  created_at: string;
};

type Period = "7" | "30" | "90";

/** A single published platform-target row (post_platforms) with joined account info.
 *  Analytics rows are keyed by post_platform_id — this labels the target in the
 *  per-platform drill-down (KROK C). */
export type PostTarget = {
  id: string;
  post_id: string;
  platform: string;
  account_id: string | null;
  account_name: string | null;
  avatar_url: string | null;
  /** Published post id on the network — used only for the "Open on network" link. */
  external_id: string | null;
};

interface AnalyticsDashboardProps {
  analytics: AnalyticsRecord[];
  posts: PostRecord[];
  postPlatforms: PostTarget[];
}

const customTooltipStyle: React.CSSProperties = {
  backgroundColor: "#09090b",
  border: "1px solid rgba(255,255,255,0.08)",
  borderRadius: "12px",
  padding: "10px 14px",
  color: "#e4e4e7",
  backdropFilter: "blur(12px)",
};

export function AnalyticsDashboard({ analytics, posts, postPlatforms }: AnalyticsDashboardProps) {
  const t = useTranslations("analytics");
  const [period, setPeriod] = useState<Period>("30");
  const [tagData, setTagData] = useState<TagBreakdownData[]>([]);
  const [tagTotal, setTagTotal] = useState(0);
  const [tagLoading, setTagLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const [expandedPosts, setExpandedPosts] = useState<Set<string>>(new Set());
  // Empty array = all platforms. Values are platform ids ("facebook", ...).
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>([]);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  const handleSync = async () => {
    setSyncing(true);
    // The user explicitly pressed "Sync Analytics": bypass the 60-min throttle.
    const result = await syncAnalyticsInsights(true);
    setSyncing(false);
    if (result.success && result.data) {
      toast.success(
        t.rich("syncSuccess", {
          synced: result.data.synced,
          skipped: result.data.skipped,
          errors: result.data.errors,
        })
      );
    } else if (result.error) {
      toast.error(result.error);
    }
  };

  // Fetch tag breakdown data — re-fetches when period changes
  useEffect(() => {
    let cancelled = false;
    setTagLoading(true);
    getTagBreakdown(parseInt(period)).then((result) => {
      if (!cancelled && result.success && result.data) {
        setTagData(result.data.tags);
        setTagTotal(result.data.total);
      }
    }).finally(() => {
      if (!cancelled) setTagLoading(false);
    });
    return () => { cancelled = true; };
  }, [period]);

  const now = new Date();

  const filteredAnalytics = useMemo(() => {
    const cutoff = new Date(now);
    cutoff.setDate(cutoff.getDate() - parseInt(period));
    return analytics.filter((a) => new Date(a.recorded_at) >= cutoff);
  }, [analytics, period]);

  // Per-target drill-down maps (KROK C). analytics rows are keyed by
  // post_platform_id, so these label each row with its platform/account.
  const targetById = useMemo(() => {
    const m = new Map<string, PostTarget>();
    for (const t of postPlatforms) m.set(t.id, t);
    return m;
  }, [postPlatforms]);

  const targetsByPost = useMemo(() => {
    const m = new Map<string, PostTarget[]>();
    for (const t of postPlatforms) {
      const arr = m.get(t.post_id) ?? [];
      arr.push(t);
      m.set(t.post_id, arr);
    }
    return m;
  }, [postPlatforms]);

  // Platform filter: empty selection = all platforms.
  const visibleAnalytics = useMemo(
    () => filterRowsByPlatforms(filteredAnalytics, targetById, selectedPlatforms),
    [filteredAnalytics, targetById, selectedPlatforms],
  );

  // Platforms with at least one analytics row in the period (before filtering),
  // used to render the platform chips.
  const platformsInPeriod = useMemo(() => {
    const present = new Set<string>();
    for (const row of filteredAnalytics) {
      if (!row.post_platform_id) continue;
      const target = targetById.get(row.post_platform_id);
      if (target) present.add(target.platform);
    }
    return PLATFORM_ORDER.filter((p) => present.has(p));
  }, [filteredAnalytics, targetById]);

  const platformSummaries = useMemo(
    () => aggregateByPlatform(visibleAnalytics, targetById),
    [visibleAnalytics, targetById],
  );

  const analyticsByTarget = useMemo(() => {
    const m = new Map<string, AnalyticsRecord>();
    for (const a of visibleAnalytics) {
      if (a.post_platform_id) m.set(a.post_platform_id, a);
    }
    return m;
  }, [visibleAnalytics]);

  const totals = useMemo(() => {
    return visibleAnalytics.reduce(
      (acc, a) => ({
        impressions: acc.impressions + a.impressions,
        engagements: acc.engagements + a.engagements,
        likes: acc.likes + (a.likes ?? 0),
        comments: acc.comments + (a.comments ?? 0),
        shares: acc.shares + (a.shares ?? 0),
        clicks: acc.clicks + (a.clicks ?? 0),
        saves: acc.saves + (a.saves ?? 0),
        comment_likes: acc.comment_likes + (a.comment_likes ?? 0),
      }),
      {
        impressions: 0,
        engagements: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        clicks: 0,
        saves: 0,
        comment_likes: 0,
      }
    );
  }, [visibleAnalytics]);

  const reach = totals.impressions;
  const engagementRate = engagementRateForPlatforms(platformSummaries);

  // A card must not show a false zero when none of the visible platforms
  // provides that metric — it shows "—" instead. With no data at all we keep
  // the numeric zero (nothing has been synced yet).
  const hasVisiblePlatforms = platformSummaries.length > 0;
  const anyVisiblePlatformSupports = (metric: AnalyticsMetric) =>
    platformSummaries.some((s) => supportsMetric(s.platform, metric));
  const cardValue = (
    metric: Exclude<AnalyticsMetric, "engagementRate">,
    value: number,
  ): string =>
    !hasVisiblePlatforms || anyVisiblePlatformSupports(metric)
      ? value.toLocaleString()
      : "—";
  const commentLikesValue =
    !hasVisiblePlatforms || anyVisiblePlatformSupports("commentLikes")
      ? totals.comment_likes.toLocaleString()
      : "—";

  const dailyData = useMemo(() => {
    const dayMap = new Map<string, AnalyticsRecord>();
    for (const a of visibleAnalytics) {
      const day = a.recorded_at.slice(0, 10);
      const existing = dayMap.get(day);
      if (existing) {
        dayMap.set(day, {
          ...existing,
          impressions: existing.impressions + a.impressions,
          engagements: existing.engagements + a.engagements,
          likes: (existing.likes ?? 0) + (a.likes ?? 0),
          comments: (existing.comments ?? 0) + (a.comments ?? 0),
          shares: (existing.shares ?? 0) + (a.shares ?? 0),
          clicks: (existing.clicks ?? 0) + (a.clicks ?? 0),
          saves: (existing.saves ?? 0) + (a.saves ?? 0),
        } as AnalyticsRecord);
      } else {
        dayMap.set(day, { ...a });
      }
    }
    return Array.from(dayMap.entries())
      .map(([date, data]) => ({
        date,
        displayDate: new Date(date).toLocaleDateString(undefined, { day: "numeric", month: "short" }),
        impressions: data.impressions,
        engagements: data.engagements,
        likes: data.likes ?? 0,
        comments: data.comments ?? 0,
        shares: data.shares ?? 0,
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [visibleAnalytics]);

  const postsWithAnalytics = useMemo(() => {
    const analyticsMap = new Map<string, AnalyticsRecord>();
    for (const a of visibleAnalytics) {
      const existing = analyticsMap.get(a.post_id);
      if (existing) {
        analyticsMap.set(a.post_id, {
          ...existing,
          impressions: existing.impressions + a.impressions,
          engagements: existing.engagements + a.engagements,
          likes: (existing.likes ?? 0) + (a.likes ?? 0),
          comments: (existing.comments ?? 0) + (a.comments ?? 0),
          shares: (existing.shares ?? 0) + (a.shares ?? 0),
          clicks: (existing.clicks ?? 0) + (a.clicks ?? 0),
          saves: (existing.saves ?? 0) + (a.saves ?? 0),
          comment_likes: (existing.comment_likes ?? 0) + (a.comment_likes ?? 0),
        } as AnalyticsRecord);
      } else {
        analyticsMap.set(a.post_id, { ...a });
      }
    }
    return posts
      .filter((p) => analyticsMap.has(p.id))
      .map((p) => ({
        post: p,
        analytics: analyticsMap.get(p.id),
      }))
      .sort((a, b) => (b.analytics?.impressions || 0) - (a.analytics?.impressions || 0))
      .slice(0, 10);
  }, [posts, visibleAnalytics]);

  const metricCards: Array<{
    label: string;
    value: string;
    subValue?: string;
    /** Short explanation shown in the info tooltip. */
    info: string;
    icon: LucideIcon;
    gradient: string;
    glowColor: string;
  }> = [
    {
      label: t("reach"),
      value: cardValue("reach", reach),
      info: t("infoReach"),
      icon: Eye,
      gradient: "from-indigo-500 to-blue-500",
      glowColor: "rgba(99,102,241,0.15)",
    },
    {
      label: t("engagements"),
      value: cardValue("engagements", totals.engagements),
      info: t("infoEngagements"),
      icon: Zap,
      gradient: "from-purple-500 to-pink-500",
      glowColor: "rgba(168,85,247,0.15)",
    },
    {
      label: t("engagementRate"),
      value: engagementRate,
      info: t("infoEngagementRate"),
      icon: TrendingUp,
      gradient: "from-emerald-500 to-teal-500",
      glowColor: "rgba(16,185,129,0.15)",
    },
    {
      label: t("totalLikes"),
      value: cardValue("likes", totals.likes),
      info: t("infoLikes"),
      icon: Heart,
      gradient: "from-rose-500 to-red-500",
      glowColor: "rgba(244,63,94,0.15)",
    },
    {
      label: t("totalComments"),
      value: cardValue("comments", totals.comments),
      subValue: `${t("commentLikes")}: ${commentLikesValue}`,
      info: t("infoComments"),
      icon: MessageCircle,
      gradient: "from-amber-500 to-orange-500",
      glowColor: "rgba(245,158,11,0.15)",
    },
    {
      label: t("totalShares"),
      value: cardValue("shares", totals.shares),
      info: t("infoShares"),
      icon: Repeat,
      gradient: "from-cyan-500 to-blue-500",
      glowColor: "rgba(6,182,212,0.15)",
    },
    {
      label: t("clicks"),
      value: cardValue("clicks", totals.clicks),
      info: t("infoClicks"),
      icon: MousePointerClick,
      gradient: "from-violet-500 to-purple-500",
      glowColor: "rgba(139,92,246,0.15)",
    },
    {
      label: t("saves"),
      value: cardValue("saves", totals.saves),
      info: t("infoSaves"),
      icon: Bookmark,
      gradient: "from-fuchsia-500 to-pink-500",
      glowColor: "rgba(217,70,239,0.15)",
    },
  ];

  const periodLabels = {
    7: t("last7Days"),
    30: t("last30Days"),
    90: t("last3Months"),
  };

  const platformLabel = (platform: string): string => {
    switch (platform) {
      case "facebook":
        return t("platformFacebook");
      case "instagram":
        return t("platformInstagram");
      case "youtube":
        return t("platformYoutube");
      case "x":
        return t("platformX");
      case "linkedin":
        return t("platformLinkedin");
      case "tiktok":
        return t("platformTiktok");
      default:
        return platform;
    }
  };

  const togglePlatform = (platform: string) => {
    setSelectedPlatforms((prev) =>
      prev.includes(platform)
        ? prev.filter((p) => p !== platform)
        : [...prev, platform],
    );
  };

  // Clicking a row in the platform breakdown shows only that platform;
  // clicking it again returns to "all".
  const selectPlatformOnly = (platform: string) => {
    setSelectedPlatforms((prev) =>
      prev.length === 1 && prev[0] === platform ? [] : [platform],
    );
  };

  const togglePost = (postId: string) => {
    setExpandedPosts((prev) => {
      const next = new Set(prev);
      if (next.has(postId)) next.delete(postId);
      else next.add(postId);
      return next;
    });
  };

  const soonPlatforms = PLATFORM_ORDER.filter(
    (p) => PLATFORM_ANALYTICS_STATUS[p] === "soon",
  );

  return (
    <InfoTooltipProvider delayDuration={150}>
    <div className="relative space-y-6">
      {/* Background glow effects */}
      <div className="pointer-events-none absolute -left-20 -top-20 h-64 w-64 rounded-full bg-indigo-500/10 blur-[100px]" />
      <div className="pointer-events-none absolute -right-20 bottom-0 h-64 w-64 rounded-full bg-purple-500/10 blur-[100px]" />

      {/* Header */}
      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">{t("title")}</h1>
          <p className="mt-1 text-muted-foreground">{t("subtitle")}</p>
        </div>
        <button
          onClick={handleSync}
          disabled={syncing}
          className="inline-flex items-center gap-2 rounded-[20px] bg-indigo-500 px-4 py-2 text-sm font-medium text-white shadow-lg shadow-indigo-500/25 transition-all hover:bg-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
          {syncing ? t("syncingAnalytics") : t("syncAnalytics")}
        </button>
      </div>

      {/* Period + platform filters */}
      <div className="relative flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-2">
          <CalendarDays className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm text-muted-foreground">{t("period")}:</span>
          <div className="flex gap-1 rounded-[20px] bg-white/5 p-1 backdrop-blur-md">
            {(["7", "30", "90"] as Period[]).map((p) => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`rounded-[16px] px-3 py-1.5 text-xs font-medium transition-all ${
                  period === p
                    ? "bg-indigo-500 text-white shadow-lg shadow-indigo-500/25"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {periodLabels[p]}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground">{t("platforms")}:</span>
          <div className="flex flex-wrap gap-1 rounded-[20px] bg-white/5 p-1 backdrop-blur-md">
            <button
              type="button"
              onClick={() => setSelectedPlatforms([])}
              aria-pressed={selectedPlatforms.length === 0}
              className={`rounded-[16px] px-3 py-1.5 text-xs font-medium transition-all ${
                selectedPlatforms.length === 0
                  ? "bg-indigo-500 text-white shadow-lg shadow-indigo-500/25"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t("allPlatforms")}
            </button>

            {platformsInPeriod.map((platform) => {
              const Icon = platformIconFor(platform);
              const active = selectedPlatforms.includes(platform);
              return (
                <button
                  key={platform}
                  type="button"
                  onClick={() => togglePlatform(platform)}
                  aria-pressed={active}
                  aria-label={platformLabel(platform)}
                  className={`inline-flex items-center gap-1 rounded-[16px] px-2 py-1.5 text-xs font-medium transition-all ${
                    active
                      ? "bg-indigo-500 text-white shadow-lg shadow-indigo-500/25"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {Icon && (
                      <span style={{ color: platformColor(platform) }}>
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                    )}
                  <span className="hidden sm:inline">{platformLabel(platform)}</span>
                </button>
              );
            })}

            {soonPlatforms.map((platform) => {
              const Icon = platformIconFor(platform);
              return (
                <InfoTooltip key={platform}>
                  <InfoTooltipTrigger asChild>
                    <span
                      aria-label={`${platformLabel(platform)}: ${t("metricsComingSoon")}`}
                      className="inline-flex cursor-help items-center gap-1 rounded-[16px] px-2 py-1.5 text-xs font-medium text-muted-foreground/40"
                    >
                      {Icon && (
                      <span style={{ color: platformColor(platform) }}>
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                    )}
                      <span className="hidden sm:inline">{platformLabel(platform)}</span>
                    </span>
                  </InfoTooltipTrigger>
                  <InfoTooltipContent side="top" className="max-w-[240px] text-left">
                    {t("metricsComingSoon")}
                  </InfoTooltipContent>
                </InfoTooltip>
              );
            })}
          </div>
        </div>
      </div>

      {/* Metric Cards Grid */}
        <div className="relative grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {metricCards.map((metric) => (
            <Card
              key={metric.label}
              className="group bg-card/40 backdrop-blur-md border-white/5 rounded-[20px] transition-all duration-300 hover:border-white/10 hover:shadow-lg"
              style={{ boxShadow: `0 0 20px ${metric.glowColor}` }}
            >
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <div className="flex items-center gap-1.5">
                  <CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    {metric.label}
                  </CardTitle>
                  <InfoTooltip>
                    <InfoTooltipTrigger asChild>
                      <button
                        type="button"
                        aria-label={`${metric.label}: ${t("metricInfo")}`}
                        className="text-muted-foreground/50 transition-colors hover:text-foreground focus:outline-none focus-visible:text-foreground"
                      >
                        <Info className="h-3.5 w-3.5" />
                      </button>
                    </InfoTooltipTrigger>
                    <InfoTooltipContent
                      side="top"
                      className="max-w-[260px] text-left text-xs leading-relaxed"
                    >
                      {metric.info}
                    </InfoTooltipContent>
                  </InfoTooltip>
                </div>
                <div className={`rounded-full bg-gradient-to-br ${metric.gradient} p-1.5`}>
                  <metric.icon className="h-3.5 w-3.5 text-white" />
                </div>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold tracking-tighter">{metric.value}</div>
                {metric.subValue && (
                  <div className="mt-1 text-xs text-muted-foreground">{metric.subValue}</div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>

      {/* By-platform comparison */}
      <PlatformComparison
        summaries={platformSummaries}
        selectedPlatforms={selectedPlatforms}
        onSelectPlatform={selectPlatformOnly}
        platformLabel={platformLabel}
      />

      <PlatformMetricChart
        summaries={platformSummaries}
        selectedPlatforms={selectedPlatforms}
        platformLabel={platformLabel}
        mounted={isMounted}
      />

      {/* Charts Section */}
      <div className="relative grid gap-6 lg:grid-cols-2">
        {/* Reach & Engagement Over Time - Area Chart */}
        <Card className="bg-card/40 backdrop-blur-md border-white/5 rounded-[20px]">
          <CardHeader>
            <CardTitle className="text-base font-semibold">{t("performanceOverTime")}</CardTitle>
          </CardHeader>
          <CardContent className="min-h-[300px]">
            {dailyData.length > 0 ? (
              isMounted && <ResponsiveContainer width="100%" height={300} minWidth={0} minHeight={0}>
                <AreaChart data={dailyData}>
                  <defs>
                    <linearGradient id="gradImpressions" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#6366f1" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="gradEngagements" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#a855f7" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#a855f7" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="gradLikes" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#f43f5e" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                  <XAxis
                    dataKey="displayDate"
                    tick={{ fill: "#a1a1aa", fontSize: 11 }}
                    tickLine={{ stroke: "rgba(255,255,255,0.1)" }}
                    axisLine={{ stroke: "rgba(255,255,255,0.1)" }}
                  />
                  <YAxis
                    tick={{ fill: "#a1a1aa", fontSize: 11 }}
                    tickLine={{ stroke: "rgba(255,255,255,0.1)" }}
                    axisLine={{ stroke: "rgba(255,255,255,0.1)" }}
                  />
                  <Tooltip
                    contentStyle={customTooltipStyle}
                    labelStyle={{ color: "#a1a1aa", marginBottom: 4 }}
                  />
                  <Legend wrapperStyle={{ color: "#a1a1aa", fontSize: "12px" }} />
                  <Area
                    type="monotone"
                    dataKey="impressions"
                    name={t("impressions")}
                    stroke="#6366f1"
                    fillOpacity={1}
                    fill="url(#gradImpressions)"
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="engagements"
                    name={t("engagements")}
                    stroke="#a855f7"
                    fillOpacity={1}
                    fill="url(#gradEngagements)"
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="likes"
                    name={t("totalLikes")}
                    stroke="#f43f5e"
                    fillOpacity={1}
                    fill="url(#gradLikes)"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChartMessage
                label={posts.length === 0 ? t("noPublishedPosts") : t("noAnalyticsYet")}
                showSyncButton={posts.length > 0 && !syncing}
                onSync={handleSync}
                syncing={syncing}
                syncLabel={syncing ? t("syncingAnalytics") : t("syncAnalytics")}
              />
            )}
          </CardContent>
        </Card>

        {/* Likes, Comments, Shares - Bar Chart */}
        <Card className="bg-card/40 backdrop-blur-md border-white/5 rounded-[20px]">
          <CardHeader>
            <CardTitle className="text-base font-semibold">{t("engagements")}</CardTitle>
          </CardHeader>
          <CardContent className="min-h-[300px]">
            {dailyData.length > 0 ? (
              isMounted && <ResponsiveContainer width="100%" height={300} minWidth={0} minHeight={0}>
                <BarChart data={dailyData}>
                  <defs>
                    <linearGradient id="barLikes" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f43f5e" />
                      <stop offset="95%" stopColor="#e11d48" />
                    </linearGradient>
                    <linearGradient id="barComments" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f59e0b" />
                      <stop offset="95%" stopColor="#d97706" />
                    </linearGradient>
                    <linearGradient id="barShares" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#06b6d4" />
                      <stop offset="95%" stopColor="#0891b2" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                  <XAxis
                    dataKey="displayDate"
                    tick={{ fill: "#a1a1aa", fontSize: 11 }}
                    tickLine={{ stroke: "rgba(255,255,255,0.1)" }}
                    axisLine={{ stroke: "rgba(255,255,255,0.1)" }}
                  />
                  <YAxis
                    tick={{ fill: "#a1a1aa", fontSize: 11 }}
                    tickLine={{ stroke: "rgba(255,255,255,0.1)" }}
                    axisLine={{ stroke: "rgba(255,255,255,0.1)" }}
                  />
                  <Tooltip
                    contentStyle={customTooltipStyle}
                    labelStyle={{ color: "#a1a1aa", marginBottom: 4 }}
                  />
                  <Legend wrapperStyle={{ color: "#a1a1aa", fontSize: "12px" }} />
                  <Bar
                    dataKey="likes"
                    name={t("totalLikes")}
                    fill="url(#barLikes)"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="comments"
                    name={t("totalComments")}
                    fill="url(#barComments)"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="shares"
                    name={t("totalShares")}
                    fill="url(#barShares)"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChartMessage
                label={posts.length === 0 ? t("noPublishedPosts") : t("noAnalyticsYet")}
                showSyncButton={posts.length > 0 && !syncing}
                onSync={handleSync}
                syncing={syncing}
                syncLabel={syncing ? t("syncingAnalytics") : t("syncAnalytics")}
              />
            )}
          </CardContent>
        </Card>
      </div>

      {/* Top Performing Posts */}
      <div className="relative">
        <h2 className="mb-4 text-lg font-semibold">{t("postsPerformance")}</h2>
        {postsWithAnalytics.length === 0 ? (
          <div className="relative">
            <div className="absolute inset-0 -z-10 flex items-center justify-center">
              <div className="h-64 w-64 rounded-full bg-purple-500/20 blur-[100px]" />
            </div>
            <Card className="bg-card/40 backdrop-blur-md border-white/5 rounded-[20px]">
              <CardContent className="flex flex-col items-center justify-center py-20 text-center">
                <div className="relative mb-6">
                  <div className="absolute inset-0 rounded-full bg-purple-500/20 blur-3xl" />
                  <BarChart3 className="relative h-16 w-16 text-transparent bg-clip-text bg-gradient-to-br from-indigo-500 to-purple-500" />
                </div>
                <p className="text-xl font-medium text-muted-foreground/60">
                  {posts.length === 0 ? t("noPublishedPosts") : t("noAnalyticsYet")}
                </p>
                <p className="mt-2 text-sm text-muted-foreground/40">{t("noDataSubtitle")}</p>
                {posts.length > 0 && (
                  <button
                    onClick={handleSync}
                    disabled={syncing}
                    className="mt-4 inline-flex items-center gap-2 rounded-[20px] bg-indigo-500 px-4 py-2 text-sm font-medium text-white shadow-lg shadow-indigo-500/25 transition-all hover:bg-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
                    {syncing ? t("syncingAnalytics") : t("syncAnalytics")}
                  </button>
                )}
              </CardContent>
            </Card>
          </div>
        ) : (
          <div className="space-y-3">
            {postsWithAnalytics.map(({ post }) => (
              <PostPerformanceCard
                key={post.id}
                post={post}
                targets={targetsByPost.get(post.id) ?? []}
                analyticsByTarget={analyticsByTarget}
                expanded={expandedPosts.has(post.id)}
                onToggle={() => togglePost(post.id)}
                platformLabel={platformLabel}
              />
            ))}
          </div>
        )}
      </div>

      {/* Posts by Tag Breakdown */}
      <div className="relative">
        <TagBreakdown tags={tagData} total={tagTotal} isLoading={tagLoading} />
      </div>
    </div>
    </InfoTooltipProvider>
  );
}

/** "—" with a tooltip explaining why the value is not shown. */
function UnavailableMetric({ note }: { note?: string }) {
  const t = useTranslations("analytics");
  return (
    <InfoTooltip>
      <InfoTooltipTrigger asChild>
        <span
          tabIndex={0}
          className="cursor-help text-muted-foreground underline decoration-dotted underline-offset-2"
        >
          —
        </span>
      </InfoTooltipTrigger>
      <InfoTooltipContent side="top" className="max-w-[240px] text-left">
        {note ?? t("metricNotCollected")}
      </InfoTooltipContent>
    </InfoTooltip>
  );
}

/**
 * Renders one metric for one platform:
 * - number (including a real 0) when the fetcher provides it,
 * - "—" when Postio does not collect it from that platform,
 * - YouTube reach carries a note that it is views, not unique reach.
 */
function MetricValue({
  platform,
  metric,
  value,
  className,
}: {
  platform: string;
  metric: Exclude<AnalyticsMetric, "engagementRate">;
  value: number;
  className?: string;
}) {
  const t = useTranslations("analytics");
  const state = metricState(platform, metric);

  if (state === "soon") {
    return <UnavailableMetric note={t("metricsComingSoon")} />;
  }
  if (state === "unavailable") {
    return <UnavailableMetric />;
  }

  if (platform === "youtube" && metric === "reach") {
    return (
      <InfoTooltip>
        <InfoTooltipTrigger asChild>
          <span
            tabIndex={0}
            className={`cursor-help underline decoration-dotted underline-offset-2 ${className ?? ""}`}
          >
            {value.toLocaleString()}
          </span>
        </InfoTooltipTrigger>
        <InfoTooltipContent side="top" className="max-w-[240px] text-left">
          {t("youtubeReachNote")}
        </InfoTooltipContent>
      </InfoTooltip>
    );
  }

  return <span className={className}>{value.toLocaleString()}</span>;
}

/** One metric in the post summary row; "—" when no target supports it. */
function PostSummaryMetric({
  icon: Icon,
  metric,
  summary,
}: {
  icon: LucideIcon;
  metric: PostMetricKey;
  summary: PostSummary;
}) {
  return (
    <span className="flex items-center gap-1">
      <Icon className="h-3 w-3" />
      {summary.supported[metric] ? (
        summary.totals[metric].toLocaleString()
      ) : (
        <UnavailableMetric />
      )}
    </span>
  );
}

/**
 * One post in "Posts Performance": aggregate summary, platform chips with
 * per-platform engagements, an optional "Best platform" badge and an
 * always-available per-platform breakdown.
 */
function PostPerformanceCard({
  post,
  targets,
  analyticsByTarget,
  expanded,
  onToggle,
  platformLabel,
}: {
  post: PostRecord;
  targets: PostTarget[];
  analyticsByTarget: Map<string, AnalyticsRecord>;
  expanded: boolean;
  onToggle: () => void;
  platformLabel: (platform: string) => string;
}) {
  const t = useTranslations("analytics");
  const summary = summarizePostPerformance(targets, analyticsByTarget);
  const best = pickBestPlatform(targets, analyticsByTarget);

  return (
    <Card className="bg-card/40 backdrop-blur-md border-white/5 rounded-[20px] transition-all duration-200 hover:border-white/10">
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-3 sm:items-center">
          <div className="line-clamp-2 min-w-0 max-w-xl text-sm">{post.content}</div>
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={expanded}
            aria-label={t("platformBreakdown")}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-1 text-xs text-muted-foreground transition-all hover:border-indigo-500/30 hover:text-foreground"
          >
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {/* Platform chips: one per target, engagements or "—" per registry. */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {targets.map((target) => {
            const Icon = platformIconFor(target.platform) ?? FileText;
            const a = analyticsByTarget.get(target.id);
            return (
              <span
                key={target.id}
                className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-1 text-xs text-muted-foreground"
              >
                <span style={{ color: platformColor(target.platform) }}>
                  <Icon className="h-3.5 w-3.5" />
                </span>
                <span className="sr-only">{platformLabel(target.platform)}</span>
                <MetricValue
                  platform={target.platform}
                  metric="engagements"
                  value={a?.engagements ?? 0}
                />
              </span>
            );
          })}
          {best && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-xs text-amber-300">
              <Award className="h-3.5 w-3.5" />
              {t("bestPlatform")}: {platformLabel(best)}
            </span>
          )}
        </div>

        {/* Aggregate row: unsupported metric = "—", never a false zero. */}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <PostSummaryMetric icon={Eye} metric="reach" summary={summary} />
          <PostSummaryMetric icon={Heart} metric="likes" summary={summary} />
          <PostSummaryMetric icon={MessageCircle} metric="comments" summary={summary} />
          <PostSummaryMetric icon={ThumbsUp} metric="commentLikes" summary={summary} />
          <PostSummaryMetric icon={Repeat} metric="shares" summary={summary} />
          <PostSummaryMetric icon={Bookmark} metric="saves" summary={summary} />
          <PostSummaryMetric icon={MousePointerClick} metric="clicks" summary={summary} />
        </div>

        {expanded && (
          <div className="mt-3 border-t border-white/5 pt-3">
            <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              {t("platformBreakdown")}
            </p>
            <PostTargetBreakdown
              targets={targets}
              analyticsByTarget={analyticsByTarget}
              postEngagements={summary.totals.engagements}
              platformLabel={platformLabel}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** Per-platform comparison table (desktop) and stacked cards (mobile). */
function PlatformComparison({
  summaries,
  selectedPlatforms,
  onSelectPlatform,
  platformLabel,
}: {
  summaries: PlatformSummary[];
  selectedPlatforms: string[];
  onSelectPlatform: (platform: string) => void;
  platformLabel: (platform: string) => string;
}) {
  const t = useTranslations("analytics");
  if (summaries.length === 0) return null;

  const metrics: Array<{
    metric: Exclude<AnalyticsMetric, "engagementRate">;
    label: string;
  }> = [
    { metric: "reach", label: t("reach") },
    { metric: "likes", label: t("totalLikes") },
    { metric: "comments", label: t("totalComments") },
    { metric: "commentLikes", label: t("commentLikes") },
    { metric: "shares", label: t("totalShares") },
    { metric: "saves", label: t("saves") },
    { metric: "clicks", label: t("clicks") },
  ];

  return (
    <div className="relative">
      <h2 className="mb-4 text-lg font-semibold">{t("byPlatform")}</h2>

      {/* Desktop: comparison table */}
      <Card className="hidden overflow-hidden bg-card/40 backdrop-blur-md border-white/5 rounded-[20px] md:block">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr className="border-b border-white/5 text-left text-xs uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-3 font-medium">{t("platformColumn")}</th>
                <th className="px-3 py-3 text-right font-medium">{t("postsColumn")}</th>
                <th className="px-3 py-3 text-right font-medium">{t("reach")}</th>
                <th className="px-3 py-3 text-right font-medium">{t("totalLikes")}</th>
                <th className="px-3 py-3 text-right font-medium">{t("totalComments")}</th>
                <th className="px-3 py-3 text-right font-medium">{t("commentLikes")}</th>
                <th className="px-3 py-3 text-right font-medium">{t("totalShares")}</th>
                <th className="px-3 py-3 text-right font-medium">{t("saves")}</th>
                <th className="px-3 py-3 text-right font-medium">{t("clicks")}</th>
                <th className="px-4 py-3 text-right font-medium">{t("engagementRate")}</th>
              </tr>
            </thead>
            <tbody>
              {summaries.map((summary) => {
                const Icon = platformIconFor(summary.platform) ?? FileText;
                const active = selectedPlatforms.includes(summary.platform);
                return (
                  <tr
                    key={summary.platform}
                    className={`border-b border-white/5 last:border-0 ${
                      active ? "bg-indigo-500/5" : ""
                    }`}
                  >
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => onSelectPlatform(summary.platform)}
                        aria-pressed={active}
                        className="inline-flex items-center gap-2 text-left transition-colors hover:text-indigo-400"
                      >
                        <span style={{ color: platformColor(summary.platform) }}>
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="font-medium">{platformLabel(summary.platform)}</span>
                      </button>
                    </td>
                    <td className="px-3 py-3 text-right text-muted-foreground">
                      {summary.posts}
                    </td>
                    {metrics.map(({ metric }) => (
                      <td key={metric} className="px-3 py-3 text-right">
                        <MetricValue
                          platform={summary.platform}
                          metric={metric}
                          value={platformMetricValue(summary, metric)}
                        />
                      </td>
                    ))}
                    <td className="px-4 py-3 text-right font-medium">
                      {engagementRateForPlatform(summary)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Mobile: stacked cards, no wide table */}
      <div className="grid gap-3 md:hidden">
        {summaries.map((summary) => {
          const Icon = platformIconFor(summary.platform) ?? FileText;
          const active = selectedPlatforms.includes(summary.platform);
          return (
            <Card
              key={summary.platform}
              className={`bg-card/40 backdrop-blur-md border-white/5 rounded-[20px] ${
                active ? "border-indigo-500/40" : ""
              }`}
            >
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectPlatform(summary.platform)}
                    aria-pressed={active}
                    className="inline-flex items-center gap-2 text-sm font-medium"
                  >
                    <span style={{ color: platformColor(summary.platform) }}>
                          <Icon className="h-4 w-4" />
                        </span>
                    {platformLabel(summary.platform)}
                  </button>
                  <span className="text-xs text-muted-foreground">
                    {t("postsColumn")}: {summary.posts}
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                  {metrics.map(({ metric, label }) => (
                    <div key={metric} className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">{label}</span>
                      <MetricValue
                        platform={summary.platform}
                        metric={metric}
                        value={platformMetricValue(summary, metric)}
                        className="font-medium"
                      />
                    </div>
                  ))}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">{t("engagementRate")}</span>
                    <span className="font-medium">{engagementRateForPlatform(summary)}</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

const PLATFORM_CHART_METRICS: PlatformChartMetric[] = [
  "engagements",
  "likes",
  "comments",
  "shares",
  "reach",
];

/** X-axis tick: platform name + value, or "—" for a metric we do not collect. */
function PlatformXTick({
  x = 0,
  y = 0,
  payload,
  rowsByPlatform,
  labelFor,
  unavailableNote,
}: {
  x?: number;
  y?: number;
  payload?: { value?: string | number };
  rowsByPlatform: Map<string, PlatformChartRow>;
  labelFor: (platform: string) => string;
  unavailableNote: string;
}) {
  const platform = String(payload?.value ?? "");
  const row = rowsByPlatform.get(platform);
  const supported = row?.state === "value";

  return (
    <g transform={`translate(${x},${y})`}>
      <text x={0} y={0} dy={12} textAnchor="middle" fill="#a1a1aa" fontSize={11}>
        {labelFor(platform)}
      </text>
      <text
        x={0}
        y={0}
        dy={26}
        textAnchor="middle"
        fontSize={11}
        fontWeight={600}
        fill={supported ? "#e4e4e7" : "#71717a"}
      >
        {supported ? row?.value?.toLocaleString() : "—"}
        {!supported && <title>{unavailableNote}</title>}
      </text>
    </g>
  );
}

/**
 * Bar chart of one metric by platform. Data comes from the already aggregated
 * platform summaries; unsupported metrics have no bar and a "—" axis label,
 * "soon" platforms are omitted, a supported real zero keeps a zero bar.
 */
function PlatformMetricChart({
  summaries,
  selectedPlatforms,
  platformLabel,
  mounted,
}: {
  summaries: PlatformSummary[];
  selectedPlatforms: string[];
  platformLabel: (platform: string) => string;
  mounted: boolean;
}) {
  const t = useTranslations("analytics");
  const [metric, setMetric] = useState<PlatformChartMetric>("engagements");

  const chartData = useMemo(
    () => buildPlatformChartData(summaries, metric, selectedPlatforms),
    [summaries, metric, selectedPlatforms],
  );

  const rowsByPlatform = useMemo(
    () => new Map(chartData.rows.map((row) => [row.platform, row])),
    [chartData.rows],
  );

  const metricLabel = (m: PlatformChartMetric): string => {
    switch (m) {
      case "engagements":
        return t("engagements");
      case "likes":
        return t("totalLikes");
      case "comments":
        return t("totalComments");
      case "shares":
        return t("totalShares");
      case "reach":
        return t("reach");
    }
  };

  const hasUnavailable = chartData.rows.some((row) => row.state === "unavailable");

  return (
    <Card className="relative bg-card/40 backdrop-blur-md border-white/5 rounded-[20px]">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <CardTitle className="text-base font-semibold">{t("chartTitle")}</CardTitle>
        <div className="flex flex-wrap gap-1 rounded-[20px] bg-white/5 p-1 backdrop-blur-md">
          {PLATFORM_CHART_METRICS.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMetric(m)}
              aria-pressed={metric === m}
              className={`rounded-[16px] px-3 py-1.5 text-xs font-medium transition-all ${
                metric === m
                  ? "bg-indigo-500 text-white shadow-lg shadow-indigo-500/25"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {metricLabel(m)}
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="min-h-[300px]">
        {chartData.rows.length === 0 ? (
          <div className="flex h-[280px] items-center justify-center text-sm text-muted-foreground">
            {t("chartNoData")}
          </div>
        ) : !chartData.anySupported ? (
          <div className="flex h-[280px] items-center justify-center px-6 text-center text-sm text-muted-foreground">
            {t("chartNoSupport")}
          </div>
        ) : (
          <>
            {mounted && (
              <ResponsiveContainer width="100%" height={300} minWidth={0} minHeight={0}>
                <BarChart
                  data={chartData.rows}
                  margin={{ top: 12, right: 8, left: 0, bottom: 4 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="rgba(255,255,255,0.06)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="platform"
                    axisLine={false}
                    tickLine={false}
                    interval={0}
                    height={48}
                    tick={
                      <PlatformXTick
                        rowsByPlatform={rowsByPlatform}
                        labelFor={platformLabel}
                        unavailableNote={t("metricNotCollected")}
                      />
                    }
                  />
                  <YAxis
                    allowDecimals={false}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "#71717a", fontSize: 12 }}
                    width={36}
                  />
                  <Tooltip
                    cursor={{ fill: "rgba(255,255,255,0.04)" }}
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const row = payload[0]?.payload as PlatformChartRow | undefined;
                      if (!row) return null;
                      return (
                        <div style={customTooltipStyle}>
                          <div className="text-sm font-medium">
                            {platformLabel(row.platform)}
                          </div>
                          <div className="mt-1 text-xs text-muted-foreground">
                            {metricLabel(metric)}:{" "}
                            {row.state === "value"
                              ? row.value?.toLocaleString()
                              : "—"}
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="value"
                    name={metricLabel(metric)}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={56}
                    isAnimationActive={false}
                  >
                    {chartData.rows.map((row) => (
                      <Cell
                        key={row.platform}
                        fill={
                          row.state === "value"
                            ? platformColor(row.platform)
                            : "transparent"
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
            <div className="mt-2 space-y-1 text-xs text-muted-foreground">
              {chartData.youtubeReachNote && <p>{t("youtubeReachNote")}</p>}
              {hasUnavailable && (
                <p>
                  — {t("metricNotCollected")}
                </p>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function PostTargetBreakdown({
  targets,
  analyticsByTarget,
  postEngagements,
  platformLabel,
}: {
  targets: PostTarget[];
  analyticsByTarget: Map<string, AnalyticsRecord>;
  postEngagements: number;
  platformLabel: (platform: string) => string;
}) {
  const t = useTranslations("analytics");

  return (
    <div className="space-y-2">
      {targets.map((target) => {
        const Icon = platformIconFor(target.platform) ?? FileText;
        const a = analyticsByTarget.get(target.id);
        const name = target.account_name?.trim() || platformLabel(target.platform);
        // "—" when the platform has no engagements metric or the post total is 0.
        const sharePct = targetShare(
          target.platform,
          a?.engagements ?? 0,
          postEngagements,
        );
        // Existing helper only — no new query. TikTok without a handle yields
        // null, so no link is rendered.
        const liveUrl = buildLiveUrlInfo(target.platform, target.external_id);

        return (
          <div key={target.id} className="rounded-xl bg-white/5 px-3 py-2">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="inline-flex shrink-0"
                  style={{ color: platformColor(target.platform) }}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="truncate text-xs font-medium">{name}</span>
                <span className="sr-only">{platformLabel(target.platform)}</span>
                {liveUrl && (
                  <a
                    href={liveUrl.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={t("openOnPlatform")}
                    className="inline-flex items-center gap-1 text-xs text-indigo-400 transition-colors hover:text-indigo-300"
                  >
                    <ExternalLink className="h-3 w-3" />
                    <span className="hidden sm:inline">{t("openOnPlatform")}</span>
                  </a>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span className="flex items-center gap-1">
                  <Eye className="h-3 w-3" />
                  <MetricValue
                    platform={target.platform}
                    metric="reach"
                    value={a?.impressions ?? 0}
                  />
                </span>
                <span className="flex items-center gap-1">
                  <Heart className="h-3 w-3" />
                  <MetricValue
                    platform={target.platform}
                    metric="likes"
                    value={a?.likes ?? 0}
                  />
                </span>
                <span className="flex items-center gap-1">
                  <MessageCircle className="h-3 w-3" />
                  <MetricValue
                    platform={target.platform}
                    metric="comments"
                    value={a?.comments ?? 0}
                  />
                </span>
                <span className="flex items-center gap-1">
                  <ThumbsUp className="h-3 w-3" />
                  <MetricValue
                    platform={target.platform}
                    metric="commentLikes"
                    value={a?.comment_likes ?? 0}
                  />
                </span>
                <span className="flex items-center gap-1">
                  <Repeat className="h-3 w-3" />
                  <MetricValue
                    platform={target.platform}
                    metric="shares"
                    value={a?.shares ?? 0}
                  />
                </span>
                <span className="flex items-center gap-1">
                  <Bookmark className="h-3 w-3" />
                  <MetricValue
                    platform={target.platform}
                    metric="saves"
                    value={a?.saves ?? 0}
                  />
                </span>
                <span className="flex items-center gap-1">
                  <MousePointerClick className="h-3 w-3" />
                  <MetricValue
                    platform={target.platform}
                    metric="clicks"
                    value={a?.clicks ?? 0}
                  />
                </span>
              </div>
            </div>

            <div className="mt-2 flex items-center gap-2">
              <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                {t("shareColumn")}
              </span>
              {sharePct === null ? (
                <span className="text-xs text-muted-foreground">—</span>
              ) : (
                <>
                  <div className="h-1.5 w-20 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-indigo-500"
                      style={{ width: `${sharePct}%` }}
                    />
                  </div>
                  <span className="text-xs text-indigo-400">{sharePct} %</span>
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function EmptyChartMessage({
  label,
  showSyncButton,
  onSync,
  syncing,
  syncLabel,
}: {
  label: string;
  showSyncButton?: boolean;
  onSync?: () => void;
  syncing?: boolean;
  syncLabel?: string;
}) {
  return (
    <div className="flex h-[300px] flex-col items-center justify-center gap-3 text-muted-foreground/40">
      {label}
      {showSyncButton && onSync && syncLabel && (
        <button
          onClick={onSync}
          disabled={syncing}
          className="inline-flex items-center gap-2 rounded-[20px] bg-indigo-500 px-4 py-2 text-sm font-medium text-white shadow-lg shadow-indigo-500/25 transition-all hover:bg-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
          {syncLabel}
        </button>
      )}
    </div>
  );
}
