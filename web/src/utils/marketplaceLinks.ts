/**
 * Build an external Amazon India search URL for general product discovery.
 * Note: This is a non-affiliated search link, never a verified seller listing.
 */
export function buildAmazonSearchUrl(params: {
  name: string;
  activeIngredients?: string[];
  isDemo?: boolean;
}): string {
  const cleanedName = params.name
    .replace(/\b(DEMO|Sample|Reference)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  const query =
    cleanedName ||
    (params.activeIngredients && params.activeIngredients.length > 0
      ? `${params.activeIngredients[0]} agriculture`
      : 'agriculture crop care');

  return `https://www.amazon.in/s?k=${encodeURIComponent(query)}`;
}
