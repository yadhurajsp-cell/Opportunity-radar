import type { SourceAdapter } from "./contract";
import { unstopAdapter } from "./unstop/adapter";
import { ccfAdapter } from "./ccf/adapter";
import { hack2skillAdapter } from "./hack2skill/adapter";
import { kaggleAdapter } from "./kaggle/adapter";

export * from "./contract";
export * from "./http";
export * from "./robots";
export { unstopAdapter, normalizeUnstop } from "./unstop/adapter";
export { ccfAdapter, normalizeCcf } from "./ccf/adapter";
export { kaggleAdapter, normalizeKaggle, parseReward } from "./kaggle/adapter";
export { hack2skillAdapter, normalizeHack2skill, extractDetail, parsePrize } from "./hack2skill/adapter";

/**
 * Adapters that may run. Devpost and Devfolio are deliberately absent:
 * their terms or robots.txt don't allow automated collection (SOURCE_STATUS.md).
 */
export const ADAPTERS: Record<string, SourceAdapter> = {
  [unstopAdapter.slug]: unstopAdapter,
  [ccfAdapter.slug]: ccfAdapter,
  [kaggleAdapter.slug]: kaggleAdapter,
  [hack2skillAdapter.slug]: hack2skillAdapter,
};
