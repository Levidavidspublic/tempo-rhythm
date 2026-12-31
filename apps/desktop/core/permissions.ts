import {
  desktopCapturer,
  session,
  type WebContents,
  type DesktopCapturerSource,
  type WebFrameMain,
} from "electron";
export function permissions(
  main: () => WebContents | undefined,
  allowed: (url: string) => boolean,
  ask: (options: Electron.MessageBoxOptions) => Promise<Electron.MessageBoxReturnValue>
) {
  const ses = session.defaultSession;
  function valid(contents: WebContents | null, url: string) {
    return !!contents && contents === main() && allowed(contents.getURL()) && allowed(url);
  }
  // Electron 45 asks permission before dispatching getDisplayMedia to the source handler.
  // Never authorize a default source. One confirmed choice serves one request.
  let selection: { frame: WebFrameMain; video: DesktopCapturerSource; url: string } | undefined;
  let choosing = false;
  async function choose(contents: WebContents) {
    if (choosing || selection) return false;
    choosing = true;
    const frame = contents.mainFrame;
    const url = frame.url;
    const current = () => valid(contents, url) && contents.mainFrame === frame && frame.url === url;
    try {
      const sources = await desktopCapturer.getSources({
        types: ["screen", "window"],
        thumbnailSize: { width: 0, height: 0 },
      });
      if (!sources.length || !current()) return false;
      const choice = await ask({
        message: "Choose a screen or window",
        buttons: ["Cancel", ...sources.map((s) => s.name)],
        cancelId: 0,
        defaultId: 0,
      });
      const video = sources[choice.response - 1];
      if (!video || !current()) return false;
      const confirm = await ask({
        message: "Share this source with Tempo?",
        detail: video.name,
        buttons: ["Cancel", "Share"],
        defaultId: 0,
        cancelId: 0,
      });
      if (confirm.response !== 1 || !current()) return false;
      const selected = { frame, video, url };
      selection = selected;
      setTimeout(() => {
        if (selection === selected) selection = undefined;
      }, 5000).unref();
      return true;
    } finally {
      choosing = false;
    }
  }
  ses.setPermissionRequestHandler((contents, permission, callback, details) => {
    if (!details.isMainFrame || !valid(contents, details.requestingUrl)) return callback(false);
    if (permission === "notifications") return callback(true);
    if (
      !("mediaTypes" in details) ||
      details.mediaTypes?.length !== 1 ||
      (details.securityOrigin && !allowed(details.securityOrigin))
    )
      return callback(false);
    if (permission === "display-capture" && details.mediaTypes[0] === "video") {
      void choose(contents).then(callback, () => callback(false));
      return;
    }
    if (permission !== "media" || details.mediaTypes[0] !== "audio") return callback(false);
    const frame = contents.mainFrame;
    void ask({
      message: "Allow the microphone?",
      buttons: ["Not now", "Allow"],
      cancelId: 0,
      defaultId: 0,
    })
      .then(
        (answer) =>
          callback(
            answer.response === 1 &&
              valid(contents, details.requestingUrl) &&
              contents.mainFrame === frame
          ),
        () => callback(false)
      );
  });
  ses.setPermissionCheckHandler((contents, permission, url, details) => {
    if (!valid(contents, url) || (details.embeddingOrigin && !allowed(details.embeddingOrigin)))
      return false;
    return permission === "notifications" || permission === "display-capture";
  });
  ses.setDisplayMediaRequestHandler((request, callback) => {
    const chosen = selection;
    selection = undefined;
    const frame = request.frame;
    if (
      !chosen ||
      !frame ||
      frame !== chosen.frame ||
      frame !== main()?.mainFrame ||
      frame.url !== chosen.url ||
      !allowed(frame.url) ||
      !allowed(request.securityOrigin) ||
      !request.videoRequested ||
      request.audioRequested ||
      !request.userGesture
    )
      return callback(null);
    callback({ video: chosen.video });
  });
}
