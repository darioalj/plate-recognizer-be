const video = document.getElementById("video");
const overlayCanvas = document.getElementById("overlayCanvas");
const workCanvas = document.getElementById("workCanvas");
const emptyState = document.getElementById("emptyState");
const analyzingBadge = document.getElementById("analyzingBadge");
const btnStart = document.getElementById("btnStart");
const btnCapture = document.getElementById("btnCapture");
const btnStop = document.getElementById("btnStop");
const connStatus = document.getElementById("connStatus");
const selectUbicacion = document.getElementById("selectUbicacion");
const checkManual = document.getElementById("checkManual");
const manualCoords = document.getElementById("manualCoords");
const inputLat = document.getElementById("inputLat");
const inputLon = document.getElementById("inputLon");
const inputNombre = document.getElementById("inputNombre");
const hudUbicacion = document.getElementById("hudUbicacion");
const hudCoords = document.getElementById("hudCoords");
const hudTotal = document.getElementById("hudTotal");
const logList = document.getElementById("logList");

const API_URL = (window.APP_CONFIG?.apiUrl || "/api/detectar").trim();
const DEFAULT_LOCATIONS = [
  { value: "centro", label: "Centro · Lima", lat: -12.0464, lon: -77.0428 },
  { value: "san_isidro", label: "San Isidro", lat: -12.0988, lon: -77.0365 },
  { value: "miraflores", label: "Miraflores", lat: -12.1191, lon: -77.0286 },
  { value: "custom", label: "Ubicación manual", lat: null, lon: null }
];

const state = {
  stream: null,
  isRunning: false,
  isFrozen: false,
  totalDetections: 0
};

function renderLocationOptions() {
  const locations = window.APP_CONFIG?.locations || DEFAULT_LOCATIONS;
  selectUbicacion.innerHTML = "";

  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "— elige una ubicación —";
  selectUbicacion.appendChild(placeholder);

  locations.forEach((item) => {
    const option = document.createElement("option");
    option.value = item.value;
    option.textContent = item.label;
    option.dataset.lat = item.lat ?? "";
    option.dataset.lon = item.lon ?? "";
    option.dataset.location = item.label;
    selectUbicacion.appendChild(option);
  });
}

function updateManualVisibility() {
  manualCoords.classList.toggle("hidden", !checkManual.checked);
}

function updateHud() {
  hudUbicacion.textContent = getCurrentLocationLabel();
  hudCoords.textContent = getCurrentCoordinatesText();
  hudTotal.textContent = state.totalDetections;
}

function getCurrentLocationLabel() {
  const option = selectUbicacion.selectedOptions[0];
  const lat = Number.parseFloat(option?.dataset.lat ?? "");
  const lon = Number.parseFloat(option?.dataset.lon ?? "");
  const match = option ? {
    lat: Number.isFinite(lat) ? lat : null,
    lon: Number.isFinite(lon) ? lon : null,
    label: option.dataset.location
  } : null;

  if (checkManual.checked) {
    return inputNombre.value.trim() || "Ubicación manual";
  }

  return match?.label || "Selecciona una ubicación";
}

function getCurrentCoordinatesText() {
  if (checkManual.checked) {
    const lat = inputLat.value.trim();
    const lon = inputLon.value.trim();
    if (!lat || !lon) {
      return "Ingresa lat/lon";
    }
    return `${lat}, ${lon}`;
  }

  const option = selectUbicacion.selectedOptions[0];
  const lat = Number.parseFloat(option?.dataset.lat ?? "");
  const lon = Number.parseFloat(option?.dataset.lon ?? "");
  const match = Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
  if (!match) {
    return "—";
  }
  return `${match.lat}, ${match.lon}`;
}

function getCurrentLocationPayload() {
  if (checkManual.checked) {
    const lat = parseFloat(inputLat.value);
    const lon = parseFloat(inputLon.value);
    return {
      lat: Number.isFinite(lat) ? lat : null,
      lon: Number.isFinite(lon) ? lon : null,
      ubicacion: inputNombre.value.trim() || "Ubicación manual"
    };
  }

  const option = selectUbicacion.selectedOptions[0];
  const lat = Number.parseFloat(option?.dataset.lat ?? "");
  const lon = Number.parseFloat(option?.dataset.lon ?? "");
  const match = { label: option?.dataset.location };

  return {
    lat: Number.isFinite(lat) ? lat : null,
    lon: Number.isFinite(lon) ? lon : null,
    ubicacion: match?.label || "Sin ubicación"
  };
}

