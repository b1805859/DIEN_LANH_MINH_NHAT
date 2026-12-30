import Image from 'next/image';
import type { ServiceImage } from '@/lib/content/site-content';
import { getPublicImageDimensions } from '@/lib/image-sizes';

export function ServiceDetailPhoto({ photo }: { photo: NonNullable<ServiceImage['detail']> }) {
  const [width, height] = getPublicImageDimensions(photo.src) ?? [1440, 960];
  return (
    <figure className="group my-5 max-w-[640px] overflow-hidden rounded-xl border border-[#E0F4FF] bg-white shadow-sm transition-shadow duration-300 hover:shadow-md" data-reveal="scale">
      <div className="overflow-hidden">
        <Image
          src={photo.src}
          quality={95}
          alt=""
          width={width}
          height={height}
          sizes="min(100vw, 660px)"
          loading="lazy"
          className="block h-auto w-full transition-transform duration-500 ease-out group-hover:scale-[1.03]"
        />
      </div>
      <figcaption className="px-4 py-3 text-sm leading-relaxed text-[#334155]">
        {photo.caption} <span className="whitespace-nowrap">(Ảnh minh họa)</span>
      </figcaption>
    </figure>
  );
}
