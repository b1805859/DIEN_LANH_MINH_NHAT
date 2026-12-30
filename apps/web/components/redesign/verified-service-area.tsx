'use client';

import Image from 'next/image';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Check, ChevronDown, Clock, Map as MapIcon, MapPin } from 'lucide-react';
import { useId, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useConsultationModal } from '@/components/forms/consultation-modal';
import { useMotionBudget } from '@/components/ui/use-motion-budget';
import { areaPhotos } from '@/lib/content/area-photos';
import { coverSize } from '@/lib/image-sizes';
import mapData from '@/lib/content/can-tho-map.json';
import { siteContent } from '@/lib/content/site-content';
import styles from './verified-service-area.module.css';

type DistrictMeta = {
  tier: 'core' | 'outer';
  eta: string;
  note: string;
};

const DISTRICT_META: Record<string, DistrictMeta> = {
  'Ninh Kiều': {
    tier: 'core',
    eta: 'Hỗ trợ nhanh trong ngày',
    note: 'Phục vụ hộ gia đình, căn hộ, văn phòng, cửa hàng tại tất cả các phường trung tâm Ninh Kiều.',
  },
  'Bình Thủy': {
    tier: 'core',
    eta: 'Hỗ trợ nhanh trong ngày',
    note: 'Nhận sửa máy lạnh, máy giặt, tủ lạnh và điện nước tại các phường Bình Thủy, An Thới, Trà Nóc, Long Hòa.',
  },
  'Cái Răng': {
    tier: 'core',
    eta: 'Hỗ trợ nhanh trong ngày',
    note: 'Kiểm tra và báo giá trước khi sửa cho nhà dân, khu đô thị Hưng Phú, Phú Thứ, Lê Bình, Thường Thạnh.',
  },
  'Ô Môn': {
    tier: 'core',
    eta: 'Hỗ trợ trong ngày',
    note: 'Sửa chữa, vệ sinh, lắp đặt thiết bị điện lạnh và điện nước tại Châu Văn Liêm, Phước Thới và lân cận.',
  },
  'Thốt Nốt': {
    tier: 'outer',
    eta: 'Tư vấn theo tuyến',
    note: 'Nhận vệ sinh, sửa chữa và lắp đặt tại Thốt Nốt. Trao đổi trước chi phí di chuyển rõ ràng nếu có.',
  },
  'Phong Điền': {
    tier: 'outer',
    eta: 'Hỗ trợ linh hoạt',
    note: 'Hỗ trợ sửa chữa, bảo trì máy lạnh, máy giặt và điện nước gia đình tại thị trấn Phong Điền, Mỹ Khánh.',
  },
  'Vĩnh Thạnh': {
    tier: 'outer',
    eta: 'Tư vấn linh hoạt',
    note: 'Gửi yêu cầu tư vấn trước để Minh Nhật điều phối kỹ thuật viên và chuẩn bị đầy đủ vật tư phù hợp thiết bị.',
  },
  'Cờ Đỏ': {
    tier: 'outer',
    eta: 'Tư vấn linh hoạt',
    note: 'Gửi yêu cầu tư vấn trước để thợ sắp xếp tuyến đến kiểm tra, báo giá rõ ràng và bảo hành tận nhà.',
  },
};

// Cartographic pill callout positions tuned to avoid overlap with Cần Thơ district polygons.
const LABELS: Record<string, { x: number; y: number; leader?: boolean }> = {
  'Vĩnh Thạnh': { x: 24, y: 50, leader: true },
  'Thốt Nốt': { x: 248, y: 50, leader: true },
  'Cờ Đỏ': { x: 76, y: 174, leader: true },
  'Ô Môn': { x: 298, y: 124, leader: false },
  'Bình Thủy': { x: 418, y: 164, leader: true },
  'Ninh Kiều': { x: 418, y: 206, leader: true },
  'Cái Răng': { x: 418, y: 248, leader: true },
  'Phong Điền': { x: 256, y: 288, leader: true },
};

const CORE_NAMES = ['Ninh Kiều', 'Bình Thủy', 'Cái Răng', 'Ô Môn'] as const;
const OUTER_NAMES = ['Thốt Nốt', 'Phong Điền', 'Vĩnh Thạnh', 'Cờ Đỏ'] as const;

