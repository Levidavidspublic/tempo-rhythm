// Both GPU backends sample the same composited face with the same triangle grid.
// A surface owns its buffers. Never retain the previous character's textures.
const cells = 20;
function grid() {
  const vertices = new Float32Array(cells * cells * 6 * 4);
  let i = 0;
  for (let y = 0; y < cells; y++)
    for (let x = 0; x < cells; x++) {
      for (const [a, b] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [0, 1],
        [1, 0],
        [1, 1],
      ]) {
        vertices[i + 2] = (x + a) / cells;
        vertices[i + 3] = (y + b) / cells;
        i += 4;
      }
    }
  return vertices;
}

// Incommensurate phases vary the pace without changing the limits of the pose.
export function idleMotion(phase: number) {
  return Math.sin(phase + 0.75 * Math.sin(phase / Math.sqrt(3)));
}

// Keep the outer paper rigid. The squared falloff has zero slope at the
// perimeter of each ellipse, including where the shoulders meet the frame.
function bend(vertices: Float32Array, t: number, mouth: number, lean: number) {
  const turn = idleMotion(t * 0.79) * 0.009;
  const follow = idleMotion(t * 0.79 - 0.42) * 0.004;
  const breath = idleMotion(t * 1.32 - 0.36) * 0.006;
  const nod = lean * (1 - Math.cos(t * 2.4)) * 0.006;
  for (let i = 0; i < vertices.length; i += 4) {
    const x = vertices[i + 2] * 2 - 1,
      y = vertices[i + 3];
    const head = Math.max(0, 1 - (x / 0.46) ** 2 - ((y - mouth + 0.075) / 0.27) ** 2) ** 2;
    const shoulders = Math.max(0, 1 - (x / 0.8) ** 2 - ((y - 0.72) / 0.2) ** 2) ** 2;
    vertices[i] = x + head * turn + shoulders * follow;
    vertices[i + 1] = 1 - 2 * y + head * (turn * x - nod) + shoulders * breath;
  }
}

// Minimal WebGPU surface for browsers whose DOM types predate WebGPU.
type Device = {
  createShaderModule(spec: object): unknown;
  createRenderPipeline(spec: object): { getBindGroupLayout(index: number): unknown };
  createBindGroup(spec: object): unknown;
  createSampler(spec: object): unknown;
  createTexture(spec: object): { createView(): unknown };
  createBuffer(spec: object): unknown;
  createCommandEncoder(): {
    beginRenderPass(spec: object): {
      setPipeline(pipeline: unknown): void;
      setBindGroup(index: number, group: unknown): void;
      setVertexBuffer(index: number, buffer: unknown): void;
      draw(count: number): void;
      end(): void;
    };
    finish(): unknown;
  };
  queue: {
    copyExternalImageToTexture(source: object, target: object, size: number[]): void;
    writeBuffer(buffer: unknown, offset: number, data: Float32Array): void;
    submit(commands: unknown[]): void;
  };
  lost: Promise<unknown>;
  destroy(): void;
};
type GPU = {
  requestAdapter(): Promise<{ requestDevice(): Promise<Device> } | null>;
  getPreferredCanvasFormat(): string;
};
type Surface = {
  configure(options: object): void;
  getCurrentTexture(): { createView(): unknown };
};