function setConnectionStatus(message, variant = "idle") {
  connStatus.textContent = message;
  connStatus.className = `status-pill ${variant === "live" ? "status-pill--live" : "status-pill--idle"}`;
}

function setBusy(isBusy) {
  analyzingBadge.classList.toggle("hidden", !isBusy);
  btnCapture.disabled = !state.isRunning || isBusy;
  btnStop.disabled = !state.isRunning || isBusy;
  btnStart.disabled = isBusy || (state.isRunning && !state.isFrozen);
}

function syncOverlaySize() {
  const rect = overlayCanvas.getBoundingClientRect();
  overlayCanvas.width = Math.max(1, Math.round(rect.width));
  overlayCanvas.height = Math.max(1, Math.round(rect.height));
}

function clearOverlay() {
  const ctx = overlayCanvas.getContext("2d");
  ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
}

function drawOverlay() {
  const ctx = overlayCanvas.getContext("2d");
  const width = overlayCanvas.width;
  const height = overlayCanvas.height;

  clearOverlay();
  ctx.strokeStyle = "#e8a33d";
  ctx.lineWidth = 3;
  ctx.strokeRect(32, 32, width - 64, height - 64);
  ctx.font = "16px Inter, sans-serif";
  ctx.fillStyle = "#e8a33d";
  ctx.fillText("Captura activa", 32, 24);
}

function drawDetections(detections) {
  const ctx = overlayCanvas.getContext("2d");
  if (!ctx || !video.videoWidth || !video.videoHeight) return;

  syncOverlaySize();
  clearOverlay();
  const scale = Math.max(
    overlayCanvas.width / video.videoWidth,
    overlayCanvas.height / video.videoHeight
  );
  const offsetX = (overlayCanvas.width - video.videoWidth * scale) / 2;
  const offsetY = (overlayCanvas.height - video.videoHeight * scale) / 2;

  ctx.lineWidth = 3;
  ctx.font = "600 15px Inter, sans-serif";
  detections.forEach((detection) => {
    const box = detection.bbox;
    if (!box) return;

    const x = box.x1 * scale + offsetX;
    const y = box.y1 * scale + offsetY;
    const width = (box.x2 - box.x1) * scale;
    const height = (box.y2 - box.y1) * scale;
    const label = `${parsePlate(detection) || "NO DETECTADA"} ${Math.round((detection.confianza || 0) * 100)}%`;

    ctx.strokeStyle = "#4c9a6a";
    ctx.fillStyle = "rgba(76, 154, 106, 0.16)";
    ctx.fillRect(x, y, width, height);
    ctx.strokeRect(x, y, width, height);
    const labelWidth = ctx.measureText(label).width + 14;
    ctx.fillStyle = "#4c9a6a";
    ctx.fillRect(x, Math.max(0, y - 25), labelWidth, 25);
    ctx.fillStyle = "#10251a";
    ctx.fillText(label, x + 7, Math.max(17, y - 8));
  });
}

function updateCaptureControl() {
  btnCapture.textContent = state.isFrozen ? "Continuar camara" : "Capturar y analizar";
}

async function resumeCamera() {
  await video.play();
  state.isFrozen = false;
  clearOverlay();
  drawOverlay();
  updateCaptureControl();
  setConnectionStatus("Camara activa", "live");
  setBusy(false);
}

async function startCamera() {
  try {
    if (state.isRunning && state.isFrozen) {
      await resumeCamera();
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Tu navegador no soporta cámara.");
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
      audio: false
    });

    state.stream = stream;
    video.srcObject = stream;
    await video.play();

    syncOverlaySize();
    workCanvas.width = video.videoWidth || 1280;
    workCanvas.height = video.videoHeight || 720;

    state.isRunning = true;
    state.isFrozen = false;
    emptyState.classList.add("hidden");
    setConnectionStatus("● cámara activa", "live");
    setBusy(false);
    updateHud();
    drawOverlay();
    updateCaptureControl();
  } catch (error) {
    console.error(error);
    setConnectionStatus(`● error: ${error.message}`, "idle");
    alert(`No se pudo iniciar la cámara: ${error.message}`);
  }
}

function stopCamera() {
  if (state.stream) {
    state.stream.getTracks().forEach((track) => track.stop());
    state.stream = null;
  }

  state.isRunning = false;
  state.isFrozen = false;
  emptyState.classList.remove("hidden");
  setConnectionStatus("● cámara apagada", "idle");
  setBusy(false);
  clearOverlay();
  updateHud();
  updateCaptureControl();
}

