'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Droplet,
  Globe,
  Grid2X2,
  Refrigerator,
  RotateCcw,
  WashingMachine,
  Wrench,
} from 'lucide-react';
import {
  AcUnitIcon,
  PlumbingIcon,
} from '@/components/home-mockup/appliance-icons';
import type { HomeScene, SceneFocus, SceneMode } from './scene';
import { prefetchHome3dModel, prefetchHome3dSceneModule, warmHome3dAssets } from './prefetch';
import { siteContent } from '@/lib/content/site-content';
import styles from './home-three-scene.module.css';

// HomeThreeScene is only mounted on the homepage; kick off chunk + GLB fetch in parallel with hydration.
warmHome3dAssets();

const equipmentFocus: Record<string, SceneFocus> = {
  'may-lanh': 'ac',
  'may-giat': 'washer',
  'tu-lanh': 'fridge',
};
const modes = [
  { mode: 'overview', label: 'Tổng quan', Icon: Globe },
  { mode: 'repair', label: 'Sửa máy lạnh', Icon: Wrench },
  { mode: 'install', label: 'Lắp đặt máy lạnh', Icon: AcUnitIcon },
  { mode: 'clean', label: 'Vệ sinh máy lạnh', Icon: Droplet },
  { mode: 'washer-repair', label: 'Sửa máy giặt', Icon: WashingMachine },
  { mode: 'washer-clean', label: 'Vệ sinh máy giặt', Icon: WashingMachine },
  { mode: 'fridge-repair', label: 'Sửa tủ lạnh', Icon: Refrigerator },
] as const;
const pins = [
  { focus: 'ac', label: 'Máy lạnh', detail: 'Sửa chữa • Lắp đặt • Vệ sinh', Icon: AcUnitIcon },
  { focus: 'washer', label: 'Máy giặt', detail: 'Sửa chữa • Vệ sinh', Icon: WashingMachine },
  { focus: 'fridge', label: 'Tủ lạnh', detail: 'Sửa chữa • Nạp gas', Icon: Refrigerator },
] as const;

const serviceDetails = {
  'sua-may-lanh': { title: 'Sửa chữa máy lạnh', description: 'Không lạnh, chảy nước, máy kêu hoặc báo lỗi.' },
  've-sinh-may-lanh': { title: 'Vệ sinh máy lạnh', description: 'Làm sạch thiết bị, loại bỏ bụi bẩn và mùi khó chịu.' },
  'lap-dat-may-lanh': { title: 'Lắp đặt máy lạnh', description: 'Tư vấn vị trí và phương án lắp đặt phù hợp.' },
  'sua-may-giat': { title: 'Sửa chữa máy giặt', description: 'Không cấp nước, không vắt, rung hoặc báo lỗi.' },
  've-sinh-may-giat': { title: 'Vệ sinh máy giặt', description: 'Làm sạch lồng giặt, cặn bẩn và mùi khó chịu.' },
  'sua-tu-lanh': { title: 'Sửa chữa tủ lạnh', description: 'Kém lạnh, đóng tuyết, rò nước hoặc máy kêu.' },
  'sua-dien-nuoc': { title: 'Sửa chữa điện nước', description: 'Kiểm tra hệ thống điện, đường nước và thiết bị.' },
  'sua-lap-may-nuoc-uong-nong-lanh': { title: 'Máy nước uống nóng lạnh', description: 'Kiểm tra, sửa chữa và vệ sinh thiết bị.' },
  'sua-lap-may-nuoc-nong-lanh-tam': { title: 'Máy nước nóng', description: 'Tư vấn sửa chữa và lắp đặt máy nước nóng.' },
} as const;
type ServiceSlug = keyof typeof serviceDetails;
const modeServices: Partial<Record<SceneMode, ServiceSlug>> = {
  repair: 'sua-may-lanh', clean: 've-sinh-may-lanh', install: 'lap-dat-may-lanh',
  'washer-repair': 'sua-may-giat', 'washer-clean': 've-sinh-may-giat', 'fridge-repair': 'sua-tu-lanh',
};

