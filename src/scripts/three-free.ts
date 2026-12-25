import type { DataTexture, Material, WebGLRenderer } from 'three';

/**
 * Before a renderer goes. three.js shares one small table of light among all
 * renderers, and the table keeps each of them, with its canvas and the page
 * around it, for good. Letting go of the table frees them; a renderer still at
 * work sends it to the card once more.
 */
export function freeLight(renderer: WebGLRenderer, material: Material) {
  const { uniforms } = renderer.properties.get(material) as {
    uniforms?: { dfgLUT?: { value: DataTexture | null } };
  };
  uniforms?.dfgLUT?.value?.dispose();
}
