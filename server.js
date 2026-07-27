const express = require("express");
const http = require("http");
const path = require("path");
const { spawn } = require("child_process");
const { WebSocketServer } = require("ws");
const ffmpegPath = require("ffmpeg-static");

const PORT = Number(process.env.PORT) || 9854;
const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/stream" });

app.disable("x-powered-by");
app.use(express.static(path.join(__dirname, "public")));
app.get("/health", (_req, res) => res.json({ ok: true }));

function isAllowedRtmp(value) {
  try {
    const url = new URL(value);
    return url.protocol === "rtmp:" || url.protocol === "rtmps:";
  } catch {
    return false;
  }
}

function safeSend(socket, data) {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(data));
}

wss.on("connection", (socket) => {
  let ffmpeg = null;
  let configured = false;

  const stop = () => {
    if (!ffmpeg) return;
    if (ffmpeg.stdin.writable) ffmpeg.stdin.end();
    const current = ffmpeg;
    setTimeout(() => {
      if (!current.killed) current.kill("SIGKILL");
    }, 2500).unref();
    ffmpeg = null;
    configured = false;
  };

  socket.on("message", (payload, isBinary) => {
    if (!isBinary) {
      try {
        const message = JSON.parse(payload.toString());
        if (message.type === "stop") {
          stop();
          safeSend(socket, { type: "stopped" });
          return;
        }
        if (message.type !== "start" || configured) return;

        const { streamUrl, bitrate = 4500, fps = 30 } = message;
        if (!isAllowedRtmp(streamUrl)) {
          safeSend(socket, { type: "error", message: "Adresse RTMP invalide." });
          return;
        }

        const safeBitrate = Math.min(8000, Math.max(1000, Number(bitrate) || 4500));
        const safeFps = [30, 60].includes(Number(fps)) ? Number(fps) : 30;
        const args = [
          "-hide_banner", "-loglevel", "warning",
          "-fflags", "+genpts",
          "-f", "webm", "-i", "pipe:0",
          "-c:v", "libx264", "-preset", "veryfast", "-tune", "zerolatency",
          "-pix_fmt", "yuv420p", "-r", String(safeFps),
          "-g", String(safeFps * 2),
          "-b:v", `${safeBitrate}k`,
          "-maxrate", `${safeBitrate}k`,
          "-bufsize", `${safeBitrate * 2}k`,
          "-c:a", "aac", "-b:a", "160k", "-ar", "48000",
          "-f", "flv", streamUrl
        ];

        ffmpeg = spawn(ffmpegPath, args, { stdio: ["pipe", "ignore", "pipe"] });
        configured = true;

        ffmpeg.stderr.on("data", (data) => {
          const line = data.toString().trim();
          if (line) console.warn("[FFmpeg]", line.replace(streamUrl, "[RTMP MASQUÉ]"));
        });
        ffmpeg.on("spawn", () => safeSend(socket, { type: "ready" }));
        ffmpeg.on("error", () => safeSend(socket, {
          type: "error",
          message: "Impossible de lancer FFmpeg sur le serveur."
        }));
        ffmpeg.on("close", (code) => {
          if (configured && code) {
            safeSend(socket, {
              type: "error",
              message: "Le live s’est arrêté. Vérifie la clé de stream."
            });
          }
          ffmpeg = null;
          configured = false;
        });
      } catch {
        safeSend(socket, { type: "error", message: "Configuration invalide." });
      }
      return;
    }

    if (ffmpeg?.stdin?.writable) {
      ffmpeg.stdin.write(payload);
    }
  });

  socket.on("close", stop);
  socket.on("error", stop);
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`CraftpickStream lancé sur http://localhost:${PORT}`);
});
