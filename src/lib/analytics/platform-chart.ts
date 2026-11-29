import {
  PLATFORM_ORDER,
  metricState,
  type AnalyticsMetric,
} from "./metric-support";
import { platformMetricValue, type PlatformSummary } from "./aggregate-by-platform";

/** Metrics offered by the "By platform" chart switcher. */
export type PlatformChartMetric =
  | "engagements"
  | "likes"
  | "comments"
  | "shares"
  | "reach";

export type PlatformChartRow = {
  platform: string;
  /** null = metric not collected from this platform (no bar, "—" label). */
  value: number | null;
  state: "value" | "unavailable";
};

export type PlatformChartData = {
  rows: PlatformChartRow[];
  /** At least one visible platform provides the selected metric. */
  anySupported: boolean;
  /** True when YouTube reach is on screen (views ≠ unique reach note). */
  youtubeReachNote: boolean;
};

/**
 * Builds the data for the platform bar chart from the already aggregated
 * per-platform summaries. No fetching, no React.
 *
 * - platforms come from the current chip filter (empty = all),
 * - "soon" platforms (X/LinkedIn/TikTok) are omitted entirely,
 * - unsupported metrics get `value: null` so Recharts draws no bar; the UI
 *   prints "—" with the registry tooltip,
 * - a supported real zero stays `value: 0` (zero-height bar, label "0").
 */
export function buildPlatformChartData(
  summaries: PlatformSummary[],
  metric: PlatformChartMetric,
  selected: readonly string[] = [],
): PlatformChartData {
  const visible =
    selected.length === 0
      ? summaries
      : summaries.filter((summary) => selected.includes(summary.platform));

  const ordered = [...visible].sort((a, b) => {
    const ai = PLATFORM_ORDER.indexOf(a.platform as (typeof PLATFORM_ORDER)[number]);
    const bi = PLATFORM_ORDER.indexOf(b.platform as (typeof PLATFORM_ORDER)[number]);
    if (ai === -1 && bi === -1) return a.platform.localeCompare(b.platform);
    if (ai === -1) return 1;
    if (bi === -1) return -1;
    return ai - bi;
  });

  const rows: PlatformChartRow[] = [];
  for (const summary of ordered) {
    const state = metricState(summary.platform, metric as AnalyticsMetric);
    if (state === "soon") continue;
    if (state === "unavailable") {
      rows.push({ platform: summary.platform, value: null, state: "unavailable" });
      continue;
    }
    rows.push({
      platform: summary.platform,
      value: platformMetricValue(summary, metric),
      state: "value",
    });
  }

  return {
    rows,
    anySupported: rows.some((row) => row.state === "value"),
    youtubeReachNote:
      metric === "reach" &&
      rows.some((row) => row.platform === "youtube" && row.state === "value"),
  };
}