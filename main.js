const { app, BrowserWindow, desktopCapturer, ipcMain } = require("electron");
const path = require("path");
const { spawn } = require("child_process");

let mainWindow;
let ffmpegProcess = null;
let streamStartedAt = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 980,
    minHeight: 650,
    backgroundColor: "#090b12",
    title: "CraftpickStream",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile("index.html");
}

function sendStatus(type, message) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("stream-status", { type, message });
  }
}

function getFfmpegPath() {
  const ffmpegPath = require("ffmpeg-static");
  if (app.isPackaged) {
    return ffmpegPath.replace("app.asar", "app.asar.unpacked");
  }
  return ffmpegPath;
}

function validateStreamUrl(value) {
  try {
    const url = new URL(value);
    return ["rtmp:", "rtmps:"].includes(url.protocol);
  } catch {
    return false;
  }
}

ipcMain.handle("get-sources", async () => {
  const sources = await desktopCapturer.getSources({
    types: ["screen", "window"],
    thumbnailSize: { width: 480, height: 270 },
    fetchWindowIcons: true
  });

  return sources.map((source) => ({
    id: source.id,
    name: source.name,
    thumbnail: source.thumbnail.toDataURL()
  }));
});

ipcMain.handle("start-stream", async (_event, config) => {
  if (ffmpegProcess) {
    return { ok: false, error: "Un stream est déjà en cours." };
  }

  const { streamUrl, width, height, fps, bitrate, audioBitrate } = config;
  if (!validateStreamUrl(streamUrl)) {
    return { ok: false, error: "L’adresse RTMP est invalide." };
  }

  const args = [
    "-hide_banner",
    "-loglevel", "warning",
    "-fflags", "+genpts",
    "-f", "webm",
    "-i", "pipe:0",
    "-c:v", "libx264",
    "-preset", "veryfast",
    "-tune", "zerolatency",
    "-pix_fmt", "yuv420p",
    "-r", String(fps),
    "-g", String(fps * 2),
    "-b:v", `${bitrate}k`,
    "-maxrate", `${bitrate}k`,
    "-bufsize", `${bitrate * 2}k`,
    "-s", `${width}x${height}`,
    "-c:a", "aac",
    "-b:a", `${audioBitrate}k`,
    "-ar", "48000",
    "-f", "flv",
    streamUrl
  ];

  try {
    ffmpegProcess = spawn(getFfmpegPath(), args, {
      windowsHide: true,
      stdio: ["pipe", "ignore", "pipe"]
    });
    streamStartedAt = Date.now();

    ffmpegProcess.stderr.on("data", (data) => {
      const message = data.toString().trim();
      if (message) sendStatus("log", message);
    });

    ffmpegProcess.on("error", (error) => {
      sendStatus("error", `FFmpeg : ${error.message}`);
      ffmpegProcess = null;
      streamStartedAt = null;
    });

    ffmpegProcess.on("close", (code) => {
      if (code !== 0 && code !== null) {
        sendStatus("error", `La diffusion s’est arrêtée (code ${code}). Vérifie la clé et l’adresse RTMP.`);
      } else {
        sendStatus("stopped", "Diffusion arrêtée.");
      }
      ffmpegProcess = null;
      streamStartedAt = null;
    });

    return { ok: true };
  } catch (error) {
    ffmpegProcess = null;
    return { ok: false, error: error.message };
  }
});

ipcMain.on("stream-chunk", (event, chunk) => {
  if (!ffmpegProcess || !ffmpegProcess.stdin.writable) return;

  const buffer = Buffer.from(chunk);
  const canContinue = ffmpegProcess.stdin.write(buffer);
  if (!canContinue) {
    event.sender.send("stream-backpressure", true);
    ffmpegProcess.stdin.once("drain", () => {
      if (!event.sender.isDestroyed()) event.sender.send("stream-backpressure", false);
    });
  }
});

ipcMain.handle("stop-stream", async () => {
  if (!ffmpegProcess) return { ok: true };

  try {
    ffmpegProcess.stdin.end();
    const processToStop = ffmpegProcess;
    setTimeout(() => {
      if (processToStop && !processToStop.killed) processToStop.kill();
    }, 3000);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error.message };
  }
});

ipcMain.handle("stream-info", () => ({
  active: Boolean(ffmpegProcess),
  startedAt: streamStartedAt
}));

app.whenReady().then(createWindow);

app.on("window-all-closed", () => {
  if (ffmpegProcess) ffmpegProcess.kill();
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
