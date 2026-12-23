import { MOBILE_COMPOSER_ENABLED } from "@/utilities/features";

/**
 * Class lists of the composer's buttons, icons only on every width: Control Panel's name is in
 * its tooltip and its accessible name. From the `md` width up, and everywhere with the flag off:
 * 32 px icons. Flag on, below `md` only: 44 px squares a thumb can hit. Attach and Control Panel
 * are flat fills, no border: dark keeps the highlight (`#335E6F` at 40 % over the card), light
 * takes the Silver tint (`highlight`, `#E8ECEF`), and hover is one step further. Send and Stop
 * are the one filled control: Deep Space (`cta`) in light, the highlight token in dark, because
 * the cta is 1.1:1 on the dark card (docs/BRAND.md).
 *
 * Every phone class is written out with its `max-md:` prefix: Tailwind finds classes by reading
 * the source, so a prefix added at runtime would generate no CSS.
 */
export const composerButtonClasses = (enabled: boolean = MOBILE_COMPOSER_ENABLED) => {
  const icon = "h-8 w-8 p-0 cursor-pointer";
  if (!enabled) {
    return { quiet: icon, filled: icon };
  }
  const quiet =
    "max-md:h-[44px] max-md:min-w-[44px] max-md:bg-highlight/40 max-md:text-natural-50 max-md:in-data-[theme=light]:bg-highlight max-md:enabled:hover:bg-highlight/60 max-md:enabled:hover:text-natural-50 max-md:in-data-[theme=light]:enabled:hover:bg-primary-500";
  return {
    quiet: `${icon} ${quiet} max-md:w-[44px]`,
    filled: `${icon} max-md:h-[44px] max-md:w-[44px] max-md:bg-highlight max-md:text-on-accent max-md:in-data-[theme=light]:bg-cta max-md:enabled:hover:bg-highlight/85 max-md:enabled:hover:text-on-accent max-md:in-data-[theme=light]:enabled:hover:bg-cta-hover max-md:disabled:opacity-35`,
  };
};
