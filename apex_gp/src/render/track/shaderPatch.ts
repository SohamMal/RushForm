import type * as THREE from 'three';

type Hook = (sh: THREE.WebGLProgramParametersWithUniforms, r: THREE.WebGLRenderer) => void;

/**
 * Attach a shader patch to a material so that it survives later `onBeforeCompile` assignments.
 * The shadow cascades (CSM, scene.ts) assign their own onBeforeCompile to every lit material once it
 * is in the scene, which would otherwise silently drop the patch. Whatever is assigned later runs
 * first, then `patch`. `key` must be unique per patch (it separates the compiled programs).
 */
export function chainShaderPatch(mat: THREE.Material, key: string, patch: (sh: THREE.WebGLProgramParametersWithUniforms) => void): void {
  let other: Hook | null = null;
  Object.defineProperty(mat, 'onBeforeCompile', {
    configurable: true,
    get: (): Hook => (sh, r) => { other?.(sh, r); patch(sh); },
    set: (f: Hook) => { other = f; },
  });
  mat.customProgramCacheKey = () => key;
}