type SceneElement = HTMLDivElement & { hero3d?: HomeScene };

export function HomeThreeScene({
  selection,
  onEquipmentChange,
}: {
  selection: { id: string; focusScene: boolean };
  onEquipmentChange: (id: string) => void;
}) {
  const root = useRef<SceneElement>(null);
  const scene = useRef<HomeScene | null>(null);
  const selected = useRef(selection);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retry, setRetry] = useState(0);
  const requestedMode = useRef<SceneMode>('overview');
  const [serviceSlug, setServiceSlug] = useState<ServiceSlug>('sua-may-lanh');
  const service = serviceDetails[serviceSlug];
  const handleEquipmentChange = useCallback((id: string) => {
    const defaultServices: Record<string, ServiceSlug> = {
      'may-lanh': 'sua-may-lanh', 'may-giat': 'sua-may-giat', 'tu-lanh': 'sua-tu-lanh',
    };
    const fallback = defaultServices[id];
    const pendingService = modeServices[requestedMode.current];
    if (pendingService && !pendingService.includes(id)) requestedMode.current = 'overview';
    if (fallback) setServiceSlug((previous) => previous.includes(id) ? previous : fallback);
    onEquipmentChange(id);
  }, [onEquipmentChange]);

  useEffect(() => {
    selected.current = selection;
    const selectedEquipment = selection.id;
    const api = scene.current;
    if (api && selection.focusScene) {
      api.focus(equipmentFocus[selectedEquipment] ?? 'overview');
    }
  }, [selection]);

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const controller = new AbortController();
    const initialSelection = selected.current;
    setState('loading');
    const modelBufferPromise = prefetchHome3dModel();
    prefetchHome3dSceneModule()
      .then(({ mountHomeScene }) => {
        if (controller.signal.aborted) return;
        return mountHomeScene(element, {
          signal: controller.signal,
          onEquipmentChange: handleEquipmentChange,
          modelBufferPromise,
        });
      })
      .then((api) => {
        if (!api) return;
        if (controller.signal.aborted) {
          api.dispose();
          return;
        }
        scene.current = api;
        element.hero3d = api;
        if (selected.current !== initialSelection || selected.current.id !== 'may-lanh')
          api.focus(equipmentFocus[selected.current.id] ?? 'overview');
        if (requestedMode.current !== 'overview') api.setMode(requestedMode.current);
        setState('ready');
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          console.error('Unable to initialize the home 3D scene', error);
          setState('error');
        }
      });
    return () => {
      controller.abort();
      scene.current = null;
      delete element.hero3d;
    };
  }, [handleEquipmentChange, retry]);

  const selectMode = (mode: SceneMode) => {
    requestedMode.current = mode;
    const slug = modeServices[mode];
    if (slug) setServiceSlug(slug);
    scene.current?.setMode(mode);
  };

  const selectOtherService = (slug: ServiceSlug) => {
    requestedMode.current = 'overview';
    scene.current?.setMode('overview');
    setServiceSlug(slug);
  };

  return (
    <div
      ref={root}
      className={styles.stage}
      data-home-three-scene
      data-state={state}
      data-scene-resettable="false"
    >
      <div className="heroCanvasSlot">
        {state !== 'ready' && (
          <Image
            quality={92}
            src="/images/home-mockup/hero-mockup-v4.jpg"
            alt="Kỹ thuật viên Minh Nhật bảo dưỡng máy lạnh"
            fill
            priority
            sizes="(max-width: 1023px) 100vw, 860px"
            className="heroFallbackImg"
            style={{ objectFit: 'cover', objectPosition: 'center' }}
          />
        )}
        <div id="hero-canvas-wrap" className="heroCanvasWrap" />
        <button
          type="button"
          className="mobileOverviewBtn"
          aria-pressed={true}
          aria-label="Về góc nhìn tổng quan ban đầu"
          style={{ visibility: state === 'ready' ? 'visible' : 'hidden' }}
          onClick={() => selectMode('overview')}
        >
          <Globe size={13} className="mobileOverviewIconDefault" aria-hidden="true" />
          <RotateCcw size={13} className="mobileOverviewIconReset" aria-hidden="true" />
          <span>Tổng quan</span>
        </button>
        {state !== 'ready' && (
          <div className="webglFallback" role="status">
            {state === 'loading' ? (
              'Đang tải không gian dịch vụ 3D…'
            ) : (
              <>
                <span>Chưa tải được không gian 3D.</span>
                <button type="button" onClick={() => setRetry((value) => value + 1)}>
                  Thử lại
                </button>
              </>
            )}
          </div>
        )}
      </div>
      <div
        className="calloutLayer"
        style={{ visibility: state === 'ready' ? 'visible' : 'hidden' }}
      >
        {pins.map(({ focus, label, detail, Icon }) => (
          <button
            key={focus}
            type="button"
            id={`pin-${focus}`}
            className="calloutPin"
            data-focus={focus}
            data-active="false"
            aria-label={`Xem ${label} trong không gian 3D`}
            onClick={() => {
              scene.current?.focus(focus);
              handleEquipmentChange(
                focus === 'ac' ? 'may-lanh' : focus === 'washer' ? 'may-giat' : 'tu-lanh',
              );
            }}
          >
            <span className="calloutDot" aria-hidden="true">
              <Icon size={12} />
            </span>
            <span className="calloutMeta">
              <strong>{label}</strong>
              <span>{detail}</span>
            </span>
          </button>
        ))}
      </div>
      <div className="stageDock" role="group" aria-label="Chế độ dịch vụ 3D">
        {modes.map(({ mode, label, Icon }) => (
          <button
            key={mode}
            type="button"
            className="stageDockBtn"
            data-mode={mode}
            aria-pressed={mode === 'overview'}
            data-service-selected={modeServices[mode] === serviceSlug}
            onClick={() => selectMode(mode)}
          >
            <Icon size={13} aria-hidden="true" />
            {label}
          </button>
        ))}
        <button
          type="button"
          className="stageDockBtn mobileWaterService"
          aria-pressed={serviceSlug === 'sua-dien-nuoc'}
          onClick={() => selectOtherService('sua-dien-nuoc')}
        >
          <PlumbingIcon size={13} />Điện nước
        </button>
        <Link href="/services" className="stageDockBtn mobileOtherServices">
          <Grid2X2 size={13} aria-hidden="true" />Dịch vụ khác
        </Link>
        <Link
          href="/services"
          className="stageDockBtn stageDockBtnAll"
        >
          <Grid2X2 size={13} aria-hidden="true" />
          Xem tất cả
        </Link>
      </div>
      <div className="mobileServiceSummary" aria-live="polite">
        <div className="mobileServiceHeader">
          <div>
            <p className="mobileServiceEyebrow">Dịch vụ đang chọn</p>
            <h2>{service.title}</h2>
          </div>
          <Link href={`/services/${serviceSlug}`} className="mobileServiceDetailLink">
            Chi tiết →
          </Link>
        </div>
        <p className="mobileServiceDescription">{service.description}</p>
        <div className="mobileServiceActions">
          <Link href={`/contact?service=${serviceSlug}#tu-van`}>Tư vấn dịch vụ này →</Link>
        </div>
      </div>
      <div className="mobileServicePromises">
        <span>✓ Báo giá trước khi làm</span><span>✓ Bảo hành rõ ràng</span>
      </div>
      <a className="mobileFallbackPhone" href={siteContent.phoneHref} hidden={state !== 'error'}>
        Gọi {siteContent.phoneDisplay}
      </a>
    </div>
  );
}
