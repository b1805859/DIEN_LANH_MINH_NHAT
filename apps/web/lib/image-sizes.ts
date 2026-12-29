import publicImageDimensions from './public-image-dimensions.json';

// Match the shared public frame and reserve enough pixels on Retina screens.
export const contentImageSizes =
  '(min-width: 1920px) 1440px, (min-width: 1536px) 1320px, (min-width: 1280px) 1220px, (min-width: 1024px) calc(100vw - 48px), calc(100vw - 32px)';
export const halfContentImageSizes =
  '(max-width: 680px) calc(100vw - 32px), (min-width: 1920px) 720px, (min-width: 1536px) 660px, (min-width: 1280px) 610px, 50vw';
export const thirdContentImageSizes =
  '(max-width: 800px) 50vw, (min-width: 1920px) 480px, (min-width: 1536px) 440px, 33vw';

/** Native 2x limits for shared hero photos; unknown CMS sources retain a safe fallback. */
export function getHeroImagePresentation(src: string) {
  const [width, height] = (publicImageDimensions as Record<string, number[]>)[src.split('?')[0]] ?? [2172, 724];
  const maxWidth = Math.floor(width / 2);
  const maxHeight = Math.floor(height / 2);
  // Reserve full native width on desktop so 1x large screens never downscale below source sharpness.
  const desktopSize = Math.min(width, Math.max(maxWidth, 1200));
  return {
    maxWidth,
    maxHeight,
    // Cover crops need pixels for their painted width, not only the visible box.
    sizes: `(max-width: 720px) 100vw, ${desktopSize}px`,
  };
}
