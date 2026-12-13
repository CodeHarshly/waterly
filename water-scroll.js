/*!
 * WaterScroll.js v2.2.0 (Mobile-Optimized)
 * GPU-friendly polygon clipping, zero-lag touch scroll, auto-color & direction (up/down)
 */
(function (global, factory) {
  if (typeof module === "object" && typeof module.exports === "object") {
    module.exports = factory();
  } else {
    global.WaterScroll = factory();
  }
})(typeof window !== "undefined" ? window : this, function () {
  const STYLE_ID = "water-scroll-core-styles";

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      .ws-container {
        position: relative !important;
        width: 100% !important;
        display: block !important;
      }
      .ws-stage {
        position: absolute;
        top: 0;
        left: 0;
        width: 100%;
        height: 100vh;
        overflow: hidden !important;
        z-index: 1;
        contain: layout style paint;
      }
      .ws-stage.ws-pinned {
        position: fixed !important;
        top: 0 !important;
        bottom: 0 !important;
        left: 0 !important;
        right: 0 !important;
        height: auto !important;
      }
      .ws-stage.ws-bottom {
        position: absolute !important;
        top: auto !important;
        bottom: 0 !important;
        left: 0 !important;
      }
      .ws-clip-layer {
        position: absolute !important;
        inset: 0 !important;
        width: 100% !important;
        height: 100% !important;
        overflow: hidden !important;
        will-change: clip-path;
        transform: translate3d(0, 0, 0);
        backface-visibility: hidden;
      }
      .ws-clip-layer > .ws-section {
        position: relative !important;
        width: 100% !important;
        min-height: 100% !important;
        height: auto !important;
        margin: 0 !important;
        display: flow-root;
        will-change: transform;
      }
      .ws-water-overlay {
        position: absolute !important;
        inset: 0 !important;
        width: 100% !important;
        height: 100% !important;
        pointer-events: none !important;
        z-index: 9999 !important;
        transition: opacity 0.2s ease;
        transform: translate3d(0, 0, 0);
      }
    `;
    document.head.appendChild(style);
  }

  class WaterScroll {
    constructor(selector, options = {}) {
      this.container =
        typeof selector === "string"
          ? document.querySelector(selector)
          : selector;
      if (!this.container || this.container._waterScrollInstance) return;

      const ds = this.container.dataset || {};
      this.isTouch =
        "ontouchstart" in window || navigator.maxTouchPoints > 0;

      this.options = {
        direction:
          (options.direction || ds.direction || "up").toLowerCase() === "down"
            ? "down"
            : "up",
        scrollPerSection:
          options.scrollPerSection ?? (Number(ds.scrollPerSection) || 120),
        // Mobile par 1 = direct native touch sync (zero lag), desktop par smooth lerp
        smoothness:
          options.smoothness ??
          (Number(ds.smoothness) || (this.isTouch ? 1 : 0.09)),
        waveHeight: options.waveHeight ?? (Number(ds.waveHeight) || 0.018),
        waveSpeed: options.waveSpeed ?? (Number(ds.waveSpeed) || 0.025),
        // Mobile par kam vertices = fast 60fps
        segments:
          options.segments ??
          (Number(ds.segments) || (this.isTouch ? 14 : 26)),
        autoColor: options.autoColor ?? ds.autoColor !== "false",
        waterColor:
          options.waterColor || ds.waterColor || "rgba(255, 255, 255, 0.35)",
        foamColor:
          options.foamColor || ds.foamColor || "rgba(255, 255, 255, 0.85)",
      };

      this.targetScroll = 0;
      this.currentScroll = 0;
      this.maxScroll = 0;
      this.vh = window.innerHeight;
      this.vw = window.innerWidth;
      this.time = 0;
      this.items = [];
      this.rafId = null;
      this.uid = Math.random().toString(36).slice(2, 7);

      this.handleScroll = this.onScroll.bind(this);
      this.handleResize = this.onResize.bind(this);
      this.animateLoop = this.animate.bind(this);

      injectStyles();
      this.init();
      this.container._waterScrollInstance = this;
    }

    extractSectionColor(section, alpha = 0.55) {
      const style = window.getComputedStyle(section);
      const bgColor = style.backgroundColor;

      if (
        bgColor &&
        bgColor !== "rgba(0, 0, 0, 0)" &&
        bgColor !== "transparent"
      ) {
        const match = bgColor.match(/\d+/g);
        if (match && match.length >= 3) {
          return `rgba(${match[0]}, ${match[1]}, ${match[2]}, ${alpha})`;
        }
      }

      const bgImage = style.backgroundImage;
      if (bgImage && bgImage.includes("gradient")) {
        const rgbMatch = bgImage.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        if (rgbMatch) {
          return `rgba(${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}, ${alpha})`;
        }
      }

      return null;
    }

    init() {
      this.container.classList.add("ws-container");

      this.sections = Array.from(this.container.children).filter(
        (el) => !["SCRIPT", "STYLE", "LINK"].includes(el.tagName)
      );

      if (this.sections.length < 2) {
        console.warn("WaterScroll: Kam se kam 2 sections chahiye.");
        return;
      }

      this.stage = document.createElement("div");
      this.stage.className = "ws-stage";

      this.sections.forEach((section, index) => {
        const autoColor = this.options.autoColor
          ? this.extractSectionColor(section, 0.55)
          : null;

        const secDir = section.dataset.direction
          ? section.dataset.direction.toLowerCase() === "down"
            ? "down"
            : "up"
          : this.options.direction;

        const clipLayer = document.createElement("div");
        clipLayer.className = "ws-clip-layer";
        clipLayer.style.zIndex = index + 1;

        if (index > 0) {
          clipLayer.style.visibility = "hidden";
          clipLayer.style.pointerEvents = "none";
        }

        section.classList.add("ws-section");
        clipLayer.appendChild(section);
        this.stage.appendChild(clipLayer);

        this.items.push({
          index,
          section,
          clipLayer,
          direction: secDir,
          waterColor: section.dataset.waterColor || autoColor || null,
          revealStart: 0,
          revealDist: 0,
          scrollStart: 0,
          internalScroll: 0,
          lastState: index === 0 ? "full" : "hidden",
          lastLocalY: -1,
        });
      });

      // Lightweight Water Overlay (No heavy SVG filter)
      const svgNS = "http://www.w3.org/2000/svg";
      this.overlaySvg = document.createElementNS(svgNS, "svg");
      this.overlaySvg.setAttribute("class", "ws-water-overlay");
      this.overlaySvg.setAttribute("viewBox", "0 0 100 100");
      this.overlaySvg.setAttribute("preserveAspectRatio", "none");
      this.overlaySvg.style.opacity = "0";

      this.backWavePath = document.createElementNS(svgNS, "path");
      this.backWavePath.setAttribute("fill", this.options.waterColor);

      this.foamLinePath = document.createElementNS(svgNS, "path");
      this.foamLinePath.setAttribute("fill", "none");
      this.foamLinePath.setAttribute("stroke", this.options.foamColor);
      this.foamLinePath.setAttribute("stroke-width", "0.45");

      this.overlaySvg.appendChild(this.backWavePath);
      this.overlaySvg.appendChild(this.foamLinePath);
      this.stage.appendChild(this.overlaySvg);

      this.container.appendChild(this.stage);

      if (typeof ResizeObserver !== "undefined") {
        this.resizeObserver = new ResizeObserver(() => this.updateLayout());
        this.sections.forEach((sec) => this.resizeObserver.observe(sec));
      }

      window.addEventListener("scroll", this.handleScroll, { passive: true });
      window.addEventListener("resize", this.handleResize);

      this.updateLayout();
      this.onScroll();
      this.currentScroll = this.targetScroll;
      this.animate();
    }

    updateLayout() {
      this.vh = window.innerHeight;
      this.stage.style.height = `${this.vh}px`;

      const revealDist = (this.options.scrollPerSection / 100) * this.vh;
      let cursor = 0;

      this.items.forEach((item, i) => {
        if (i > 0) {
          item.revealStart = cursor;
          item.revealDist = revealDist;
          cursor += revealDist;
        } else {
          item.revealStart = 0;
          item.revealDist = 0;
        }

        const contentHeight = item.section.scrollHeight;
        item.internalScroll = Math.max(0, contentHeight - this.vh);
        item.scrollStart = cursor;
        cursor += item.internalScroll;
      });

      this.maxScroll = cursor;
      this.container.style.height = `${this.maxScroll + this.vh}px`;
      this.onScroll();
    }

    onResize() {
      const widthChanged = window.innerWidth !== this.vw;
      const majorHeightChange = Math.abs(window.innerHeight - this.vh) > 150;
      if (widthChanged || majorHeightChange) {
        this.vw = window.innerWidth;
        this.updateLayout();
      }
    }

    onScroll() {
      const rect = this.container.getBoundingClientRect();
      const vh = window.innerHeight;

      if (rect.top > 0) {
        this.stage.classList.remove("ws-pinned", "ws-bottom");
      } else if (rect.bottom <= vh) {
        this.stage.classList.remove("ws-pinned");
        this.stage.classList.add("ws-bottom");
      } else {
        this.stage.classList.remove("ws-bottom");
        this.stage.classList.add("ws-pinned");
      }

      this.targetScroll = Math.max(0, Math.min(this.maxScroll, -rect.top));
    }

    buildWavePoints(baseY, amplitude, phaseOffset = 0) {
      const points = [];
      const { segments } = this.options;

      for (let i = 0; i <= segments; i++) {
        const x = i / segments;
        const wave1 = Math.sin(
          x * Math.PI * 3.0 + this.time * 2.2 + phaseOffset
        );
        const wave2 =
          Math.sin(x * Math.PI * 5.5 - this.time * 1.6 + phaseOffset) * 0.5;
        const y = baseY + (wave1 + wave2) * amplitude;
        points.push({ x, y });
      }
      return points;
    }

    animate() {
      this.time += this.options.waveSpeed;

      if (this.options.smoothness >= 1) {
        this.currentScroll = this.targetScroll;
      } else {
        const diff = this.targetScroll - this.currentScroll;
        this.currentScroll += diff * this.options.smoothness;
      }

      let activeWaveDrawn = false;

      this.items.forEach((item) => {
        const {
          index,
          section,
          clipLayer,
          direction,
          waterColor,
          revealStart,
          revealDist,
          scrollStart,
          internalScroll,
        } = item;

        // 1. Tall section internal scroll (sirf change hone par update karo)
        const localY =
          internalScroll > 0
            ? Math.max(
                0,
                Math.min(internalScroll, this.currentScroll - scrollStart)
              )
            : 0;

        if (Math.abs(localY - item.lastLocalY) > 0.1) {
          section.style.transform = `translate3d(0, ${-localY.toFixed(1)}px, 0)`;
          item.lastLocalY = localY;
        }

        // 2. Water wave reveal using GPU-fast CSS polygon()
        if (index > 0) {
          const p =
            revealDist > 0
              ? Math.max(
                  0,
                  Math.min(1, (this.currentScroll - revealStart) / revealDist)
                )
              : 1;

          // Fully hidden -> skip heavy DOM work
          if (p <= 0.002) {
            if (item.lastState !== "hidden") {
              clipLayer.style.visibility = "hidden";
              clipLayer.style.pointerEvents = "none";
              clipLayer.style.clipPath = "none";
              item.lastState = "hidden";
            }
            return;
          }

          // Fully revealed -> remove clipPath completely for max scroll FPS
          if (p >= 0.998) {
            if (item.lastState !== "full") {
              clipLayer.style.visibility = "visible";
              clipLayer.style.pointerEvents = "auto";
              clipLayer.style.clipPath = "none";
              item.lastState = "full";
            }
            return;
          }

          // Actively transitioning
          if (item.lastState !== "active") {
            clipLayer.style.visibility = "visible";
            clipLayer.style.pointerEvents = "auto";
            item.lastState = "active";
          }

          activeWaveDrawn = true;
          const isDown = direction === "down";
          const edgeFade = Math.sin(p * Math.PI);
          const amplitude = this.options.waveHeight * edgeFade;
          const baseY = isDown ? -0.05 + p * 1.1 : 1.05 - p * 1.1;

          const pts = this.buildWavePoints(baseY, amplitude);

          // Build CSS polygon() string (much faster than SVG clipPath on mobile)
          const anchorY = isDown ? "0%" : "100%";
          let poly = `0% ${anchorY}`;
          for (let i = 0; i < pts.length; i++) {
            poly += `, ${(pts[i].x * 100).toFixed(1)}% ${(pts[i].y * 100).toFixed(1)}%`;
          }
          poly += `, 100% ${anchorY}`;
          clipLayer.style.clipPath = `polygon(${poly})`;

          // Update water surface overlay
          this.overlaySvg.style.opacity = "1";
          this.backWavePath.setAttribute(
            "fill",
            waterColor || this.options.waterColor
          );

          const crestOffset = isDown ? 0.016 * edgeFade : -0.016 * edgeFade;
          const backPts = this.buildWavePoints(
            baseY + crestOffset,
            amplitude * 1.25,
            1.4
          );

          let ribbonD = `M 0,${(backPts[0].y * 100).toFixed(1)}`;
          for (let i = 1; i < backPts.length; i++) {
            ribbonD += ` L ${(backPts[i].x * 100).toFixed(1)},${(
              backPts[i].y * 100
            ).toFixed(1)}`;
          }
          for (let i = pts.length - 1; i >= 0; i--) {
            ribbonD += ` L ${(pts[i].x * 100).toFixed(1)},${(
              pts[i].y * 100
            ).toFixed(1)}`;
          }
          ribbonD += " Z";
          this.backWavePath.setAttribute("d", ribbonD);

          let lineD = `M 0,${(pts[0].y * 100).toFixed(1)}`;
          for (let i = 1; i < pts.length; i++) {
            lineD += ` L ${(pts[i].x * 100).toFixed(1)},${(
              pts[i].y * 100
            ).toFixed(1)}`;
          }
          this.foamLinePath.setAttribute("d", lineD);
        }
      });

      if (!activeWaveDrawn && this.overlaySvg.style.opacity !== "0") {
        this.overlaySvg.style.opacity = "0";
      }

      this.rafId = requestAnimationFrame(this.animateLoop);
    }

    destroy() {
      if (this.rafId) cancelAnimationFrame(this.rafId);
      if (this.resizeObserver) this.resizeObserver.disconnect();
      window.removeEventListener("scroll", this.handleScroll);
      window.removeEventListener("resize", this.handleResize);

      this.items.forEach(({ section }) => {
        section.classList.remove("ws-section");
        section.style.transform = "";
        this.container.appendChild(section);
      });

      this.stage?.remove();
      this.container.classList.remove("ws-container");
      this.container.style.height = "";
      delete this.container._waterScrollInstance;
    }
  }

  function autoInit() {
    document.querySelectorAll("[data-water-scroll]").forEach((el) => {
      new WaterScroll(el);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", autoInit);
  } else {
    autoInit();
  }

  return WaterScroll;
});
