'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
  Droplet,
  Globe,
  Grid2X2,
  Refrigerator,
  RotateCcw,
  WashingMachine,
  Wrench,
  X,
} from 'lucide-react';
import {
  AcUnitIcon,
  PlumbingIcon,
  WaterDispenserIcon,
  WaterHeaterIcon,
} from '@/components/home-mockup/appliance-icons';
import type { HomeScene, SceneFocus, SceneMode } from './scene';
import styles from './home-three-scene.module.css';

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
const otherServices = [
  { slug: 'sua-dien-nuoc', label: 'Điện nước', Icon: PlumbingIcon },
  {
    slug: 'sua-lap-may-nuoc-uong-nong-lanh',
    label: 'Máy nước uống nóng lạnh',
    Icon: WaterDispenserIcon,
  },
  { slug: 'sua-lap-may-nuoc-nong-lanh-tam', label: 'Máy nước nóng', Icon: WaterHeaterIcon },
];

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
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retry, setRetry] = useState(0);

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
    // Only the homepage loads the renderer and its model. Module loading is deferred until hydration.
    import('./scene')
      .then(({ mountHomeScene }) => {
        if (controller.signal.aborted) return;
        return mountHomeScene(element, { signal: controller.signal, onEquipmentChange });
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
  }, [onEquipmentChange, retry]);

  const selectMode = (mode: SceneMode) => {
    scene.current?.setMode(mode);
    dialog.current?.close();
  };

  return (
    <div ref={root} className={styles.stage} data-home-three-scene data-state={state}>
      {state !== 'ready' && (
        <Image
          src="/images/home-mockup/hero-mockup-v4.jpg"
          alt="Kỹ thuật viên Minh Nhật bảo dưỡng máy lạnh"
          fill
          priority
          sizes="100vw"
          style={{ objectFit: 'cover', objectPosition: 'right top' }}
        />
      )}
      <div id="hero-canvas-wrap" className="heroCanvasWrap" />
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
              onEquipmentChange(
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
      <div className="stageTopHint" aria-hidden="true">
        <RotateCcw size={12} />
        <span>Kéo xoay góc nhìn • Bấm trực tiếp thiết bị</span>
      </div>
      <div className="stageDock" role="group" aria-label="Chế độ dịch vụ 3D">
        {modes.map(({ mode, label, Icon }) => (
          <button
            key={mode}
            type="button"
            className="stageDockBtn"
            data-mode={mode}
            aria-pressed={mode === 'overview'}
            disabled={state !== 'ready'}
            onClick={() => selectMode(mode)}
          >
            <Icon size={13} aria-hidden="true" />
            {label}
          </button>
        ))}
        <button
          type="button"
          className="stageDockBtn"
          disabled={state !== 'ready'}
          onClick={() => {
            selectMode('overview');
            onEquipmentChange('may-lanh');
          }}
        >
          <RotateCcw size={13} aria-hidden="true" />
          Mặc định
        </button>
        <button
          type="button"
          className="stageDockBtn stageDockBtnAll"
          onClick={() => dialog.current?.showModal()}
        >
          <Grid2X2 size={13} aria-hidden="true" />
          Xem tất cả
        </button>
      </div>
      <dialog
        ref={dialog}
        className="allServicesModal"
        aria-labelledby="home-scene-services-heading"
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        <div className="allServicesHead">
          <h3 id="home-scene-services-heading">Dịch vụ điện lạnh Minh Nhật</h3>
          <button
            className="allServicesClose"
            type="button"
            aria-label="Đóng danh sách dịch vụ"
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        <div className="allServicesGrid">
          {modes.slice(1).map(({ mode, label, Icon }) => (
            <button
              key={mode}
              type="button"
              className="allServiceItem"
              disabled={state !== 'ready'}
              onClick={() => selectMode(mode)}
            >
              <Icon size={20} aria-hidden="true" />
              <strong>{label}</strong>
            </button>
          ))}
          {otherServices.map(({ slug, label, Icon }) => (
            <Link key={slug} href={`/services/${slug}`} className="allServiceItem">
              <Icon size={20} aria-hidden="true" />
              <strong>{label}</strong>
            </Link>
          ))}
        </div>
      </dialog>
    </div>
  );
}
