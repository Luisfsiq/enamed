import { app, BrowserWindow, dialog, protocol, session } from "electron";
import { mkdirSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { ZodError } from "zod";
import { LocalStore, LocalError } from "./store";

const scheme = "medtrilha";
const home = scheme + "://app";
protocol.registerSchemesAsPrivileged([
  {
    scheme,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);
app.enableSandbox();
app.commandLine.appendSwitch("disable-background-networking");
app.setAppUserModelId("br.medtrilha.desktop");
const mime: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};
const csp =
  "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'none'";

async function respond(request: Request, store: LocalStore): Promise<Response> {
  const { host, pathname } = new URL(request.url);
  const get = request.method === "GET";
  if (host !== "app") return new Response(null, { status: 403 });
  try {
    // Only the packaged renderer can call these operations. No HTTP server.
    if (pathname.startsWith("/api/")) {
      const send = (data: unknown) =>
        Response.json(data, { headers: { "Cache-Control": "no-store" } });
      if (get) {
        if (pathname === "/api/study/cards") return send(store.list());
        if (pathname === "/api/study/program") return send(store.program());
      } else if (
        request.method === "POST" &&
        request.headers.get("content-type") === "application/json"
      ) {
        const body = await request.json();
        if (pathname === "/api/study/cards") return send(store.create(body));
        if (pathname === "/api/study/program") return send(store.apply(body));
        if (pathname === "/api/study/program/queue")
          return send(store.preferences(body));
        const match = /^\/api\/study\/cards\/([a-f0-9-]{36})$/.exec(pathname);
        if (match) return send(store.modify(match[1], body));
      }
      return new Response(null, { status: 404 });
    }
    const asset = /^\/(?:app(?:\/.*)?)?$/.test(pathname)
      ? "/index.html"
      : pathname;
    const type = mime[extname(asset)];
    if (!get || !type || !/^\/(?:media\/)?[a-zA-Z0-9_.-]+$/.test(asset))
      return new Response(null, { status: 404 });
    return new Response(readFileSync(join(__dirname, "web", asset)), {
      headers: {
        "Content-Type": type,
        "Content-Security-Policy": csp,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    if (err instanceof LocalError)
      return Response.json({ message: err.message }, { status: err.status });
    if (err instanceof ZodError || err instanceof SyntaxError)
      return Response.json(
        { message: "Confira os campos e tente novamente." },
        { status: 400 },
      );
    return Response.json(
      {
        message:
          "Não foi possível acessar a agenda local. Confira o espaço disponível.",
      },
      { status: 500 },
    );
  }
}

let win: BrowserWindow | undefined;
let store: LocalStore | undefined;
async function start() {
  const dir = join(app.getPath("userData"), "dados");
  mkdirSync(dir, { recursive: true });
  const db = (store = new LocalStore(join(dir, "medtrilha.db")));
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_wc, _perm, reply) => reply(false));
  ses.setPermissionCheckHandler(() => false);
  ses.webRequest.onBeforeRequest((details, reply) => {
    reply({
      cancel:
        !details.url.startsWith(home + "/") && !details.url.startsWith("data:"),
    });
  });
  protocol.handle(scheme, (request) => respond(request, db));
  win = new BrowserWindow({
    fullscreen: true,
    frame: false,
    width: 1280,
    height: 850,
    minWidth: 720,
    minHeight: 520,
    show: false,
    title: "MedTrilha",
    backgroundColor: "#080e18",
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });
  win.setMenu(null);
  win.webContents.on("before-input-event", (event, input) => {
    if (input.key !== "F11" || input.type !== "keyDown" || !win) return;
    event.preventDefault();
    if (!input.isAutoRepeat) win.setFullScreen(!win.isFullScreen());
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event) => event.preventDefault());
  win.once("ready-to-show", () => win?.show());
  await win.loadURL(home + "/app");
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  app.on("window-all-closed", () => app.quit());
  app.on("will-quit", () => store?.close());
  app
    .whenReady()
    .then(start)
    .catch((err) => {
      console.error(err);
      dialog.showErrorBox(
        "MedTrilha",
        "Não foi possível abrir a agenda. Verifique a instalação e as permissões da pasta de dados. Preserve o arquivo medtrilha.db.",
      );
      app.quit();
    });
}
