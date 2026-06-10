(function () {
  if (window.__ppoInjected) return;
  window.__ppoInjected = true;

  const MIN_SCALE = 0.05;
  const MAX_SCALE = 8;

  let host = null;
  let shadow = null;
  let root = null;
  let wrapper = null;
  let frame = null;
  let img = null;
  let moveLabel = null;
  let moveHintDismissed = false;
  let naturalWidth = 0;
  let naturalHeight = 0;
  let activePointerId = null;

  let state = {
    visible: false,
    opacity: 50,
    scaleX: 1,
    scaleY: 1,
    offsetX: 0,
    offsetY: 0,
    imageDataUrl: "",
  };

  let dragSession = null;

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type === "PPO_SHOW") {
      showOverlay(message.settings || {});
      sendResponse({ ok: true });
      return true;
    }

    if (message.type === "PPO_SET_OPACITY") {
      state.opacity = clamp(message.opacity, 0, 100);
      render();
      persistState();
      sendResponse({ ok: true });
      return true;
    }

    if (message.type === "PPO_HIDE") {
      hideOverlay();
      sendResponse({ ok: true });
      return true;
    }

    if (message.type === "PPO_CLEAR") {
      hideOverlay();
      state.imageDataUrl = "";
      state.scaleX = 1;
      state.scaleY = 1;
      state.offsetX = 0;
      state.offsetY = 0;
      moveHintDismissed = false;
      if (moveLabel) moveLabel.classList.remove("ppo-hidden");
      sendResponse({ ok: true });
      return true;
    }

    if (message.type === "PPO_GET_STATE") {
      sendResponse({
        ok: true,
        imageDataUrl: state.imageDataUrl,
        transform: {
          scaleX: state.scaleX,
          scaleY: state.scaleY,
          offsetX: state.offsetX,
          offsetY: state.offsetY,
        },
      });
      return true;
    }

    if (message.type === "PPO_PING") {
      sendResponse({ ok: true });
      return true;
    }
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "session" || !changes.ppoOpacity || !state.visible) return;
    state.opacity = clamp(changes.ppoOpacity.newValue, 0, 100);
    render();
  });

  function clamp(value, min, max) {
    const n = Number(value);
    if (Number.isNaN(n)) return min;
    return Math.min(max, Math.max(min, n));
  }

  function clampScale(value) {
    return clamp(value, MIN_SCALE, MAX_SCALE);
  }

  function getViewportMetrics() {
    const vv = window.visualViewport;
    if (!vv) {
      return {
        top: 0,
        left: 0,
        width: window.innerWidth,
        height: window.innerHeight,
        scale: 1,
      };
    }

    return {
      top: vv.offsetTop,
      left: vv.offsetLeft,
      width: vv.width,
      height: vv.height,
      scale: vv.scale || 1,
    };
  }

  function syncViewport() {
    if (!host) return;

    const metrics = getViewportMetrics();
    host.style.position = "fixed";
    host.style.top = `${metrics.top}px`;
    host.style.left = `${metrics.left}px`;
    host.style.width = `${metrics.width}px`;
    host.style.height = `${metrics.height}px`;
    host.style.zIndex = "2147483646";
    host.style.pointerEvents = "none";
    host.style.transform = "none";
    host.style.margin = "0";
    host.style.padding = "0";
    host.style.border = "0";
  }

  function bindViewportListeners() {
    const handler = () => {
      if (state.visible) {
        syncViewport();
      }
    };

    window.addEventListener("resize", handler);
    window.addEventListener("orientationchange", handler);

    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", handler);
      window.visualViewport.addEventListener("scroll", handler);
    }
  }

  function pointerPosition(event) {
    const metrics = getViewportMetrics();
    return {
      x: (event.clientX - metrics.left) / metrics.scale,
      y: (event.clientY - metrics.top) / metrics.scale,
    };
  }

  function blockNativeMenu(event) {
    event.preventDefault();
    event.stopPropagation();
  }

  function blockNativeInteractions(target) {
    target.addEventListener("contextmenu", blockNativeMenu);
    target.addEventListener("dragstart", blockNativeMenu);
    target.addEventListener("selectstart", blockNativeMenu);
  }

  function bindPointerTarget(target, mode) {
    blockNativeInteractions(target);
    target.addEventListener("pointerdown", (event) => startDrag(event, mode));
    target.addEventListener("pointermove", onPointerMove);
    target.addEventListener("pointerup", endDrag);
    target.addEventListener("pointercancel", endDrag);
  }

  function ensureDom() {
    if (host) return;

    host = document.createElement("div");
    host.id = "ppo-host";
    shadow = host.attachShadow({ mode: "open" });

    const style = document.createElement("style");
    style.textContent = getOverlayStyles();
    shadow.appendChild(style);

    root = document.createElement("div");
    root.id = "ppo-root";

    wrapper = document.createElement("div");
    wrapper.id = "ppo-wrapper";

    frame = document.createElement("div");
    frame.id = "ppo-frame";

    img = document.createElement("img");
    img.id = "ppo-image";
    img.alt = "";
    img.draggable = false;

    moveLabel = document.createElement("div");
    moveLabel.className = "ppo-handle ppo-handle-move";
    moveLabel.textContent = "Drag to move";

    const handleE = document.createElement("div");
    handleE.className = "ppo-handle ppo-handle-e";
    handleE.title = "Resize width";

    const handleS = document.createElement("div");
    handleS.className = "ppo-handle ppo-handle-s";
    handleS.title = "Resize height";

    const handleSE = document.createElement("div");
    handleSE.className = "ppo-handle ppo-handle-se";
    handleSE.title = "Resize width and height";

    frame.append(img, moveLabel, handleE, handleS, handleSE);
    wrapper.appendChild(frame);
    root.appendChild(wrapper);
    shadow.appendChild(root);

    const mountTarget = document.body || document.documentElement;
    mountTarget.appendChild(host);

    [wrapper, frame].forEach(blockNativeInteractions);

    bindPointerTarget(img, "move");
    bindPointerTarget(moveLabel, "move");
    bindPointerTarget(handleE, "resize-x");
    bindPointerTarget(handleS, "resize-y");
    bindPointerTarget(handleSE, "resize-xy");

    shadow.addEventListener("contextmenu", blockNativeMenu, true);
    shadow.addEventListener("pointermove", onPointerMove);
    shadow.addEventListener("pointerup", endDrag);
    shadow.addEventListener("pointercancel", endDrag);
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", endDrag);
    document.addEventListener("pointercancel", endDrag);

    bindViewportListeners();
    syncViewport();
  }

  function getOverlayStyles() {
    return `
      :host, #ppo-root {
        box-sizing: border-box;
      }
      #ppo-root {
        position: absolute;
        inset: 0;
        pointer-events: none;
        overflow: visible;
      }
      #ppo-wrapper {
        position: absolute;
        top: 0;
        left: 0;
        pointer-events: auto;
        touch-action: none;
        user-select: none;
        -webkit-user-select: none;
        -webkit-touch-callout: none;
      }
      #ppo-frame {
        position: relative;
        overflow: visible;
        outline: 2px dashed rgba(26, 115, 232, 0.9);
        box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.8);
      }
      #ppo-image {
        position: absolute;
        top: 0;
        left: 0;
        display: block;
        max-width: none;
        max-height: none;
        transform-origin: top left;
        will-change: transform, opacity;
        image-rendering: -webkit-optimize-contrast;
        image-rendering: crisp-edges;
        cursor: move;
        touch-action: none;
        -webkit-user-drag: none;
        user-drag: none;
        z-index: 1;
      }
      .ppo-handle {
        position: absolute;
        z-index: 10;
        background: rgba(26, 115, 232, 0.88);
        border: 1px solid rgba(255, 255, 255, 0.9);
        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
        pointer-events: auto;
        touch-action: none;
        -webkit-touch-callout: none;
      }
      .ppo-handle-e {
        top: 50%;
        right: 2px;
        width: 6px;
        height: 22px;
        margin-top: -11px;
        cursor: ew-resize;
        border-radius: 2px;
      }
      .ppo-handle-s {
        left: 50%;
        bottom: 2px;
        width: 22px;
        height: 6px;
        margin-left: -11px;
        cursor: ns-resize;
        border-radius: 2px;
      }
      .ppo-handle-se {
        right: 1px;
        bottom: 1px;
        width: 10px;
        height: 10px;
        cursor: nwse-resize;
        border-radius: 2px;
      }
      .ppo-handle-move {
        top: 4px;
        left: 4px;
        height: 18px;
        padding: 0 6px;
        font: 600 10px/16px "Segoe UI", system-ui, sans-serif;
        color: #fff;
        background: rgba(26, 115, 232, 0.92);
        border-radius: 3px;
        white-space: nowrap;
        cursor: move;
      }
      .ppo-handle-move.ppo-hidden {
        display: none;
      }
    `;
  }

  function dismissMoveHint() {
    if (moveHintDismissed || !moveLabel) return;
    moveHintDismissed = true;
    moveLabel.classList.add("ppo-hidden");
  }

  function startDrag(event, mode) {
    if (!state.visible) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;

    dismissMoveHint();

    event.preventDefault();
    event.stopPropagation();

    const point = pointerPosition(event);
    activePointerId = event.pointerId;

    if (event.currentTarget.setPointerCapture) {
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch (_error) {
        // Ignore capture failures in restricted contexts.
      }
    }

    dragSession = {
      mode,
      pointerId: event.pointerId,
      startX: point.x,
      startY: point.y,
      startOffsetX: state.offsetX,
      startOffsetY: state.offsetY,
      startScaleX: state.scaleX,
      startScaleY: state.scaleY,
    };
  }

  function onPointerMove(event) {
    if (!dragSession || !naturalWidth || !naturalHeight) return;
    if (dragSession.pointerId !== event.pointerId) return;

    event.preventDefault();

    const point = pointerPosition(event);
    const dx = point.x - dragSession.startX;
    const dy = point.y - dragSession.startY;

    if (dragSession.mode === "move") {
      state.offsetX = dragSession.startOffsetX + dx;
      state.offsetY = dragSession.startOffsetY + dy;
    } else if (dragSession.mode === "resize-x") {
      state.scaleX = clampScale(dragSession.startScaleX + dx / naturalWidth);
    } else if (dragSession.mode === "resize-y") {
      state.scaleY = clampScale(dragSession.startScaleY + dy / naturalHeight);
    } else if (dragSession.mode === "resize-xy") {
      state.scaleX = clampScale(dragSession.startScaleX + dx / naturalWidth);
      state.scaleY = clampScale(dragSession.startScaleY + dy / naturalHeight);
    }

    render();
  }

  function endDrag(event) {
    if (!dragSession) return;
    if (event && dragSession.pointerId !== event.pointerId) return;

    if (event && event.currentTarget.releasePointerCapture) {
      try {
        event.currentTarget.releasePointerCapture(dragSession.pointerId);
      } catch (_error) {
        // Ignore release failures.
      }
    }

    dragSession = null;
    activePointerId = null;
    persistState();
  }

  function render() {
    if (!wrapper || !frame || !img || !state.visible) return;

    syncViewport();

    const width = naturalWidth * state.scaleX;
    const height = naturalHeight * state.scaleY;

    wrapper.style.transform = `translate3d(${state.offsetX}px, ${state.offsetY}px, 0)`;
    frame.style.width = `${width}px`;
    frame.style.height = `${height}px`;
    img.style.opacity = String(state.opacity / 100);
    img.style.width = `${naturalWidth}px`;
    img.style.height = `${naturalHeight}px`;
    img.style.transform = `scale(${state.scaleX}, ${state.scaleY})`;
  }

  function persistState() {
    chrome.storage.session.set({
      ppoVisible: state.visible,
      ppoOpacity: state.opacity,
      ppoImageDataUrl: state.imageDataUrl,
      ppoTransform: {
        scaleX: state.scaleX,
        scaleY: state.scaleY,
        offsetX: state.offsetX,
        offsetY: state.offsetY,
      },
    });
  }

  function showOverlay(settings) {
    const nextImage = settings.imageDataUrl || state.imageDataUrl;
    if (!nextImage) {
      hideOverlay();
      return;
    }

    const resetTransform = Boolean(settings.resetTransform);

    state.visible = true;
    state.imageDataUrl = nextImage;
    state.opacity = clamp(settings.opacity ?? state.opacity, 0, 100);

    if (resetTransform) {
      state.scaleX = 1;
      state.scaleY = 1;
      state.offsetX = 0;
      state.offsetY = 0;
      moveHintDismissed = false;
      if (moveLabel) moveLabel.classList.remove("ppo-hidden");
    } else {
      state.scaleX = clampScale(settings.scaleX ?? state.scaleX ?? 1);
      state.scaleY = clampScale(settings.scaleY ?? state.scaleY ?? 1);
      state.offsetX = Number(settings.offsetX ?? state.offsetX ?? 0) || 0;
      state.offsetY = Number(settings.offsetY ?? state.offsetY ?? 0) || 0;
    }

    ensureDom();
    syncViewport();
    host.style.display = "block";
    root.style.display = "block";

    const applyAndRender = () => {
      naturalWidth = img.naturalWidth || img.width;
      naturalHeight = img.naturalHeight || img.height;
      if (!naturalWidth || !naturalHeight) {
        naturalWidth = 800;
        naturalHeight = 600;
      }
      render();
      persistState();
    };

    if (img.src !== nextImage) {
      moveHintDismissed = false;
      if (moveLabel) moveLabel.classList.remove("ppo-hidden");
      img.onload = applyAndRender;
      img.onerror = () => {
        state.visible = false;
        if (host) host.style.display = "none";
      };
      img.src = nextImage;
      if (img.complete && img.naturalWidth > 0) {
        applyAndRender();
      }
    } else {
      applyAndRender();
    }
  }

  function hideOverlay() {
    dragSession = null;
    activePointerId = null;
    state.visible = false;
    if (host) {
      host.style.display = "none";
    }
    chrome.storage.session.set({ ppoVisible: false });
  }
})();
