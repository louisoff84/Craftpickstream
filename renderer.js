const els = {
  preview: document.querySelector("#preview"),
  emptyPreview: document.querySelector("#emptyPreview"),
  sourcesGrid: document.querySelector("#sourcesGrid"),
  sourceName: document.querySelector("#sourceName"),
  refreshSources: document.querySelector("#refreshSources"),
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

let selectedSource = null;
let previewStream = null;
let mediaRecorder = null;
let platform = "twitch";
let isLive = false;
let isBackpressured = false;
let timerInterval = null;
let audioContext = null;
let animationFrame = null;

const endpoints = {
  twitch: "rtmp://live.twitch.tv/app/",
  kick: "rtmps://fa723fc1b171.global-contribute.live-video.net:443/app/"
};

async function loadSources() {
  els.sourcesGrid.innerHTML = '<p class="loading">Chargement…</p>';
  try {
    const sources = await window.craftpick.getSources();
    els.sourcesGrid.innerHTML = "";
    for (const source of sources) {
      const button = document.createElement("button");
      button.className = "source";
      button.dataset.id = source.id;
      button.innerHTML = `<img src="${source.thumbnail}" alt=""><span></span>`;
      button.querySelector("span").textContent = source.name;
      button.addEventListener("click", () => selectSource(source, button));
      els.sourcesGrid.appendChild(button);
    }
  } catch (error) {
    showError(`Impossible de récupérer les écrans : ${error.message}`);
  }
}

async function selectSource(source, button) {
  if (isLive) return;
  stopPreview();
  selectedSource = source;
  document.querySelectorAll(".source").forEach((item) => item.classList.remove("active"));
  button.classList.add("active");
  els.sourceName.textContent = source.name;

  try {
    previewStream = await navigator.mediaDevices.getUserMedia({
      audio: els.systemAudio.checked
        ? { mandatory: { chromeMediaSource: "desktop", chromeMediaSourceId: source.id } }
        : false,
      video: {
        mandatory: {
          chromeMediaSource: "desktop",
          chromeMediaSourceId: source.id,
          maxFrameRate: Number(els.fps.value)
        }
      }
    });
    els.preview.srcObject = previewStream;
    els.preview.style.display = "block";
    els.emptyPreview.classList.add("hidden");
    els.goLive.disabled = false;
    setupAudioMeter(previewStream);
    showError("");
  } catch (error) {
    selectedSource = null;
    els.goLive.disabled = true;
    showError("Capture refusée. Réessaie en autorisant le partage d’écran.");
  }
}

function stopPreview() {
  if (previewStream) {
    previewStream.getTracks().forEach((track) => track.stop());
    previewStream = null;
  }
  if (animationFrame) cancelAnimationFrame(animationFrame);
  if (audioContext) audioContext.close().catch(() => {});
}

function setupAudioMeter(stream) {
  const tracks = stream.getAudioTracks();
  if (!tracks.length) {
    els.audioMeter.style.width = "0";
    els.audioLabel.textContent = "OFF";
    return;
  }

  audioContext = new AudioContext();
  const source = audioContext.createMediaStreamSource(stream);
  const analyser = audioContext.createAnalyser();
  analyser.fftSize = 256;
  source.connect(analyser);
  const values = new Uint8Array(analyser.frequencyBinCount);

  const update = () => {
    analyser.getByteFrequencyData(values);
    const average = values.reduce((sum, value) => sum + value, 0) / values.length;
    const percent = Math.min(100, average * 1.4);
    const db = average ? Math.round(20 * Math.log10(average / 255)) : -60;
    els.audioMeter.style.width = `${percent}%`;
    els.audioLabel.textContent = `${Math.max(-60, db)} dB`;
    animationFrame = requestAnimationFrame(update);
  };
  update();
}

function buildStreamUrl() {
  const key = els.streamKey.value.trim();
  if (platform === "custom") return els.customUrl.value.trim();
  return `${endpoints[platform]}${key}`;
}

function getMimeType() {
  const choices = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm"
  ];
  return choices.find((type) => MediaRecorder.isTypeSupported(type)) || "";
}