export function VerifiedServiceArea({ revealIntro = false }: { revealIntro?: boolean }) {
  const [selectedArea, setSelectedArea] = useState<string>('Ninh Kiều');
  const [mobileMapOpen, setMobileMapOpen] = useState(false);
  const { openModal } = useConsultationModal();
  const prefersReducedMotion = useMotionBudget() === 'reduced';
  const titleId = useId();
  const mapPanelId = useId();
  const svgPrefix = useId().replace(/[^a-zA-Z0-9_-]/g, '');

  const servedNames = new Set(mapData.regions.filter((r) => r.served).map((r) => r.name));
  const coreAreas = CORE_NAMES.filter((name) => servedNames.has(name));
  const outerAreas = OUTER_NAMES.filter((name) => servedNames.has(name));

  const activeMeta = DISTRICT_META[selectedArea] ?? DISTRICT_META['Ninh Kiều'];
  const activePhoto = areaPhotos.find((photo) => photo.area === selectedArea) ?? areaPhotos[0];

  const handleHoverSelect = (name: string, event: PointerEvent<Element>) => {
    if (event.pointerType === 'mouse') {
      setSelectedArea(name);
    }
  };

  const handleRegionKeyDown = (name: string, event: KeyboardEvent<SVGGElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setSelectedArea(name);
    }
  };

  const renderChip = (name: string) => {
    const isActive = selectedArea === name;
    return (
      <motion.button
        key={name}
        type="button"
        aria-pressed={isActive}
        whileTap={prefersReducedMotion ? undefined : { scale: 0.95 }}
        className={`${styles.chip} ${isActive ? styles.chipActive : ''}`}
        onClick={() => setSelectedArea(name)}
        onPointerEnter={(event) => handleHoverSelect(name, event)}
        onFocus={() => setSelectedArea(name)}
      >
        <MapPin size={14} strokeWidth={2.2} aria-hidden="true" />
        <span>{name}</span>
      </motion.button>
    );
  };

  return (
    <section
      id="khu-vuc"
      className={styles.band}
      aria-labelledby={titleId}
      data-scroll-reveal-skip={revealIntro ? undefined : true}
    >
      <div className={styles.container}>
        <div className={styles.card} data-reveal={revealIntro ? 'up' : undefined}>
          {/* Top Header Row */}
          <div className={styles.topHeader}>
            <div>
              <div className={styles.eyebrow}>
                <MapPin size={14} strokeWidth={2.3} aria-hidden="true" />
                <span>Phủ sóng 8 quận, huyện Cần Thơ</span>
              </div>
              <h2 id={titleId} className={styles.heading}>
                Nhận sửa tại nhà ở Cần Thơ
              </h2>
              <span className={`${styles.accentBar} grow-on-reveal`} aria-hidden="true" />
            </div>

            <div className={styles.workHoursPill}>
              <span className={styles.liveDot} aria-hidden="true" />
              <Clock size={14} strokeWidth={2.2} aria-hidden="true" />
              <span>Phục vụ {siteContent.workHours} mỗi ngày</span>
            </div>
          </div>

          {/* Horizontal District Selector Bar */}
          <div
            className={styles.selectorBar}
            role="group"
            aria-label="Chọn khu vực phục vụ"
          >
            <div className={styles.selectorGroup}>
              <span className={styles.groupLabel}>Trung tâm:</span>
              <div className={styles.chipRow}>{coreAreas.map(renderChip)}</div>
            </div>

            <span className={styles.selectorDivider} aria-hidden="true" />

            <div className={styles.selectorGroup}>
              <span className={styles.groupLabel}>Mở rộng:</span>
              <div className={styles.chipRow}>
                {outerAreas.map(renderChip)}
                <motion.button
                  type="button"
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.95 }}
                  className={`${styles.chip} ${styles.chipNearby}`}
                  onClick={() =>
                    openModal({
                      initialNote: 'Khu vực lân cận TP. Cần Thơ — cần tư vấn dịch vụ: ',
                    })
                  }
                >
                  <span>+ Lân cận</span>
                </motion.button>
              </div>
            </div>
          </div>

          {/* Main Bento Grid: Spotlight Card + Dark Navy Map */}
          <div className={styles.bentoGrid}>
            {/* Left Bento Card: Selected District Spotlight */}
            <div className={styles.spotlightWrap}>
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={selectedArea}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  className={styles.selectedCard}
                  aria-live="polite"
                >
                  <div>
                    {activePhoto && (
                      <div className={styles.thumbWrap}>
                        <Image
                          src={activePhoto.src}
                          alt={`${activePhoto.landmark} – ${activePhoto.area}, Cần Thơ`}
                          fill
                          quality={95}
                          sizes={[
                            `(max-width: 680px) ${coverSize(activePhoto.src, '100vw - 64px', '136px')}`,
                            '(max-width: 1080px) calc(100vw - 96px)',
                            '(min-width: 1920px) 600px',
                            '(min-width: 1536px) 540px',
                            coverSize(activePhoto.src, '480px', '156px'),
                          ].join(', ')}
                          className={styles.thumbImg}
                        />
                        <span className={styles.thumbCaption}>
                          <MapPin size={11} strokeWidth={2.4} aria-hidden="true" />
                          <span>{activePhoto.landmark}</span>
                        </span>
                        <span className={styles.selectedBadge}>{activeMeta.eta}</span>
                      </div>
                    )}

                    <div className={styles.selectedInfo}>
                      <h3 className={styles.selectedTitle}>Khu vực {selectedArea}</h3>
                      <span className={styles.mobileEtaInline}>{activeMeta.eta}</span>
                      <p className={styles.selectedNote}>{activeMeta.note}</p>

                      <ul className={styles.commitList}>
                        <li>
                          <Check size={14} strokeWidth={2.6} aria-hidden="true" />
                          <span>Kiểm tra &amp; báo giá minh bạch trước khi sửa</span>
                        </li>
                        <li>
                          <Check size={14} strokeWidth={2.6} aria-hidden="true" />
                          <span>Đầy đủ linh kiện máy lạnh, máy giặt, tủ lạnh</span>
                        </li>
                      </ul>
                    </div>
                  </div>

                  <div className={styles.selectedFooter}>
                    <motion.button
                      type="button"
                      whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                      className={styles.ctaBtn}
                      onClick={() =>
                        openModal({
                          initialNote: `Khu vực ${selectedArea} — cần tư vấn: `,
                        })
                      }
                    >
                      <span>Nhận tư vấn tại {selectedArea}</span>
                      <ArrowRight size={15} strokeWidth={2.4} aria-hidden="true" />
                    </motion.button>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Mobile-only collapsible trigger for the Cần Thơ dispatch map */}
            <button
              type="button"
              className={styles.mobileMapToggle}
              aria-expanded={mobileMapOpen}
              aria-controls={mapPanelId}
              data-open={mobileMapOpen}
              onClick={() => setMobileMapOpen((prev) => !prev)}
            >
              <span className={styles.mobileMapToggleLabel}>
                <MapIcon size={15} strokeWidth={2.2} aria-hidden="true" />
                <span>
                  {mobileMapOpen
                    ? 'Thu gọn bản đồ Cần Thơ'
                    : 'Xem bản đồ điều phối Cần Thơ'}
                </span>
              </span>
              <ChevronDown
                size={17}
                strokeWidth={2.2}
                className={styles.mobileMapChevron}
                aria-hidden="true"
              />
            </button>

            {/* Right Bento Card: Dark Navy Cartographic Map */}
            <div
              id={mapPanelId}
              className={styles.rightCol}
              data-mobile-open={mobileMapOpen}
            >
              <div className={styles.mapTop}>
                <span className={styles.mapTitle}>Bản đồ điều phối Cần Thơ</span>
                <div className={styles.legend} aria-hidden="true">
                  <span className={styles.legendItem}>
                    <span className={styles.swatchCore} />
                    Nội ô
                  </span>
                  <span className={styles.legendItem}>
                    <span className={styles.swatchActive} />
                    Đang chọn
                  </span>
                </div>
              </div>

              <div className={styles.mapStage}>
                <svg
                  className={styles.mapSvg}
                  viewBox="8 12 528 296"
                  role="group"
                  aria-label="Bản đồ các khu vực phục vụ tại Cần Thơ theo ranh giới tham khảo năm 2020"
                >
                  <title>Bản đồ các khu vực phục vụ Cần Thơ</title>
                  <desc>
                    Nguồn bản đồ: {mapData.source.provider} · Ranh giới {mapData.source.year} ·{' '}
                    {mapData.source.license}.
                  </desc>
                  <defs>
                    <filter id={`${svgPrefix}-glow`} x="-20%" y="-20%" width="140%" height="140%">
                      <feDropShadow
                        dx="0"
                        dy="4"
                        stdDeviation="6"
                        floodColor="#38BDF8"
                        floodOpacity="0.35"
                      />
                    </filter>
                    <filter id={`${svgPrefix}-pill`} x="-15%" y="-15%" width="130%" height="145%">
                      <feDropShadow
                        dx="0"
                        dy="2"
                        stdDeviation="3"
                        floodColor="#020617"
                        floodOpacity="0.35"
                      />
                    </filter>
                  </defs>

                  {/* Base District Polygons */}
                  <g>
                    {mapData.regions.map((region) => {
                      if (!region.served) {
                        return (
                          <path
                            key={region.shapeId}
                            d={region.path}
                            className={styles.mapRegionUnserved}
                          />
                        );
                      }
                      const isActive = selectedArea === region.name;
                      const isCore = (CORE_NAMES as readonly string[]).includes(region.name);
                      const fill = isActive ? '#0EA5E9' : isCore ? '#1D4ED8' : '#1E3A8A';
                      return (
                        <path
                          key={region.shapeId}
                          d={region.path}
                          fill={fill}
                          stroke={isActive ? '#FFFFFF' : '#38BDF8'}
                          strokeWidth={isActive ? 2.4 : 1.1}
                          filter={isActive ? `url(#${svgPrefix}-glow)` : undefined}
                          className={styles.mapRegion}
                          onClick={() => setSelectedArea(region.name)}
                          onPointerEnter={(event) => handleHoverSelect(region.name, event)}
                        />
                      );
                    })}
                  </g>

                  {/* Interactive Pins / Diamond Markers & Non-Overlapping Pill Labels */}
                  {mapData.regions
                    .filter((region) => region.served && LABELS[region.name])
                    .map((region) => {
                      const isActive = selectedArea === region.name;
                      const { x, y } = region.marker;
                      const label = LABELS[region.name];
                      const pillW = Math.max(82, region.name.length * 7.8 + 24);
                      const pillH = 26;
                      const px = label.x;
                      const py = label.y - 16;
                      const endX = px < x ? px + pillW - 2 : px + 2;
                      const endY = py + pillH / 2;

                      return (
                        <g
                          key={region.name}
                          role="button"
                          tabIndex={0}
                          aria-label={`Chọn khu vực ${region.name}`}
                          aria-pressed={isActive}
                          className={styles.mapLocationGroup}
                          onClick={() => setSelectedArea(region.name)}
                          onPointerEnter={(event) => handleHoverSelect(region.name, event)}
                          onFocus={() => setSelectedArea(region.name)}
                          onKeyDown={(event) => handleRegionKeyDown(region.name, event)}
                        >
                          {label.leader && (
                            <path
                              d={`M${x} ${y - 4} L${endX} ${endY}`}
                              stroke={isActive ? '#F97316' : 'rgba(148, 163, 184, 0.55)'}
                              strokeWidth={isActive ? 1.8 : 1.1}
                              strokeDasharray={isActive ? undefined : '3 2'}
                              fill="none"
                            />
                          )}

                          {isActive ? (
                            <>
                              <circle
                                cx={x}
                                cy={y - 8}
                                r="18"
                                fill="rgba(249, 115, 22, 0.24)"
                                aria-hidden="true"
                              />
                              <circle
                                className={styles.pinPulse}
                                cx={x}
                                cy={y - 8}
                                r="12"
                                fill="none"
                                stroke="#F97316"
                                strokeWidth="2"
                                aria-hidden="true"
                              />
                              {/* Elevated Orange Teardrop Pin for Active District (Marker 2) */}
                              <g transform={`translate(${x} ${y})`}>
                                <path
                                  d="M0 0C-4.5-6-11-11-11-17.5a11 11 0 1 1 22 0C11-11 4.5-6 0 0Z"
                                  fill="#F97316"
                                  stroke="#ffffff"
                                  strokeWidth="2.1"
                                />
                                <circle cy="-17.5" r="3.8" fill="#ffffff" />
                              </g>
                            </>
                          ) : (
                            /* Sky-Blue Teardrop Pin for Other Districts (Marker 2) */
                            <g transform={`translate(${x} ${y})`}>
                              <path
                                d="M0 0C-3-4-7-7.5-7-12a7 7 0 1 1 14 0C7-7.5 3-4 0 0Z"
                                fill="#38BDF8"
                                stroke="#082F49"
                                strokeWidth="1.5"
                              />
                              <circle cy="-12" r="2.4" fill="#ffffff" />
                            </g>
                          )}

                          <g filter={`url(#${svgPrefix}-pill)`}>
                            <rect
                              x={px}
                              y={py}
                              width={pillW}
                              height={pillH}
                              rx="13"
                              className={styles.mapPill}
                              fill={isActive ? '#F97316' : 'rgba(15, 23, 42, 0.86)'}
                              stroke={isActive ? '#F97316' : 'rgba(56, 189, 248, 0.45)'}
                              strokeWidth={isActive ? 1.4 : 1.1}
                            />
                            <text
                              x={px + pillW / 2}
                              y={py + 16.5}
                              textAnchor="middle"
                              fill="#ffffff"
                              fontSize="11.8"
                              fontWeight={isActive ? '800' : '600'}
                            >
                              {region.name}
                            </text>
                          </g>
                        </g>
                      );
                    })}
                </svg>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
