'use client';

import { ExternalLink } from 'lucide-react';
import { siteContent } from '@/lib/content/site-content';
import { integrationSettings } from '@/lib/integrations/settings';

// Every public coverage section uses Home's verified map and interactions.
export { VerifiedServiceArea as ServiceArea } from './verified-service-area';

export function ContactMap() {
  return (
    <section className="mn-contact-map" aria-label="Bản đồ Điện Lạnh Minh Nhật" data-scroll-reveal-group>
      <div className="mn-contact-map-art">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 bg-gradient-to-br from-[#F2F7FF] to-[#E0EEFF] px-4 text-center text-xs text-[#16357A] dark:from-[#1D2432] dark:to-[#141923] dark:text-slate-200"
        >
          <strong className="text-sm font-bold">Điện Lạnh Minh Nhật – Cần Thơ</strong>
          <span className="max-w-[34ch] opacity-80">{siteContent.address}</span>
        </div>
        <iframe
          src={integrationSettings.googleMapsEmbedUrl}
          title={`Bản đồ Điện Lạnh Minh Nhật – ${siteContent.address}`}
          width="100%"
          height="100%"
          style={{ border: 0, position: 'relative', zIndex: 1 }}
          loading="lazy"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
        {/* Open the business listing, rather than the iframe's generic map view. */}
        <a
          className="mn-map-open-link"
          href={integrationSettings.googleMapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Mở vị trí Điện Lạnh Minh Nhật trong Google Maps"
        >
          Mở trong Maps <ExternalLink size={15} aria-hidden="true" />
        </a>
      </div>
    </section>
  );
}