function webGPU(canvas: HTMLCanvasElement, source: HTMLCanvasElement, device: Device, format: string) {
  const ctx = canvas.getContext("webgpu") as unknown as Surface | null;
  if (!ctx) throw Error("No GPU surface");
  ctx.configure({ device, format, alphaMode: "premultiplied" });
  const vertices = grid();
  const module = device.createShaderModule({
    code: `
    struct Point { @builtin(position) pos: vec4f, @location(0) uv: vec2f }
    @vertex fn vs(@location(0) v: vec4f) -> Point {
      return Point(vec4f(v.xy, 0, 1), v.zw);
    }
    @group(0) @binding(0) var picture: texture_2d<f32>;
    @group(0) @binding(1) var linearSampler: sampler;
    @fragment fn fs(p: Point) -> @location(0) vec4f {
      return textureSample(picture, linearSampler, p.uv);
    }`,
  });
  const pipeline = device.createRenderPipeline({
    layout: "auto",
    vertex: {
      module,
      entryPoint: "vs",
      buffers: [{ arrayStride: 16, attributes: [{ shaderLocation: 0, offset: 0, format: "float32x4" }] }],
    },
    fragment: { module, entryPoint: "fs", targets: [{ format }] },
  });
  const size = [source.width, source.height];
  // COPY_DST | TEXTURE_BINDING | RENDER_ATTACHMENT
  const texture = device.createTexture({ size, format: "rgba8unorm", usage: 22 });
  const buffer = device.createBuffer({ size: vertices.byteLength, usage: 40 }); // COPY_DST | VERTEX
  const group = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: texture.createView() },
      { binding: 1, resource: device.createSampler({ minFilter: "linear", magFilter: "linear" }) },
    ],
  });
  return {
    canvas,
    kind: "WebGPU",
    present(t = 0, mouth = 0.5, lean = 0) {
      bend(vertices, t, mouth, lean);
      device.queue.writeBuffer(buffer, 0, vertices);
      device.queue.copyExternalImageToTexture({ source }, { texture, premultipliedAlpha: true }, size);
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: ctx.getCurrentTexture().createView(),
            loadOp: "clear",
            storeOp: "store",
            clearValue: [0, 0, 0, 0],
          },
        ],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, group);
      pass.setVertexBuffer(0, buffer);
      pass.draw(vertices.length / 4);
      pass.end();
      device.queue.submit([encoder.finish()]);
    },
  };
}

export async function compositor(source: HTMLCanvasElement, signal: AbortSignal, onLoss: () => void) {
  const target = () => source.cloneNode(false) as HTMLCanvasElement;
  const gpu = (navigator as Navigator & { gpu?: GPU }).gpu;
  if (gpu) {
    let device: Device | undefined;
    try {
      const adapter = await gpu.requestAdapter();
      if (adapter && !signal.aborted) {
        device = await adapter.requestDevice();
        if (signal.aborted) return device.destroy();
        const surface = webGPU(target(), source, device, gpu.getPreferredCanvasFormat());
        void device.lost.then(() => {
          if (!signal.aborted) onLoss();
        });
        signal.addEventListener("abort", () => device?.destroy(), { once: true });
        return surface;
      }
    } catch {
      device?.destroy();
    }
  }
  if (signal.aborted) return;
  const canvas = target();
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: false });
  if (!gl) return;
  const program = gl.createProgram();
  if (!program) return;
  for (const [type, code] of [
    [
      gl.VERTEX_SHADER,
      "attribute vec4 point; varying vec2 uv; void main(){gl_Position=vec4(point.xy,0.,1.);uv=point.zw;}",
    ],
    [
      gl.FRAGMENT_SHADER,
      "precision highp float; varying vec2 uv; uniform sampler2D pic; void main(){gl_FragColor=texture2D(pic,uv);}",
    ],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return;
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.bindAttribLocation(program, 0, "point");
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  // Biome reads a direct useProgram call as a React hook.
  gl.useProgram.call(gl, program);
  const buffer = gl.createBuffer(),
    texture = gl.createTexture(),
    vertices = grid();
  signal.addEventListener(
    "abort",
    () => {
      gl.deleteBuffer(buffer);
      gl.deleteTexture(texture);
      gl.deleteProgram(program);
    },
    { once: true },
  );
  canvas.addEventListener("webglcontextlost", onLoss, { signal });
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  gl.enableVertexAttribArray(0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, source.width, source.height);
  return {
    canvas,
    kind: "WebGL2",
    present(t = 0, mouth = 0.5, lean = 0) {
      bend(vertices, t, mouth, lean);
      gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 4);
    },
  };
}