async function startLive() {
  showError("");
  if (!selectedSource || !previewStream) return showError("Choisis une source.");
  if (platform !== "custom" && !els.streamKey.value.trim()) return showError("Ajoute ta clé de stream.");
  if (platform === "custom" && !/^rtmps?:\/\//i.test(els.customUrl.value.trim())) {
    return showError("Ajoute une adresse RTMP ou RTMPS valide.");
  }

  const [width, height] = els.resolution.value.split("x").map(Number);
  const result = await window.craftpick.startStream({
    streamUrl: buildStreamUrl(),
    width,
    height,
    fps: Number(els.fps.value),
    bitrate: Number(els.bitrate.value),
    audioBitrate: 160
  });

  if (!result.ok) return showError(result.error);

  try {
    const mimeType = getMimeType();
    mediaRecorder = new MediaRecorder(previewStream, {
      mimeType,
      videoBitsPerSecond: Number(els.bitrate.value) * 1000,
      audioBitsPerSecond: 160000
    });
    mediaRecorder.ondataavailable = async (event) => {
      if (event.data.size && !isBackpressured) {
        const buffer = await event.data.arrayBuffer();
        window.craftpick.sendChunk(buffer);
      }
    };
    mediaRecorder.onerror = (event) => showError(`Capture : ${event.error?.message || "erreur inconnue"}`);
    mediaRecorder.start(250);
    setLiveUi(true);
  } catch (error) {
    await window.craftpick.stopStream();
    showError(`Impossible de démarrer l’encodage : ${error.message}`);
  }
}

async function stopLive() {
  if (mediaRecorder && mediaRecorder.state !== "inactive") mediaRecorder.stop();
  mediaRecorder = null;
  await window.craftpick.stopStream();
  setLiveUi(false);
}

function setLiveUi(active) {
  isLive = active;
  els.goLive.classList.toggle("stop", active);
  els.liveBadge.classList.toggle("hidden", !active);
  els.sideStatusDot.classList.toggle("live", active);
  els.goLiveText.textContent = active ? "Arrêter le direct" : "Lancer le direct";
  els.sideStatus.textContent = active ? "En direct" : "Hors ligne";
  document.querySelectorAll("input, select, .platform, .source, #refreshSources").forEach((el) => {
    el.disabled = active;
  });

  clearInterval(timerInterval);
  if (active) {
    const started = Date.now();
    const tick = () => {
      const seconds = Math.floor((Date.now() - started) / 1000);
      const h = String(Math.floor(seconds / 3600)).padStart(2, "0");
      const m = String(Math.floor((seconds % 3600) / 60)).padStart(2, "0");
      const s = String(seconds % 60).padStart(2, "0");
      els.liveTimer.textContent = `${h}:${m}:${s}`;
    };
    tick();
    timerInterval = setInterval(tick, 1000);
  } else {
    els.liveTimer.textContent = "00:00:00";
    els.goLive.disabled = !selectedSource;
  }
}

function showError(message) {
  els.errorMessage.textContent = message;
}

document.querySelectorAll(".platform").forEach((button) => {
  button.addEventListener("click", () => {
    platform = button.dataset.platform;
    document.querySelectorAll(".platform").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    els.customUrlGroup.classList.toggle("hidden", platform !== "custom");
    els.streamKey.closest("label");
    els.streamKey.disabled = platform === "custom";
  });
});

els.toggleKey.addEventListener("click", () => {
  els.streamKey.type = els.streamKey.type === "password" ? "text" : "password";
});
els.bitrate.addEventListener("input", () => { els.bitrateValue.textContent = els.bitrate.value; });
els.refreshSources.addEventListener("click", loadSources);
els.goLive.addEventListener("click", () => isLive ? stopLive() : startLive());
els.systemAudio.addEventListener("change", () => {
  const activeButton = document.querySelector(".source.active");
  if (selectedSource && activeButton) selectSource(selectedSource, activeButton);
});

window.craftpick.onBackpressure((paused) => { isBackpressured = paused; });
window.craftpick.onStatus((status) => {
  if (status.type === "error") {
    showError(status.message);
    setLiveUi(false);
  }
});

window.addEventListener("beforeunload", () => {
  if (isLive) window.craftpick.stopStream();
  stopPreview();
});

loadSources();
