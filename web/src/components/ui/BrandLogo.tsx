export interface BrandLogoProps {
  showTagline?: boolean;
}

export function BrandLogo({ showTagline = false }: BrandLogoProps) {
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <div
        aria-hidden="true"
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-forest-700 text-white"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-5 w-5"
        >
          <path d="M12 20V10" />
          <path d="M12 14c-3.5 0-6-2.2-6-6 3.5 0 6 2.2 6 6Z" />
          <path d="M12 11c0-3.8 2.5-6 6-6 0 3.8-2.5 6-6 6Z" />
        </svg>
      </div>
      <div className="min-w-0">
        <span className="block truncate text-base font-semibold tracking-tight text-ink-primary sm:text-lg">
          KisanSathi
        </span>
        {showTagline && (
          <span className="block truncate text-xs text-ink-secondary">
            AI Crop Doctor &amp; Smart Agri Marketplace
          </span>
        )}
      </div>
    </div>
  );
}
