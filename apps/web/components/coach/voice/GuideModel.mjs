// Standalone proof. Inject three/webgpu, GLTFExporter, GLTFLoader (three 0.180.0)
// and VRMLoaderPlugin (@pixiv/three-vrm 3.4.2). Both packages are MIT.
// No imports in the Coach bundle, no external model or textures.
export async function makeModel(THREE, GLTFExporter, GLTFLoader, VRMLoaderPlugin) {
  const root = new THREE.Scene();
  const names = [];
  function bone(parent, name, x, y) {
    const joint = new THREE.Group();
    joint.name = name;
    joint.position.set(x, y, 0);
    parent.add(joint);
    names.push(name);
    return joint;
  }
  function part(parent, name, color, x, y, z, width, height, depth) {
    const mesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1, 1),
      new THREE.MeshStandardMaterial({ color, flatShading: true }),
    );
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, depth);
    parent.add(mesh);
  }
  const ink = 0x172b51,
    coat = 0x356198,
    skin = 0xd49971,
    brass = 0xf5c158;
  const hips = bone(root, "hips", 0, 1);
  const spine = bone(hips, "spine", 0, 0.18);
  const chest = bone(spine, "chest", 0, 0.23);
  const neck = bone(chest, "neck", 0, 0.17);
  const head = bone(neck, "head", 0, 0.24);
  part(spine, "jacket", coat, 0, 0.08, 0, 0.34, 0.47, 0.23);
  part(neck, "collar", brass, 0, -0.04, 0, 0.27, 0.12, 0.22);
  part(head, "face", skin, 0, 0, 0, 0.26, 0.31, 0.25);
  part(head, "cap", ink, 0, 0.22, 0, 0.3, 0.2, 0.29);
  part(head, "band", coat, 0, 0.14, 0, 0.32, 0.08, 0.29);
  part(head, "mouth", ink, 0, -0.115, 0.227, 0.072, 0.012, 0.018);
  for (const [side, d] of [
    ["left", 1],
    ["right", -1],
  ]) {
    part(head, side + "EyeMark", ink, d * 0.094, 0.018, 0.235, 0.032, 0.036, 0.018);
    const arm = bone(chest, side + "UpperArm", d * 0.28, 0);
    const forearm = bone(arm, side + "LowerArm", d * 0.33, 0);
    const hand = bone(forearm, side + "Hand", d * 0.3, 0);
    part(arm, side + "Sleeve", coat, d * 0.15, 0, 0, 0.25, 0.115, 0.115);
    part(forearm, side + "Cuff", ink, d * 0.14, 0, 0, 0.2, 0.09, 0.09);
    part(hand, side + "Glove", brass, d * 0.03, 0, 0, 0.12, 0.087, 0.07);
    const thigh = bone(hips, side + "UpperLeg", d * 0.14, 0);
    const shin = bone(thigh, side + "LowerLeg", 0, -0.45);
    const foot = bone(shin, side + "Foot", 0, -0.45);
    part(thigh, side + "Trouser", ink, 0, -0.22, 0, 0.14, 0.32, 0.15);
    part(shin, side + "Boot", coat, 0, -0.22, 0, 0.11, 0.29, 0.12);
    part(foot, side + "Sole", ink, 0, 0, 0.04, 0.12, 0.085, 0.2);
  }
  const data = await new GLTFExporter().parseAsync(root, { binary: false, trs: true });
  const humanBones = Object.fromEntries(
    names.map((name) => [name, { node: data.nodes.findIndex((n) => n.name === name) }]),
  );
  data.extensionsUsed = [...(data.extensionsUsed ?? []), "VRMC_vrm"];
  data.extensions = {
    VRMC_vrm: {
      specVersion: "1.0",
      meta: {
        name: "Harbour study",
        version: "1",
        authors: ["Tempo"],
        licenseUrl: "https://vrm.dev/licenses/1.0/",
      },
      humanoid: { humanBones },
    },
  };
  const loader = new GLTFLoader().register((parser) => new VRMLoaderPlugin(parser));
  const {
    userData: { vrm },
  } = await loader.parseAsync(JSON.stringify(data), "");
  root.traverse((node) => {
    node.geometry?.dispose();
    node.material?.dispose();
  });
  const renderer = new THREE.WebGPURenderer({ antialias: true });
  await renderer.init();
  renderer.setSize(480, 480);
  const camera = new THREE.OrthographicCamera(-0.69, 0.69, 0.69, -0.69, 0.1, 10);
  camera.position.set(0, 1.56, 4);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xffffff);
  const light = new THREE.DirectionalLight(0xffefd9, 2.4);
  light.position.set(-2, 3, 4);
  scene.add(vrm.scene, light, new THREE.HemisphereLight(0xffffff, 0x8294aa, 1.8));
  for (const [side, d] of [
    ["left", 1],
    ["right", -1],
  ]) {
    vrm.humanoid.getNormalizedBoneNode(side + "UpperArm").rotation.z = -d * 1.22;
  }
  const skull = vrm.humanoid.getNormalizedBoneNode("head");
  return {
    backend: renderer.backend.isWebGPUBackend ? "WebGPU" : "WebGL2",
    draw(c, guide, state, t, volume) {
      skull.rotation.z = (guide.pose[0] + guide.idle.tilt * Math.sin(t * 1.65)) / 57;
      skull.rotation.x = state === "Listening" ? 0.18 : state === "Thinking" ? -0.14 : 0;
      const blink = state === "Calm" || state === "Glad" || (t + 1) % 4.1 < 0.14;
      for (const side of ["left", "right"])
        vrm.scene.getObjectByName(side + "EyeMark").scale.y = blink ? 0.006 : 0.036;
      vrm.scene.getObjectByName("mouth").scale.y = state === "Speaking" ? 0.012 + 0.052 * volume : 0.012;
      vrm.update(0);
      renderer.render(scene, camera);
      c.drawImage(renderer.domElement, 0, 0, c.canvas.width, c.canvas.height);
    },
    dispose() {
      vrm.scene.traverse((node) => {
        node.geometry?.dispose();
        node.material?.dispose();
      });
      renderer.dispose();
    },
  };
}
