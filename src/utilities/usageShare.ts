/** Used share as a whole percentage rounded down, so 99.5% never reads as full. */
export const usedPercent = (ratio: number | null | undefined): number =>
  Math.min(100, Math.max(0, Math.floor((ratio ?? 0) * 100)));

/** The share used, as shown: "Under 1%" once anything is used, so a first chat never reads as 0%. */
export const usedShareLabel = (ratio: number | null | undefined): string => {
  const percent = usedPercent(ratio);
  return percent === 0 && (ratio ?? 0) > 0 ? "Under 1%" : `${percent}%`;
};

/**
 * The share left, as shown. It adds up with the used share to 100%, except that
 * once anything is used it is never 100%: "Under 1%" used shows 99% left.
 */
export const remainingShareLabel = (usedRatio: number | null | undefined): string => {
  const percent = usedPercent(usedRatio);
  return percent === 0 && (usedRatio ?? 0) > 0 ? "99%" : `${100 - percent}%`;
};
