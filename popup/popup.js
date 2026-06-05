const imageInput = document.getElementById("image-input");
const preview = document.getElementById("preview");
const opacityInput = document.getElementById("opacity");
const toggleBtn = document.getElementById("toggle-btn");
const clearBtn = document.getElementById("clear-btn");
const statusEl = document.getElementById("status");
const opacityValueEl = document.getElementById("opacity-value");

const PREVIEW_EMPTY_HTML =
  '<span class="preview-empty">Drop an image here or choose a file</span>';

let imageDataUrl = "";
let overlayVisible = false;
let opacityTimer = null;

function setStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.classList.toggle("error", isError);
}

function updateOpacityLabel() {
  opacityValueEl.textContent = `${opacityInput.value}%`;
}

function updateToggleButton() {
  toggleBtn.textContent = overlayVisible ? "Hide overlay" : "Show overlay";
  toggleBtn.classList.toggle("is-active", overlayVisible);
  toggleBtn.disabled = !imageDataUrl;
}

function renderPreview() {
  if (!imageDataUrl) {
    preview.innerHTML = PREVIEW_EMPTY_HTML;
    return;
  }

  preview.innerHTML = "";
  const img = document.createElement("img");
  img.src = imageDataUrl;
  img.alt = "Reference preview";
  preview.appendChild(img);
}

async function persistImage(dataUrl, resetTransform = false) {
  const payload = { ppoImageDataUrl: dataUrl };
  if (resetTransform) {
    payload.ppoTransform = {
      scaleX: 1,
      scaleY: 1,
      offsetX: 0,
      offsetY: 0,
    };
  }

  try {
    await chrome.storage.session.set(payload);
  } catch (_error) {
    setStatus("Image saved for this session only (storage limit reached).", true);
  }
}

async function setImageLoaded(dataUrl, { isNew = false } = {}) {
  imageDataUrl = dataUrl;
  renderPreview();
  clearBtn.disabled = false;
  updateToggleButton();

  if (isNew && overlayVisible) {
    await hideOverlay();
  }

  await persistImage(dataUrl, isNew);

  if (isNew) {
    setStatus("Image loaded. Click Show overlay.");
  }
}

function readFile(file) {
  if (!file || !file.type.startsWith("image/")) {
    setStatus("Please choose an image file.", true);
    return;
  }

  if (file.size > 20 * 1024 * 1024) {
    setStatus("Image is too large. Use a file under 20 MB.", true);
    imageInput.value = "";
    return;
  }

  const reader = new FileReader();
  reader.onload = () => {
    const result = String(reader.result || "");
    if (!result.startsWith("data:image/")) {
      setStatus("Could not read image data.", true);
      return;
    }
    setImageLoaded(result, { isNew: true });
  };
  reader.onerror = () => {
    setStatus("Failed to read image file.", true);
  };
  reader.readAsDataURL(file);
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function isRestrictedUrl(url) {
  if (!url) return true;
  return (
    url.startsWith("chrome://") ||
    url.startsWith("edge://") ||
    url.startsWith("chrome-extension://") ||
    url.startsWith("about:") ||
    url.startsWith("devtools://")
  );
}

async function ensureContentScript(tabId) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["content/overlay.js"],
    });
  } catch (_error) {
    // Script may already be present.
  }

  try {
    await chrome.scripting.insertCSS({
      target: { tabId },
      files: ["content/overlay.css"],
    });
  } catch (_error) {
    // Styles may already be present.
  }

  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      const response = await chrome.tabs.sendMessage(tabId, { type: "PPO_PING" });
      if (response && response.ok) {
        return true;
      }
    } catch (_error) {
      // Listener not ready yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 40));
  }

  return false;
}

async function sendToTab(message) {
  const tab = await getActiveTab();
  if (!tab || tab.id == null) {
    setStatus("No active tab found.", true);
    return false;
  }

  if (isRestrictedUrl(tab.url)) {
    setStatus("This page cannot be overlaid. Open a regular website tab.", true);
    return false;
  }

  const ready = await ensureContentScript(tab.id);
  if (!ready) {
    setStatus("Could not connect to the page. Refresh the tab and try again.", true);
    return false;
  }

  try {
    await chrome.tabs.sendMessage(tab.id, message);
    return true;
  } catch (_error) {
    setStatus("Message failed. Refresh the tab and try again.", true);
    return false;
  }
}

