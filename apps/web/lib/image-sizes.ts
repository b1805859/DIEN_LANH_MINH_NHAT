import publicImageDimensions from './public-image-dimensions.json';

// Match the shared public frame and reserve enough pixels on Retina screens.
export const contentImageSizes =
  '(min-width: 1920px) 1440px, (min-width: 1536px) 1320px, (min-width: 1280px) 1220px, (min-width: 1024px) calc(100vw - 48px), calc(100vw - 32px)';

const dimensions: Partial<Record<string, number[]>> = publicImageDimensions;

export function getPublicImageDimensions(src: string) {
  return dimensions[src.split('?')[0]];
}

// object-fit: cover scales the whole source before cropping. The browser
// multiplies this CSS width by DPR when picking a srcset candidate.
export function coverSize(src: string, boxWidth: string, boxHeight: string) {
  const [width, height] = getPublicImageDimensions(src) ?? [3, 2];
  return `max(${boxWidth}, calc((${boxHeight}) * ${width} / ${height}))`;
}

/** Native 2x limits for shared hero photos; unknown CMS sources retain a safe fallback. */
export function getHeroImagePresentation(src: string) {
  const [width, height] = getPublicImageDimensions(src) ?? [2172, 724];
  const maxWidth = Math.floor(width / 2);
  const maxHeight = Math.floor(height / 2);
  // Match the mobile photo and its 18px overlap in public-polish.css.
  const mobileSize = coverSize(src, '100vw', 'clamp(195px, 54vw, 245px) + 18px');
  const desktopSize = Math.min(width, Math.max(maxWidth, 1200));
  return {
    maxWidth,
    maxHeight,
    sizes: `(max-width: 720px) ${mobileSize}, ${desktopSize}px`,
  };
}
