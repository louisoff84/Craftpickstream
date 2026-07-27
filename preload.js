const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("craftpick", {
  getSources: () => ipcRenderer.invoke("get-sources"),
  startStream: (config) => ipcRenderer.invoke("start-stream", config),
  sendChunk: (chunk) => ipcRenderer.send("stream-chunk", chunk),
  stopStream: () => ipcRenderer.invoke("stop-stream"),
  getStreamInfo: () => ipcRenderer.invoke("stream-info"),
  onStatus: (callback) => ipcRenderer.on("stream-status", (_event, data) => callback(data)),
  onBackpressure: (callback) =>
    ipcRenderer.on("stream-backpressure", (_event, paused) => callback(paused))
});
