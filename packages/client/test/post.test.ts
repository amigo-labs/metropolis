// The bloom frame (render/post.ts): the scene goes through the composer into
// a target of its own, which the canvas' antialiasing does not reach.

import { describe, expect, test } from "bun:test";
import * as THREE from "three";
import { createPost } from "../src/render/post";

/** Just enough renderer for the composer, recording where the scene is drawn. */
function recordingRenderer(scene: THREE.Scene) {
  let current: THREE.WebGLRenderTarget | null = null;
  const sceneTargets: (THREE.WebGLRenderTarget | null)[] = [];
  const renderer = {
    autoClear: true,
    getSize: (v: THREE.Vector2) => v.set(320, 180),
    getPixelRatio: () => 1,
    getRenderTarget: () => current,
    setRenderTarget: (t: THREE.WebGLRenderTarget | null) => {
      current = t;
    },
    getClearColor: (c: THREE.Color) => c,
    getClearAlpha: () => 1,
    setClearColor: () => {},
    clear: () => {},
    render: (what: THREE.Object3D) => {
      if (what === scene) sceneTargets.push(current);
    },
  };
  return { renderer: renderer as unknown as THREE.WebGLRenderer, sceneTargets };
}

describe("bloom frame", () => {
  test("the scene is drawn antialiased, as without bloom", () => {
    const scene = new THREE.Scene();
    const { renderer, sceneTargets } = recordingRenderer(scene);
    const post = createPost(renderer, scene);
    post.render(new THREE.PerspectiveCamera());
    post.setSize(640, 360, 2);
    post.render(new THREE.PerspectiveCamera());
    expect(sceneTargets.length).toBe(2);
    for (const target of sceneTargets) expect(target?.samples).toBe(4);
    post.dispose();
  });
});