function toBlobFromVideo() {
  return new Promise((resolve, reject) => {
    const ctx = workCanvas.getContext("2d");
    if (!ctx) {
      reject(new Error("No se pudo preparar el canvas."));
      return;
    }

    ctx.drawImage(video, 0, 0, workCanvas.width, workCanvas.height);
    workCanvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("No se pudo generar la imagen."));
        return;
      }
      resolve(blob);
    }, "image/jpeg", 0.95);
  });
}

function parsePlate(data) {
  if (!data) return null;

  if (typeof data === "string") return data;

  if (typeof data === "object") {
    if (typeof data.plate === "string" && data.plate.trim()) return data.plate.trim();
    if (typeof data.placa === "string" && data.placa.trim()) return data.placa.trim();
    if (typeof data.result === "string" && data.result.trim()) return data.result.trim();
    if (typeof data.prediction === "string" && data.prediction.trim()) return data.prediction.trim();
    if (Array.isArray(data.plates) && data.plates[0]) {
      return parsePlate(data.plates[0]);
    }
    if (Array.isArray(data.results) && data.results[0]) {
      return parsePlate(data.results[0]);
    }
    if (data.plate && typeof data.plate === "object") {
      return parsePlate(data.plate);
    }
    if (typeof data.message === "string" && data.message.trim()) return data.message.trim();
  }

  return null;
}

function addLogEntry(plateText, confidence = null, isError = false) {
  state.totalDetections += 1;
  const item = document.createElement("div");
  item.className = `plate-chip${isError ? " plate-chip--error" : ""}`;
  const now = new Date();
  const timeLabel = now.toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" });

  const text = document.createElement("span");
  text.className = "plate-chip-text";
  text.textContent = plateText;
  const meta = document.createElement("span");
  meta.className = "plate-chip-meta";
  meta.textContent = confidence === null ? timeLabel : `${timeLabel}\n${Math.round(confidence * 100)}%`;
  item.append(text, meta);

  logList.prepend(item);
  updateHud();
}

async function captureAndAnalyze() {
  if (state.isFrozen) {
    await resumeCamera();
    return;
  }

  if (!state.isRunning || !video.videoWidth) {
    return;
  }

  setBusy(true);

  try {
    const blob = await toBlobFromVideo();
    const payload = getCurrentLocationPayload();
    const form = new FormData();
    form.append("imagen", blob, "frame.jpg");
    form.append("latitud", String(payload.lat ?? ""));
    form.append("longitud", String(payload.lon ?? ""));
    form.append("ubicacion", payload.ubicacion || "Sin ubicación");

    const response = await fetch(API_URL, {
      method: "POST",
      body: form
    });

    let parsed;
    const rawText = await response.text();
    if (rawText) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = rawText;
      }
    }

    if (!response.ok) {
      throw new Error(parsed?.detail || parsed?.message || "El backend devolvió un error.");
    }

    const detections = Array.isArray(parsed?.detecciones) ? parsed.detecciones : [];
    if (detections.length === 0) {
      addLogEntry("Sin placas detectadas");
    } else {
      detections.forEach((detection) => {
        addLogEntry(parsePlate(detection) || "NO DETECTADA", detection.confianza);
      });
      video.pause();
      state.isFrozen = true;
      drawDetections(detections);
      updateCaptureControl();
    }
    setConnectionStatus("● análisis completado", "live");
  } catch (error) {
    console.error(error);
    addLogEntry(`Error: ${error.message}`, null, true);
    setConnectionStatus("● error de análisis", "idle");
  } finally {
    setBusy(false);
    updateHud();
  }
}

function handleKeydown(event) {
  if (event.code === "Space") {
    event.preventDefault();
    if (state.isRunning) {
      captureAndAnalyze();
    }
  }

  if (event.key.toLowerCase() === "u") {
    checkManual.checked = !checkManual.checked;
    updateManualVisibility();
    updateHud();
  }

  if (event.key.toLowerCase() === "q") {
    stopCamera();
  }
}

btnStart.addEventListener("click", startCamera);
btnStop.addEventListener("click", stopCamera);
btnCapture.addEventListener("click", captureAndAnalyze);
checkManual.addEventListener("change", () => {
  updateManualVisibility();
  updateHud();
});
selectUbicacion.addEventListener("change", updateHud);
inputLat.addEventListener("input", updateHud);
inputLon.addEventListener("input", updateHud);
inputNombre.addEventListener("input", updateHud);
window.addEventListener("resize", () => {
  if (state.isRunning && !state.isFrozen) {
    syncOverlaySize();
    drawOverlay();
  }
});
document.addEventListener("keydown", handleKeydown);

renderLocationOptions();
updateManualVisibility();
updateHud();
setConnectionStatus("● cámara apagada", "idle");
setBusy(false);
