const els = {
  preview: document.querySelector("#preview"),
  emptyPreview: document.querySelector("#emptyPreview"),
  sourceName: document.querySelector("#sourceName"),
  chooseSource: document.querySelector("#chooseSource"),
  goLive: document.querySelector("#goLive"),
  goLiveText: document.querySelector("#goLiveText"),
  liveBadge: document.querySelector("#liveBadge"),
  errorMessage: document.querySelector("#errorMessage"),
  streamKey: document.querySelector("#streamKey"),
  toggleKey: document.querySelector("#toggleKey"),
  customUrl: document.querySelector("#customUrl"),
  customUrlGroup: document.querySelector("#customUrlGroup"),
  resolution: document.querySelector("#resolution"),
  fps: document.querySelector("#fps"),
  bitrate: document.querySelector("#bitrate"),
  bitrateValue: document.querySelector("#bitrateValue"),
  systemAudio: document.querySelector("#systemAudio"),
  audioMeter: document.querySelector("#audioMeter"),
  audioLabel: document.querySelector("#audioLabel"),
  liveTimer: document.querySelector("#liveTimer"),
  sideStatus: document.querySelector("#sideStatus"),
  sideStatusDot: document.querySelector("#sideStatusDot")
};

let captureStream = null;
let recorder = null;
let socket = null;
let platform = "twitch";
let isLive = false;
let timer = null;
let analyserContext = null;
let meterFrame = null;

const endpoints = {
  twitch: "rtmps://live.twitch.tv:443/app/",
  kick: "rtmps://fa723fc1b171.global-contribute.live-video.net:443/app/"
};

function error(message = "") {
  els.errorMessage.textContent = message;
}

async function chooseSource() {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    error("Ton navigateur ne prend pas en charge le partage d’écran.");
    return;
  }

  stopCapture();
  try {
    captureStream = await navigator.mediaDevices.getDisplayMedia({
      video: {
        width: { ideal: Number(els.resolution.value.split("x")[0]) },
        height: { ideal: Number(els.resolution.value.split("x")[1]) },
        frameRate: { ideal: Number(els.fps.value) }
      },
      audio: els.systemAudio.checked
    });
    const videoTrack = captureStream.getVideoTracks()[0];
    videoTrack.addEventListener("ended", () => {
      if (isLive) stopLive();
      stopCapture();
    });
    els.preview.srcObject = captureStream;
    els.preview.muted = true;
    els.preview.style.display = "block";
    els.emptyPreview.classList.add("hidden");
    els.sourceName.textContent = videoTrack.label || "Écran partagé";
    els.goLive.disabled = false;
    startMeter(captureStream);
    error();
  } catch (reason) {
    if (reason.name !== "NotAllowedError") error(`Partage impossible : ${reason.message}`);
  }
}

function stopCapture() {
  if (captureStream) captureStream.getTracks().forEach((track) => track.stop());
  captureStream = null;
  if (meterFrame) cancelAnimationFrame(meterFrame);
  if (analyserContext) analyserContext.close().catch(() => {});
  els.preview.srcObject = null;
  els.preview.style.display = "none";
  els.emptyPreview.classList.remove("hidden");
  els.sourceName.textContent = "Aucune source sélectionnée";
  if (!isLive) els.goLive.disabled = true;
}

function startMeter(stream) {
  if (!stream.getAudioTracks().length) {
    els.audioMeter.style.width = "0";
    els.audioLabel.textContent = "OFF";
    return;
  }
  analyserContext = new AudioContext();
  const input = analyserContext.createMediaStreamSource(stream);
  const analyser = analyserContext.createAnalyser();
  analyser.fftSize = 256;
  input.connect(analyser);
  const data = new Uint8Array(analyser.frequencyBinCount);
  const draw = () => {
    analyser.getByteFrequencyData(data);
    const avg = data.reduce((a, b) => a + b, 0) / data.length;
    els.audioMeter.style.width = `${Math.min(100, avg * 1.5)}%`;
    const db = avg ? Math.round(20 * Math.log10(avg / 255)) : -60;
    els.audioLabel.textContent = `${Math.max(-60, db)} dB`;
    meterFrame = requestAnimationFrame(draw);
  };
  draw();
}

