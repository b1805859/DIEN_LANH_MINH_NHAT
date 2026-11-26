export type SceneMode =
  | 'overview'
  | 'repair'
  | 'install'
  | 'clean'
  | 'washer-repair'
  | 'washer-clean'
  | 'fridge-repair';
export type SceneFocus = 'overview' | 'ac' | 'washer' | 'fridge';

export interface HomeScene {
  setMode(mode: SceneMode): void;
  focus(focus: SceneFocus): void;
  renderAt(time: number): void;
  inspectView(position: number[] | null, target: number[] | null): void;
  getTelemetry(): Record<string, unknown>;
  getStats(): {
    memory: { geometries: number; textures: number };
    mode: SceneMode;
    focus: string;
    viewYaw: number;
  };
  dispose(): void;
}

export function mountHomeScene(
  root: HTMLElement,
  options: {
    signal: AbortSignal;
    onEquipmentChange: (id: string) => void;
    modelBufferPromise?: Promise<ArrayBuffer>;
  },
): Promise<HomeScene>;
