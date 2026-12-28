import { join } from "node:path";
import {
  BaseWindow,
  WebContentsView,
  type BaseWindowConstructorOptions,
  type Rectangle,
  type WebContents,
  type WebPreferences,
} from "electron";
import { popupWinMenu } from "./platform";

const BAR = 36;

export interface ShellWindow {
  webContents: WebContents;
  dialogParent: BaseWindow;
  loadURL(url: string): Promise<void>;
  show(): void;
  hide(): void;
  focus(): void;
  isVisible(): boolean;
  isFocused(): boolean;
  isMinimized(): boolean;
  restore(): void;
  getBounds(): Rectangle;
  isDestroyed(): boolean;
  on(event: "move" | "resize" | "blur" | "minimize" | "hide", listener: () => void): void;
  on(event: "close", listener: (event: { preventDefault(): void }) => void): void;
}

const MENU_PAGE = `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <style>
    html, body { margin: 0; height: 100%; background: Canvas; color: CanvasText; }
    button {
      font: 14px sans-serif;
      margin: 4px 6px;
      padding: 2px 10px;
      background: ButtonFace;
      color: ButtonText;
      border: 1px solid ButtonText;
    }
  </style>
</head>
<body>
  <button type="button" id="tempo">Tempo</button>
</body>
</html>`)}`;

export function createWinWindow(options: {
  width: number;
  height: number;
  x?: number;
  y?: number;
  show: boolean;
  webPreferences: WebPreferences;
}): ShellWindow {
  const frame: BaseWindowConstructorOptions = {
    width: options.width,
    height: options.height,
    show: options.show,
    icon: join(__dirname, "..", "..", "win", "icons", "icon.ico"),
    backgroundColor: "#000000",
  };
  if (options.x !== undefined) frame.x = options.x;
  if (options.y !== undefined) frame.y = options.y;
  const win = new BaseWindow(frame);
  const page = new WebContentsView({ webPreferences: options.webPreferences });
  const bar = new WebContentsView({
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  win.contentView.addChildView(page);
  win.contentView.addChildView(bar);
  const layout = () => {
    const size = win.getContentSize();
    const width = size[0] ?? 0;
    const height = size[1] ?? 0;
    bar.setBounds({ x: 0, y: 0, width, height: BAR });
    page.setBounds({ x: 0, y: BAR, width, height: Math.max(0, height - BAR) });
  };
  layout();
  win.on("resize", layout);
  void bar.webContents.loadURL(MENU_PAGE);
  page.webContents.on("page-title-updated", (_event, title) => {
    if (!win.isDestroyed()) win.setTitle(title);
  });
  const openMenu = () => {
    if (!win.isDestroyed()) popupWinMenu(win, 8, BAR);
  };
  bar.webContents.on("before-mouse-event", (_event, mouse) => {
    if (mouse.type === "mouseDown") openMenu();
  });
  for (const contents of [bar.webContents, page.webContents]) {
    contents.on("before-input-event", (event, input) => {
      if (input.type !== "keyUp") return;
      if (input.key !== "Alt" && input.key !== "F10") return;
      event.preventDefault();
      openMenu();
    });
  }
  return {
    webContents: page.webContents,
    dialogParent: win,
    loadURL: (url) => page.webContents.loadURL(url),
    show: () => win.show(),
    hide: () => win.hide(),
    focus: () => win.focus(),
    isVisible: () => win.isVisible(),
    isFocused: () => win.isFocused(),
    isMinimized: () => win.isMinimized(),
    restore: () => win.restore(),
    getBounds: () => win.getBounds(),
    isDestroyed: () => win.isDestroyed(),
    on: ((event: "move" | "resize" | "blur" | "minimize" | "hide" | "close", listener: (...args: never[]) => void) => {
      win.on(event as "close", listener as never);
    }) as ShellWindow["on"],
  };
}
