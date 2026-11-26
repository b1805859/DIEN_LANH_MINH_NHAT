'use client';

import { HOME_3D_MODEL_URL } from './constants';

let modelBufferPromise: Promise<ArrayBuffer> | null = null;
let sceneModulePromise: Promise<typeof import('./scene')> | null = null;

export function prefetchHome3dModel(): Promise<ArrayBuffer> {
  if (!modelBufferPromise) {
    // Matches <link rel="preload" as="fetch" crossorigin="anonymous"> credentials mode in browsers.
    modelBufferPromise = fetch(HOME_3D_MODEL_URL, {
      mode: 'cors',
      credentials: 'same-origin',
    })
      .then((response) => {
        if (!response.ok) throw new Error('Unable to load the technician model');
        return response.arrayBuffer();
      })
      .catch((error) => {
        modelBufferPromise = null;
        throw error;
      });
  }
  return modelBufferPromise;
}

export function prefetchHome3dSceneModule(): Promise<typeof import('./scene')> {
  if (!sceneModulePromise) {
    sceneModulePromise = import('./scene').catch((error) => {
      sceneModulePromise = null;
      throw error;
    });
  }
  return sceneModulePromise;
}

export function warmHome3dAssets(): void {
  if (typeof window === 'undefined') return;
  prefetchHome3dModel().catch(() => {});
  prefetchHome3dSceneModule().catch(() => {});
}
