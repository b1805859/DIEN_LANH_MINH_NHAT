import Image from 'next/image';
import type { ServiceImage } from '@/lib/content/site-content';

export function ServiceDetailPhoto({ photo }: { photo: NonNullable<ServiceImage['detail']> }) {
  return (
    <figure className="group my-5 max-w-[640px] overflow-hidden rounded-xl border border-[#E0F4FF] bg-white shadow-sm transition-shadow duration-300 hover:shadow-md" data-reveal="scale">
      <div className="overflow-hidden">
        <Image
          src={photo.src}
          quality={95}
          alt=""
          width={1440}
          height={960}
          sizes="(max-width: 680px) calc(100vw - 48px), (max-width: 1100px) 55vw, 640px"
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
