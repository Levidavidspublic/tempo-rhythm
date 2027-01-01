import { draw, ink } from "./paint";
import type { Scene } from "./scenes";

function download(file: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
export function page(scene: Scene) {
  const doc = document.implementation.createHTMLDocument(scene.title);
  doc.documentElement.lang = "en";
  const charset = doc.createElement("meta");
  charset.setAttribute("charset", "utf-8");
  doc.head.prepend(charset);
  const meta = doc.createElement("meta");
  meta.name = "viewport";
  meta.content = "width=device-width, initial-scale=1";
  doc.head.append(meta);
  doc.body.style.cssText =
    "font:22px/1.6 system-ui;max-width:620px;margin:auto;padding:20px;color:" + ink;
  const title = doc.createElement("h1");
  title.textContent = scene.title;
  doc.body.append(title);
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 720;
  scene.steps.forEach(({ label, words }, i) => {
    draw(canvas, scene, i, 1);
    const part = doc.createElement("section");
    part.style.breakInside = "avoid";
    const image = doc.createElement("img");
    image.src = canvas.toDataURL();
    image.alt = label;
    image.style.width = "100%";
    const caption = doc.createElement("p");
    caption.dir = "auto";
    caption.textContent = words;
    part.append(image, caption);
    doc.body.append(part);
  });
  const source = doc.createElement("a");
  source.href = scene.url;
  source.textContent = scene.source;
  doc.body.append(source);
  download(
    new Blob(["<!doctype html>", doc.documentElement.outerHTML], {
      type: "text/html;charset=utf-8",
    }),
    scene.move + ".html"
  );
}

// Browser voices are not audio tracks. Burn in the entire transcript, one cue at a time.
export function video(scene: Scene, still: boolean, signal: AbortSignal) {
  if (document.hidden) throw Error("Export tab is hidden");
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 1080;
  const c = canvas.getContext("2d");
  if (!c || !window.MediaRecorder?.isTypeSupported("video/webm") || !canvas.captureStream)
    throw Error("Unavailable");
  const stream = canvas.captureStream(24);
  return new Promise<void>((resolve, reject) => {
    const chunks: Blob[] = [];
    let frame = 0,
      failed = false;
    const hidden = () => {
      if (!document.hidden) return;
      failed = true;
      clean();
      reject(Error("Export tab is hidden"));
    };
    const clean = () => {
      document.removeEventListener("visibilitychange", hidden);
      cancelAnimationFrame(frame);
      for (const track of stream.getTracks()) track.stop();
    };
    try {
      const recorder = new MediaRecorder(stream, { mimeType: "video/webm" });
      const stop = () => {
        cancelAnimationFrame(frame);
        if (recorder.state !== "inactive") recorder.stop();
      };
      signal.addEventListener("abort", stop, { once: true });
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      recorder.onerror = () => {
        failed = true;
        stop();
        clean();
        reject();
      };
      recorder.onstop = () => {
        clean();
        signal.removeEventListener("abort", stop);
        if (!failed && !signal.aborted) {
          if (!chunks.length) return reject();
          download(new Blob(chunks, { type: "video/webm" }), scene.move + ".webm");
        }
        resolve();
      };
      const start = performance.now();
      function tick(now: number) {
        let time = (now - start) / 1000;
        let i = 0;
        while (i < scene.steps.length && time >= scene.steps[i].seconds)
          time -= scene.steps[i++].seconds;
        if (i === scene.steps.length) return stop();
        const step = scene.steps[i];
        draw(canvas, scene, i, still ? 1 : time / step.seconds);
        if (!c) return;
        c.font = "28px system-ui";
        let line = "",
          y = 397;
        for (const word of step.words.split(" ")) {
          if (c.measureText(line + word).width > 548) {
            c.fillText(line, 300, y);
            line = "";
            y += 37;
          }
          line += word + " ";
        }
        c.fillText(line, 300, y);
        frame = requestAnimationFrame(tick);
      }
      document.addEventListener("visibilitychange", hidden);
      recorder.start();
      tick(start);
    } catch (e) {
      clean();
      reject(e);
    }
  });
}
