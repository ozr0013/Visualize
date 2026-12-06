// Planted fault for the subject-chrome check.
// The graphite block fills the hero frame, so its bottom sits behind the
// subtitle bar and the bottom dock. check-studio.mjs must fail this page.
// A floor shadow and a mist tail are present and must not be what the check measures.
import {
  baseMount,
  boxPlate,
  createStudioStage,
  mistCone,
} from "../../../src/studio/engine-a.ts";

const CAMERA_PRESETS = {
  hero: { position: [0, 0, 12], target: [0, 0, 0], zoom: 1 },
  compare: { position: [0, 0, 12], target: [0, 0, 0], zoom: 1 },
};

export function mount(canvas, ctx = {}) {
  const stage = createStudioStage(canvas, {
    theme: ctx.theme === "dark" ? "dark" : "light",
    frustumSize: 6,
    cameraPresets: CAMERA_PRESETS,
    initialCamera: "hero",
    pixelRatioCap: 1,
  });

  // Not registered: the shadow plane must not enlarge the subject box.
  stage.root.add(baseMount({ y: -3.2, radius: 5 }));

  const block = boxPlate({
    w: 4.2,
    h: 5.7,
    d: 1.6,
    tone: "graphite",
  });
  block.name = "occlusion_block";
  stage.registerPart("block", block, { anchor: [0, 0, 0.85], accent: "orange" });

  // Registered, but a distant tail: getSubjectBounds must ignore it.
  const mist = mistCone({
    origin: [0, -1.2, 0],
    length: 6,
    startRadius: 0.05,
    endRadius: 1.4,
    count: 12,
    color: "orange",
    speed: 0.4,
    dropletRadius: 0.03,
    opacity: 0.5,
  });
  stage.registerPart("mist_tail", mist.group, { anchor: [0, -3, 0], accent: "orange" });

  return {
    engineKind: "A",
    getRegisteredIds() {
      return stage.getRegisteredIds();
    },
    getCameraPresets() {
      return stage.getCameraPresets();
    },
    setFocus(ids, accents) {
      stage.setFocus(ids ?? null, accents || undefined);
    },
    setReveal(ids) {
      stage.setReveal(ids ?? null);
    },
    setCamera(preset, zoom) {
      stage.goToCamera(preset || "hero", zoom);
    },
    resetCamera() {
      stage.resetCamera();
    },
    setTheme(theme) {
      stage.setTheme(theme === "dark" ? "dark" : "light");
    },
    resize() {
      stage.resize();
    },
    getCalloutPos(targetId) {
      return stage.projectAnchor(targetId);
    },
    getSubjectBounds() {
      return stage.getSubjectBounds();
    },
    getCameraZoom() {
      return stage.getCameraZoom();
    },
    isCameraSettled() {
      return stage.isCameraSettled();
    },
    finishCamera() {
      stage.finishCamera();
    },
    update(dt) {
      const safeDt = Number.isFinite(dt) ? Math.max(0, Math.min(dt, 0.1)) : 0.016;
      stage.render(safeDt);
    },
  };
}

globalThis.STUDIO_SCENE = { mount };
