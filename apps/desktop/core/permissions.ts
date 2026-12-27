import { desktopCapturer, dialog, session, type WebContents } from "electron";
export function permissions(
  main: () => WebContents | undefined,
  allowed: (url: string) => boolean
) {
  const ses = session.defaultSession;
  function valid(contents: WebContents | null, url: string) {
    return !!contents && contents === main() && allowed(contents.getURL()) && allowed(url);
  }
  ses.setPermissionRequestHandler((contents, permission, callback, details) => {
    if (!details.isMainFrame || !valid(contents, details.requestingUrl)) return callback(false);
    if (permission === "notifications") return callback(true);
    if (permission === "display-capture") return callback(false); // Source selection is handled separately.
    if (
      permission !== "media" ||
      !("mediaTypes" in details) ||
      details.mediaTypes?.length !== 1 ||
      details.mediaTypes[0] !== "audio"
    )
      return callback(false);
    const frame = contents.mainFrame;
    void dialog
      .showMessageBox({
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
    const frame = request.frame;
    if (
      !frame ||
      frame !== main()?.mainFrame ||
      !allowed(request.securityOrigin) ||
      !request.videoRequested ||
      !request.userGesture
    )
      return callback(null);
    void desktopCapturer
      .getSources({ types: ["screen", "window"], thumbnailSize: { width: 0, height: 0 } })
      .then(async (sources) => {
        if (!sources.length) return callback(null);
        const answer = await dialog.showMessageBox({
          message: "Choose a screen or window to share",
          buttons: ["Not now", ...sources.map((s) => s.name)],
          cancelId: 0,
          defaultId: 0,
        });
        const video = sources[answer.response - 1];
        callback(video && frame === main()?.mainFrame && allowed(frame.url) ? { video } : null);
      })
      .catch(() => callback(null));
  });
}
