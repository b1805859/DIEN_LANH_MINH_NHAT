'use client';

import Image from 'next/image';
import { motion } from 'framer-motion';
import { ArrowRight, MapPin } from 'lucide-react';
import { useId, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useConsultationModal } from '@/components/forms/consultation-modal';
import { useMotionBudget } from '@/components/ui/use-motion-budget';
import { areaPhotos } from '@/lib/content/area-photos';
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
    eta: 'Hẹn lịch theo tuyến',
    note: 'Nhận vệ sinh, sửa chữa và lắp đặt tại Thốt Nốt. Trao đổi trước chi phí di chuyển rõ ràng nếu có.',
  },
  'Phong Điền': {
    tier: 'outer',
    eta: 'Hẹn giờ thuận tiện',
    note: 'Hỗ trợ sửa chữa, bảo trì máy lạnh, máy giặt và điện nước gia đình tại thị trấn Phong Điền, Mỹ Khánh.',
  },
  'Vĩnh Thạnh': {
    tier: 'outer',
    eta: 'Hẹn lịch linh hoạt',
    note: 'Đặt lịch trước để Minh Nhật điều phối kỹ thuật viên và chuẩn bị đầy đủ vật tư phù hợp thiết bị.',
  },
  'Cờ Đỏ': {
    tier: 'outer',
    eta: 'Hẹn lịch linh hoạt',
    note: 'Nhận lịch hẹn trước để thợ sắp xếp tuyến đến kiểm tra, báo giá rõ ràng và bảo hành tận nhà.',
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
  const { openModal } = useConsultationModal();
  const prefersReducedMotion = useMotionBudget() === 'reduced';
  const titleId = useId();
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
      <button
        key={name}
        type="button"
        aria-pressed={isActive}
        className={`${styles.chip} ${isActive ? styles.chipActive : ''}`}
        onClick={() => setSelectedArea(name)}
        onPointerEnter={(event) => handleHoverSelect(name, event)}
        onFocus={() => setSelectedArea(name)}
      >
        <MapPin size={14} strokeWidth={2.2} aria-hidden="true" />
        <span>{name}</span>
      </button>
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
        <div className={styles.card}>
          {/* Left Column: Heading, Grouped Chips, Selected District Action Card */}
          <div className={styles.leftCol}>
            <div>
              <div className={styles.eyebrow}>
                <MapPin size={14} strokeWidth={2.3} aria-hidden="true" />
                <span>Phủ sóng 8 quận, huyện Cần Thơ</span>
              </div>

              <h2 id={titleId} className={styles.heading}>
                Nhận sửa tại nhà ở Cần Thơ
              </h2>
              <span className={styles.accentBar} aria-hidden="true" />
              <p className={styles.description}>
                Chọn khu vực của bạn để xem thông tin hỗ trợ hoặc hẹn lịch thợ đến kiểm tra tại nhà.
              </p>

              <div className={styles.chipGroups} role="group" aria-label="Chọn khu vực phục vụ">
                <div>
                  <p className={styles.groupLabel}>Khu vực trung tâm · Hỗ trợ nhanh</p>
                  <div className={styles.chipRow}>{coreAreas.map(renderChip)}</div>
                </div>

                <div>
                  <p className={styles.groupLabel}>Khu vực mở rộng &amp; lân cận</p>
                  <div className={styles.chipRow}>
                    {outerAreas.map(renderChip)}
                    <button
                      type="button"
                      className={`${styles.chip} ${styles.chipNearby}`}
                      onClick={() =>
                        openModal({
                          initialNote: 'Khu vực lân cận TP. Cần Thơ — cần tư vấn dịch vụ: ',
                        })
                      }
                    >
                      <span>+ Lân cận</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Selected District Action Card */}
            <motion.div
              key={selectedArea}
              initial={prefersReducedMotion ? false : { opacity: 0.72, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className={styles.selectedCard}
              aria-live="polite"
            >
              {activePhoto && (
                <div className={styles.thumbWrap}>
                  <Image
                    src={activePhoto.src}
                    alt={`${activePhoto.landmark} – ${activePhoto.area}, Cần Thơ`}
                    fill
                    sizes="(max-width: 680px) 84px, 110px"
                    className={styles.thumbImg}
                  />
                  <span className={styles.thumbCaption}>{activePhoto.landmark}</span>
                </div>
              )}

              <div className={styles.selectedInfo}>
                <div className={styles.selectedHeader}>
                  <h3 className={styles.selectedTitle}>
                    <span className={styles.selectedDot} aria-hidden="true" />
                    <span>Khu vực {selectedArea}</span>
                  </h3>
                  <span className={styles.selectedBadge}>{activeMeta.eta}</span>
                </div>
                <p className={styles.selectedNote}>{activeMeta.note}</p>
              </div>

              <div className={styles.selectedFooter}>
                <button
                  type="button"
                  className={styles.ctaBtn}
                  onClick={() =>
                    openModal({
                      initialNote: `Khu vực ${selectedArea} — cần tư vấn: `,
                    })
                  }
                >
                  <span>Nhận tư vấn tại {selectedArea}</span>
                  <ArrowRight size={15} strokeWidth={2.4} aria-hidden="true" />
                </button>
              </div>
            </motion.div>
          </div>

          {/* Right Column: Interactive Light Cartographic Map */}
          <div className={styles.rightCol}>
            <div className={styles.mapTop}>
              <span className={styles.mapTitle}>Bản đồ khu vực phục vụ Cần Thơ</span>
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
                  <linearGradient
                    id={`${svgPrefix}-active`}
                    x1="0%"
                    y1="0%"
                    x2="100%"
                    y2="100%"
                  >
                    <stop offset="0%" stopColor="#ffa513" />
                    <stop offset="52%" stopColor="#fb485e" />
                    <stop offset="100%" stopColor="#b70979" />
                  </linearGradient>
                  <filter id={`${svgPrefix}-glow`} x="-20%" y="-20%" width="140%" height="140%">
                    <feDropShadow
                      dx="0"
                      dy="4"
                      stdDeviation="5.5"
                      floodColor="#b70979"
                      floodOpacity="0.28"
                    />
                  </filter>
                  <filter id={`${svgPrefix}-pill`} x="-15%" y="-15%" width="130%" height="145%">
                    <feDropShadow
                      dx="0"
                      dy="2"
                      stdDeviation="2.8"
                      floodColor="#0b2442"
                      floodOpacity="0.1"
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
                    const fill = isActive
                      ? `url(#${svgPrefix}-active)`
                      : isCore
                        ? '#d6e3f7'
                        : '#e7eef9';
                    return (
                      <path
                        key={region.shapeId}
                        d={region.path}
                        fill={fill}
                        stroke={isActive ? '#b70979' : '#ffffff'}
                        strokeWidth={isActive ? 2 : 1.45}
                        filter={isActive ? `url(#${svgPrefix}-glow)` : undefined}
                        className={styles.mapRegion}
                        onClick={() => setSelectedArea(region.name)}
                        onPointerEnter={(event) => handleHoverSelect(region.name, event)}
                      />
                    );
                  })}
                </g>

                {/* Interactive Pins & Non-Overlapping Pill Labels */}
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
                            stroke={isActive ? '#d60072' : 'rgba(11, 36, 66, 0.25)'}
                            strokeWidth={isActive ? 1.8 : 1.15}
                            strokeDasharray={isActive ? undefined : '3 3'}
                            fill="none"
                          />
                        )}

                        {isActive && (
                          <>
                            <circle
                              cx={x}
                              cy={y - 6}
                              r="17"
                              fill="rgba(251, 72, 94, 0.16)"
                              aria-hidden="true"
                            />
                            <circle
                              className={styles.pinPulse}
                              cx={x}
                              cy={y - 6}
                              r="11"
                              fill="none"
                              stroke="#fb485e"
                              strokeWidth="2"
                              aria-hidden="true"
                            />
                          </>
                        )}

                        <g transform={`translate(${x} ${y})`}>
                          <path
                            d="M0 0C-3.2-4.2-8-8-8-13a8 8 0 1 1 16 0C8-8 3.2-4.2 0 0Z"
                            fill={isActive ? '#ffa513' : '#fb485e'}
                            stroke="#ffffff"
                            strokeWidth="1.5"
                          />
                          <circle cy="-13" r="3" fill="#ffffff" />
                        </g>

                        <g filter={`url(#${svgPrefix}-pill)`}>
                          <rect
                            x={px}
                            y={py}
                            width={pillW}
                            height={pillH}
                            rx="13"
                            className={styles.mapPill}
                            fill={isActive ? '#0b2442' : 'rgba(255, 255, 255, 0.96)'}
                            stroke={isActive ? '#0b2442' : '#dce3f0'}
                            strokeWidth={isActive ? 1.4 : 1}
                          />
                          <text
                            x={px + pillW / 2}
                            y={py + 16.5}
                            textAnchor="middle"
                            fill={isActive ? '#ffffff' : '#0b2442'}
                            fontSize="11.8"
                            fontWeight={isActive ? '800' : '700'}
                          >
                            {region.name}
                          </text>
                        </g>
                      </g>
                    );
                  })}
              </svg>
            </div>

            <div className={styles.mapFooter}>
              <strong>Phục vụ {siteContent.workHours} mỗi ngày</strong>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