function streamUrl() {
  return platform === "custom"
    ? els.customUrl.value.trim()
    : `${endpoints[platform]}${els.streamKey.value.trim()}`;
}

function websocketUrl() {
  const protocol = location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${location.host}/stream`;
}

async function startLive() {
  error();
  if (!captureStream) return error("Commence par partager ton écran.");
  if (platform !== "custom" && !els.streamKey.value.trim()) return error("Ajoute ta clé de stream.");
  if (platform === "custom" && !/^rtmps?:\/\//i.test(els.customUrl.value.trim())) {
    return error("Ajoute une adresse RTMP ou RTMPS valide.");
  }

  socket = new WebSocket(websocketUrl());
  socket.binaryType = "arraybuffer";
  socket.addEventListener("open", () => socket.send(JSON.stringify({
    type: "start",
    streamUrl: streamUrl(),
    bitrate: Number(els.bitrate.value),
    fps: Number(els.fps.value)
  })));
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.type === "ready") beginRecording();
    if (message.type === "error") {
      error(message.message);
      stopLive();
    }
  });
  socket.addEventListener("close", () => {
    if (isLive) {
      setLiveUi(false);
      error("Connexion au serveur interrompue.");
    }
  });
  socket.addEventListener("error", () => error("Impossible de joindre le serveur de streaming."));
}

function beginRecording() {
  const mimeTypes = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
  const mimeType = mimeTypes.find((type) => MediaRecorder.isTypeSupported(type));
  try {
    recorder = new MediaRecorder(captureStream, {
      mimeType,
      videoBitsPerSecond: Number(els.bitrate.value) * 1000,
      audioBitsPerSecond: 160000
    });
    recorder.addEventListener("dataavailable", async (event) => {
      if (event.data.size && socket?.readyState === WebSocket.OPEN) {
        socket.send(await event.data.arrayBuffer());
      }
    });
    recorder.start(250);
    setLiveUi(true);
  } catch (reason) {
    error(`Encodage impossible : ${reason.message}`);
    stopLive();
  }
}

function stopLive() {
  if (recorder?.state !== "inactive") recorder?.stop();
  recorder = null;
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "stop" }));
  setTimeout(() => socket?.close(), 300);
  socket = null;
  setLiveUi(false);
}

function setLiveUi(active) {
  isLive = active;
  els.goLive.classList.toggle("stop", active);
  els.liveBadge.classList.toggle("hidden", !active);
  els.sideStatusDot.classList.toggle("live", active);
  els.goLiveText.textContent = active ? "Arrêter le direct" : "Lancer le direct";
  els.sideStatus.textContent = active ? "En direct" : "Hors ligne";
  els.chooseSource.disabled = active;
  clearInterval(timer);
  if (!active) {
    els.liveTimer.textContent = "00:00:00";
    els.goLive.disabled = !captureStream;
    return;
  }
  const startedAt = Date.now();
  const tick = () => {
    const seconds = Math.floor((Date.now() - startedAt) / 1000);
    els.liveTimer.textContent = [
      Math.floor(seconds / 3600),
      Math.floor((seconds % 3600) / 60),
      seconds % 60
    ].map((value) => String(value).padStart(2, "0")).join(":");
  };
  tick();
  timer = setInterval(tick, 1000);
}

document.querySelectorAll(".platform").forEach((button) => {
  button.addEventListener("click", () => {
    platform = button.dataset.platform;
    document.querySelectorAll(".platform").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    els.customUrlGroup.classList.toggle("hidden", platform !== "custom");
    els.streamKey.disabled = platform === "custom";
  });
});

els.chooseSource.addEventListener("click", chooseSource);
els.goLive.addEventListener("click", () => isLive ? stopLive() : startLive());
els.toggleKey.addEventListener("click", () => {
  els.streamKey.type = els.streamKey.type === "password" ? "text" : "password";
});
els.bitrate.addEventListener("input", () => { els.bitrateValue.textContent = els.bitrate.value; });
window.addEventListener("beforeunload", () => {
  if (isLive) stopLive();
  stopCapture();
});
