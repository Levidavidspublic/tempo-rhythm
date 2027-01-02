// The living figure: three.js (MIT) and @pixiv/three-vrm (MIT). Loaded only when the figure is shown.
// Plain JavaScript, because three brings no types of its own. Everything else talks to it through createStage().
import { AmbientLight, DirectionalLight, MathUtils, Object3D, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { VRMLoaderPlugin, VRMUtils } from "@pixiv/three-vrm";

// smile, lips, turn, nod, tilt, chest, and how far the eyes wander up. Radians for the joints.
const moods = {
  calm: { smile: 0.6, small: 0, turn: 0, nod: 0, tilt: 0, chest: 0, up: 0 },
  glad: { smile: 0.95, small: 0, turn: 0, nod: -0.03, tilt: 0.07, chest: -0.03, up: 0 },
  thinking: { smile: 0.1, small: 0.22, turn: 0.22, nod: -0.1, tilt: 0.1, chest: 0, up: 0.5 },
  listening: { smile: 0.6, small: 0, turn: -0.05, nod: 0.07, tilt: -0.13, chest: 0.06, up: 0 },
  proud: { smile: 1, small: 0, turn: 0, nod: -0.12, tilt: 0, chest: -0.1, up: 0 },
};
const shapes = ["aa", "ih", "ou", "ee", "oh"];

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ url: string, signal: AbortSignal, mouth: () => { level: number, shape: string }, lost: () => void, patient?: boolean }} options
 */
