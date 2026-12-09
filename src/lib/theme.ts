import { createLightTheme, type BrandVariants, type Theme } from "@fluentui/react-components";
import { THEMES } from "./config";

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (rgb: number[]) => "#" + rgb.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0")).join("");
const mix = (a: number[], b: number[], t: number) => a.map((x, i) => x + (b[i] - x) * t);

/** Build a 16-step Fluent brand ramp around a base colour (shade 80 = base). */
export function brandRamp(base: string): BrandVariants {
  const c = hex(base);
  const black = [12, 8, 6], white = [255, 255, 255];
  const steps = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160] as const;
  const out: Record<number, string> = {};
  for (const s of steps) {
    out[s] = s <= 80 ? toHex(mix(black, c, (s - 10) / 70 * 0.92 + 0.08)) : toHex(mix(c, white, (s - 80) / 80 * 0.92));
  }
  return out as unknown as BrandVariants;
}

export function appTheme(name: string): Theme {
  const t = createLightTheme(brandRamp(THEMES[name] ?? THEMES.Terracotta));
  return { ...t, colorNeutralBackground2: "#F7F5F3", fontFamilyBase: "'Segoe UI', 'Segoe UI Web (West European)', -apple-system, BlinkMacSystemFont, Roboto, 'Helvetica Neue', sans-serif" };
}
