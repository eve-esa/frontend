import { cn } from "@/lib/utils";
import { configValue } from "@/utilities/runtimeConfig";

const SHORT_COMMIT_LENGTH = 7;

// Both values are injected at build time by the deploy workflows, in the same
// way as VITE_API_URL. They are unset during local development, in which case
// nothing is rendered at all rather than "undefined".
const version: string = (import.meta.env.VITE_APP_VERSION ?? "").trim();
const commit: string = (import.meta.env.VITE_APP_COMMIT ?? "")
  .trim()
  .slice(0, SHORT_COMMIT_LENGTH);

/** "1.1" and "v1.1" both read "v1.1". */
const eveVersion = (): string | undefined => {
  const value = configValue("EVE_VERSION");
  if (!value) {
    return undefined;
  }
  return /^\d/.test(value) ? `v${value}` : value;
};

type AppVersionProps = {
  className?: string;
};

/**
 * One line. With an EVE release set for the environment:
 * "EVE v1.1 (frontend v1.4.0, 03b0275)". Without one, the frontend build alone,
 * as before: "v1.4.0 (03b0275)".
 */
export const AppVersion: React.FC<AppVersionProps> = ({ className }) => {
  const eve = eveVersion();
  const label = eve
    ? [
        `EVE ${eve}`,
        version && `(frontend ${[version, commit].filter(Boolean).join(", ")})`,
      ]
        .filter(Boolean)
        .join(" ")
    : [version, commit && `(${commit})`].filter(Boolean).join(" ");

  if (!label) {
    return null;
  }

  return (
    <p
      data-testid="app-version"
      className={cn(
        "text-center text-xs text-primary-300 font-['NotesESA'] select-none",
        className,
      )}
    >
      {label}
    </p>
  );
};

AppVersion.displayName = "AppVersion";
