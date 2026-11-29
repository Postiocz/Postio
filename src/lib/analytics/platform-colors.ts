/**
 * Brand colours for platform icons/chips and the platform bar chart, so both
 * surfaces use the same source. "Soon" platforms are included for future use
 * but are never rendered by the chart today.
 */
const PLATFORM_COLORS: Record<string, string> = {
  facebook: "#1877F2",
  instagram: "#E4405F",
  youtube: "#FF0000",
  x: "#A1A1AA",
  linkedin: "#0A66C2",
  tiktok: "#22D3EE",
};

const FALLBACK_COLOR = "#6366F1";

export function platformColor(platform: string): string {
  return PLATFORM_COLORS[platform] ?? FALLBACK_COLOR;
}