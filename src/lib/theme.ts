import { createLightTheme, type BrandVariants, type Theme } from "@fluentui/react-components";

/**
 * Fluent UI theme from the AAMS design system (styles/tokens.css): teal brand, Urbanist, 8/12/16 px radii.
 * Fluent uses shade 80 as the main brand colour, 70 for hover and 160 for light tints.
 */
const TEAL: BrandVariants = {
  10: "#011410", 20: "#021c18", 30: "#03251f", 40: "#063530", 50: "#073a33", 60: "#0a463c", 70: "#0d594b", 80: "#126e5c",
  90: "#278f76", 100: "#4bb69a", 110: "#82d2ba", 120: "#b7e7d7", 130: "#c8eee1", 140: "#d9f3ea", 150: "#e6f7f1", 160: "#f0faf7",
};

const FONT = "'Urbanist', ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif";

export function appTheme(): Theme {
  return {
    ...createLightTheme(TEAL),
    fontFamilyBase: FONT,
    borderRadiusSmall: "4px",
    borderRadiusMedium: "8px",
    borderRadiusLarge: "12px",
    borderRadiusXLarge: "16px",
    colorNeutralBackground2: "#f5f7f6",
    colorNeutralForeground1: "#0f172a",
    colorNeutralForeground2: "#334155",
    colorNeutralForeground3: "#526762",
    colorNeutralStroke2: "rgba(26, 74, 66, 0.12)",
    colorNeutralStroke3: "rgba(26, 74, 66, 0.08)",
  };
}

/**
 * Overrides for the page banner: the primary button turns mint with dark text so it stands out on teal.
 * Only brand keys change, so inputs, dropdowns and their pop-up lists keep their normal light look.
 */
/**
 * Controls on the dark teal page banner: mint primary buttons, translucent-teal secondary buttons and fields with white text.
 * Neutral backgrounds are solid (not transparent) so dropdown pop-ups opened from the banner stay readable.
 */
export const onBrandTheme: Partial<Theme> = {
  colorBrandBackground: "#40ffb8",
  colorBrandBackgroundHover: "#7dffcf",
  colorBrandBackgroundPressed: "#2fe0a0",
  colorNeutralForegroundOnBrand: "#023635",
  colorCompoundBrandStroke: "#40ffb8",
  colorCompoundBrandStrokeHover: "#7dffcf",
  colorCompoundBrandStrokePressed: "#2fe0a0",
  colorCompoundBrandForeground1: "#40ffb8",
  colorCompoundBrandForeground1Hover: "#7dffcf",
  colorBrandForeground1: "#40ffb8",
  colorNeutralBackground1: "#0f5a50",
  colorNeutralBackground1Hover: "#15695d",
  colorNeutralBackground1Pressed: "#0b4a42",
  colorNeutralBackground1Selected: "#15695d",
  colorNeutralBackground2: "#0f5a50",
  colorNeutralBackground3: "#0f5a50",
  colorSubtleBackgroundHover: "rgba(255, 255, 255, 0.12)",
  colorSubtleBackgroundPressed: "rgba(255, 255, 255, 0.18)",
  colorTransparentBackgroundHover: "rgba(255, 255, 255, 0.12)",
  colorNeutralBackgroundDisabled: "rgba(255, 255, 255, 0.06)",
  colorNeutralForeground1: "#ffffff",
  colorNeutralForeground1Hover: "#ffffff",
  colorNeutralForeground1Pressed: "#ffffff",
  colorNeutralForeground2: "rgba(255, 255, 255, 0.88)",
  colorNeutralForeground2Hover: "#ffffff",
  colorNeutralForeground2Pressed: "#ffffff",
  colorNeutralForeground2BrandHover: "#40ffb8",
  colorNeutralForeground3: "rgba(255, 255, 255, 0.72)",
  colorNeutralForeground4: "rgba(255, 255, 255, 0.6)",
  colorNeutralForegroundDisabled: "rgba(255, 255, 255, 0.4)",
  colorNeutralStroke1: "rgba(255, 255, 255, 0.3)",
  colorNeutralStroke1Hover: "rgba(255, 255, 255, 0.5)",
  colorNeutralStroke1Pressed: "rgba(255, 255, 255, 0.6)",
  colorNeutralStrokeAccessible: "rgba(255, 255, 255, 0.55)",
  colorNeutralStrokeAccessibleHover: "rgba(255, 255, 255, 0.75)",
  colorNeutralStrokeDisabled: "rgba(255, 255, 255, 0.15)",
  colorNeutralStroke2: "rgba(255, 255, 255, 0.18)",
};