export async function createStage(canvas, { url, signal, mouth, lost, patient = false }) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
  renderer.outputColorSpace = SRGBColorSpace;
  let vrm;
  let frame = 0;
  let ended = false;
  function end() {
    if (ended) return;
    ended = true;
    cancelAnimationFrame(frame);
    document.removeEventListener("visibilitychange", wake);
    canvas.removeEventListener("webglcontextlost", broken);
    if (vrm) VRMUtils.deepDispose(vrm.scene);
    renderer.dispose();
  }
  const broken = () => { end(); lost(); };
  canvas.addEventListener("webglcontextlost", broken);
  signal.addEventListener("abort", end, { once: true });
  try {
    const response = await fetch(url, { signal });
    if (!response.ok) throw Error("figure " + response.status);
    const file = await response.arrayBuffer();
    const loaded = await new GLTFLoader().register((parser) => new VRMLoaderPlugin(parser)).parseAsync(file, "");
    vrm = loaded.userData.vrm;
    signal.throwIfAborted();
  } catch (error) {
    end();
    throw error;
  }
  VRMUtils.removeUnnecessaryVertices(vrm.scene);
  VRMUtils.combineSkeletons(vrm.scene);
  VRMUtils.rotateVRM0(vrm);
  // An older file is turned round to face us, which mirrors two of the three axes of each joint.
  const side = vrm.meta.metaVersion === "0" ? -1 : 1;
  const bend = (name, x, y, z) => vrm.humanoid.getNormalizedBoneNode(name)?.rotation.set(x * side, y, z * side);
  const scene = new Scene();
  const sun = new DirectionalLight(0xfff4e2, Math.PI * 0.92);
  sun.position.set(0.7, 1.5, 2);
  const gaze = new Object3D();
  scene.add(vrm.scene, sun, new AmbientLight(0xdfe9f7, 0.7), gaze);
  vrm.scene.traverse((node) => { node.frustumCulled = false; });
  if (vrm.lookAt) vrm.lookAt.target = gaze;
  const camera = new PerspectiveCamera(22, 1, 0.1, 20);
  vrm.update(0);
  const head = vrm.humanoid.getRawBoneNode("head").getWorldPosition(new Object3D().position).y;

  let mood = "calm", still = false, large = false, last = 0, clock = 0;
  let aim = { x: 0, y: 0, point: false };
  let blinkAt = 1.6, opened = 0;
  const pose = { ...moods.calm, lookX: 0, lookY: 0, left: 0, right: 0, high: 0 };
  function fit() {
    const box = canvas.parentElement?.getBoundingClientRect();
    const width = Math.max(1, Math.round(box?.width || 96)), height = Math.max(1, Math.round(box?.height || 120));
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Near enough to see his lips, in both sizes.
    const tall = large ? 0.62 : 0.47;
    const middle = large ? head - 0.03 : head + 0.015;
    const needed = Math.max(tall, (large ? 0.56 : 0.38) / camera.aspect);
    camera.position.set(0, middle, needed / 2 / Math.tan(MathUtils.degToRad(11)));
    camera.lookAt(0, middle, 0);
    camera.updateProjectionMatrix();
  }
  function draw(step) {
    const want = moods[mood] ?? moods.calm;
    const ease = still ? 1 : 1 - Math.exp(-step * 6);
    for (const key of Object.keys(want)) pose[key] += (want[key] - pose[key]) * ease;
    pose.lookX += (aim.x - pose.lookX) * ease;
    pose.lookY += (aim.y - pose.lookY) * ease;
    pose.left += ((aim.point && aim.x >= 0 ? 1 : 0) - pose.left) * ease;
    pose.right += ((aim.point && aim.x < 0 ? 1 : 0) - pose.right) * ease;
    const t = still ? 0 : clock;
    const breath = Math.sin(t * 1.5), sway = Math.sin(t * 0.55 + 0.6);
    bend("hips", 0, sway * 0.02, 0);
    bend("spine", pose.chest * 0.5 + breath * 0.008, sway * 0.02, sway * 0.008);
    bend("chest", pose.chest * 0.5 + breath * 0.014, 0, 0);
    bend("neck", pose.nod * 0.4 - pose.lookY * 0.12, pose.turn * 0.4 + pose.lookX * 0.18, pose.tilt * 0.4);
    bend("head", pose.nod * 0.6 - pose.lookY * 0.2 + breath * 0.006, pose.turn * 0.6 + pose.lookX * 0.32, pose.tilt * 0.6 + sway * 0.012);
    const lift = MathUtils.clamp(pose.lookY, -0.5, 0.6);
    const down = 1.27 + breath * 0.008;
    bend("leftShoulder", 0, 0, -breath * 0.01);
    bend("rightShoulder", 0, 0, breath * 0.01);
    bend("leftUpperArm", 0, -0.35 * pose.left, MathUtils.lerp(-down, lift, pose.left));
    bend("rightUpperArm", 0, 0.35 * pose.right, MathUtils.lerp(down, -lift, pose.right));
    bend("leftLowerArm", 0, -0.16 * (1 - pose.left), 0);
    bend("rightLowerArm", 0, 0.16 * (1 - pose.right), 0);
    for (const [hand, pointing] of [["left", pose.left], ["right", pose.right]])
      for (const finger of ["Middle", "Ring", "Little"])
        for (const joint of ["Proximal", "Intermediate", "Distal"])
          bend(hand + finger + joint, 0, 0, (hand === "left" ? -1 : 1) * (0.25 + pointing * 1.1));
    gaze.position.set(pose.lookX * 2.2, head + pose.lookY * 1.6 + pose.up * 0.5, 2.4);

    const face = vrm.expressionManager;
    if (face) {
      const sound = mouth();
      opened += (Math.min(1, sound.level ** 0.6 * 1.1) - opened) * (still ? 1 : Math.min(1, step * 22));
      face.setValue("relaxed", pose.smile * (1 - opened * 0.45));
      // A touch of this lifts the brows. Without it he looks stern.
      face.setValue("sad", 0.3);
      for (const shape of shapes) face.setValue(shape, shape === sound.shape ? opened : 0);
      if (!opened) face.setValue("ou", pose.small);
      const shut = still ? 0 : Math.max(0, 1 - Math.abs(t - blinkAt) / 0.085);
      if (t > blinkAt + 0.1) blinkAt = t + 2.2 + Math.random() * 3.4;
      face.setValue("blink", shut);
    }
    vrm.update(still ? 0 : step);
    renderer.render(scene, camera);
  }
  // Counted over whole screens, so a page that is slow because of him is noticed as well.
  let pace = 1, seen = 0, since = 0, turns = 0;
  function weigh(now) {
    if (now - since < 3000) return;
    const each = (now - since) / Math.max(1, turns);
    if (since && seen++ > 0 && each > 90) {
      if (pace < 3) pace += 1;
      else if (!patient) broken();
    }
    since = now;
    turns = 0;
  }
  function tick(now) {
    turns++;
    frame = 0;
    if (ended || document.hidden) { since = 0; return; }
    const gone = (now - last) / 1000;
    if (still) return draw(1);
    // Thirty pictures a second while he talks or is looked at, fifteen in his corner. Less when the device is slow.
    const sound = mouth().level > 0 || opened > 0.02;
    if (gone >= (large || sound ? 1 / 31 : 1 / 16) * pace) {
      weigh(now);
      last = now;
      clock += Math.min(gone, 0.1);
      draw(Math.min(gone, 0.1));
    }
    frame = requestAnimationFrame(tick);
  }
  function wake() {
    if (!frame && !ended && !document.hidden) {
      last = performance.now() - 40;
      frame = requestAnimationFrame(tick);
    }
  }
  document.addEventListener("visibilitychange", wake);
  const watcher = new ResizeObserver(() => { if (!ended) { fit(); wake(); } });
  watcher.observe(canvas.parentElement ?? canvas);
  signal.addEventListener("abort", () => watcher.disconnect(), { once: true });
  fit();
  draw(0.02);
  wake();
  return {
    /** @param {{ mood?: string, still?: boolean, large?: boolean }} next */
    set(next) {
      mood = next.mood ?? mood;
      still = next.still ?? still;
      if (next.large !== undefined && next.large !== large) { large = next.large; fit(); }
      wake();
    },
    /** -1 to 1 from the figure's own middle. `point`: an arm goes up as well. */
    look(x, y, point = false) {
      aim = { x: MathUtils.clamp(x, -1, 1), y: MathUtils.clamp(y * 0.7, -0.3, 0.7), point };
      if (still) wake();
    },
  };
}