async function showOverlay() {
  if (!imageDataUrl) {
    setStatus("Upload an image first.", true);
    return false;
  }

  const stored = await chrome.storage.session.get(["ppoTransform"]);
  const transform = stored.ppoTransform || {
    scaleX: 1,
    scaleY: 1,
    offsetX: 0,
    offsetY: 0,
  };

  const ok = await sendToTab({
    type: "PPO_SHOW",
    settings: {
      imageDataUrl,
      opacity: Number(opacityInput.value),
      scaleX: transform.scaleX,
      scaleY: transform.scaleY,
      offsetX: transform.offsetX,
      offsetY: transform.offsetY,
      resetTransform: false,
    },
  });

  if (ok) {
    overlayVisible = true;
    updateToggleButton();
    await chrome.storage.session.set({
      ppoVisible: true,
      ppoOpacity: Number(opacityInput.value),
      ppoImageDataUrl: imageDataUrl,
    });
    setStatus("Overlay shown. Drag and resize on the page.");
  }

  return ok;
}

async function hideOverlay() {
  const ok = await sendToTab({ type: "PPO_HIDE" });
  if (ok) {
    overlayVisible = false;
    updateToggleButton();
    await chrome.storage.session.set({ ppoVisible: false });
    setStatus("Overlay hidden. Image kept — click Show overlay to bring it back.");
  }
  return ok;
}

async function clearImage() {
  if (overlayVisible) {
    await sendToTab({ type: "PPO_HIDE" });
  }

  await sendToTab({ type: "PPO_CLEAR" }).catch(() => {});

  imageDataUrl = "";
  imageInput.value = "";
  overlayVisible = false;
  renderPreview();
  clearBtn.disabled = true;
  updateToggleButton();

  await chrome.storage.session.remove([
    "ppoImageDataUrl",
    "ppoTransform",
    "ppoVisible",
  ]);

  setStatus("Image cleared.");
}

async function sendOpacity() {
  if (!overlayVisible) return;

  const opacity = Number(opacityInput.value);
  await chrome.storage.session.set({ ppoOpacity: opacity });

  await sendToTab({
    type: "PPO_SET_OPACITY",
    opacity,
  });
}

function scheduleOpacityUpdate() {
  clearTimeout(opacityTimer);
  opacityTimer = setTimeout(() => {
    sendOpacity();
  }, 30);
}

imageInput.addEventListener("change", () => {
  const file = imageInput.files && imageInput.files[0];
  if (file) {
    readFile(file);
  }
});

preview.addEventListener("dragover", (event) => {
  event.preventDefault();
  preview.classList.add("drag-over");
});

preview.addEventListener("dragleave", () => {
  preview.classList.remove("drag-over");
});

preview.addEventListener("drop", (event) => {
  event.preventDefault();
  preview.classList.remove("drag-over");
  const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
  if (file) {
    readFile(file);
  }
});

opacityInput.addEventListener("input", () => {
  updateOpacityLabel();
  scheduleOpacityUpdate();
});

toggleBtn.addEventListener("click", async () => {
  if (overlayVisible) {
    await hideOverlay();
  } else {
    await showOverlay();
  }
});

clearBtn.addEventListener("click", () => {
  clearImage();
});

async function restorePopupState() {
  const stored = await chrome.storage.session.get([
    "ppoVisible",
    "ppoOpacity",
    "ppoImageDataUrl",
  ]);

  if (typeof stored.ppoOpacity === "number") {
    opacityInput.value = String(stored.ppoOpacity);
    updateOpacityLabel();
  }

  if (stored.ppoImageDataUrl) {
    await setImageLoaded(stored.ppoImageDataUrl, { isNew: false });
  }

  if (stored.ppoVisible) {
    overlayVisible = true;
    updateToggleButton();
    setStatus("Overlay is active on this tab.");
  } else if (stored.ppoImageDataUrl) {
    setStatus("Image ready. Click Show overlay.");
  }
}

updateOpacityLabel();
updateToggleButton();
restorePopupState();
