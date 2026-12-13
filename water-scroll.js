/*!
 * WaterScroll.js v2.1.0
 * Plug-and-play liquid section reveal library
 * Supports direction (up/down), tall (>100vh) sections, auto-color & mobile pinning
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
        transform: translateZ(0);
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
      .ws-svg-defs {
        position: absolute !important;
        width: 0 !important;
        height: 0 !important;
        pointer-events: none !important;
      }
      .ws-water-overlay {
        position: absolute !important;
        inset: 0 !important;
        width: 100% !important;
        height: 100% !important;
        pointer-events: none !important;
        z-index: 9999 !important;
        transition: opacity 0.25s ease;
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
      const isTouch =
        "ontouchstart" in window || navigator.maxTouchPoints > 0;

      this.options = {
        direction:
          (options.direction || ds.direction || "up").toLowerCase() === "down"
            ? "down"
            : "up",
        scrollPerSection:
          options.scrollPerSection ?? (Number(ds.scrollPerSection) || 120),
        smoothness:
          options.smoothness ??
          (Number(ds.smoothness) || (isTouch ? 0.25 : 0.09)),
        waveHeight: options.waveHeight ?? (Number(ds.waveHeight) || 0.018),
        waveSpeed: options.waveSpeed ?? (Number(ds.waveSpeed) || 0.025),
        segments: options.segments ?? (Number(ds.segments) || 30),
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

      const svgNS = "http://www.w3.org/2000/svg";
      this.defsSvg = document.createElementNS(svgNS, "svg");
      this.defsSvg.setAttribute("class", "ws-svg-defs");
      const defs = document.createElementNS(svgNS, "defs");

      // Default water gradient
      const gradId = `ws-grad-${this.uid}`;
      const grad = document.createElementNS(svgNS, "linearGradient");
      grad.setAttribute("id", gradId);
      grad.setAttribute("x1", "0%");
      grad.setAttribute("y1", "0%");
      grad.setAttribute("x2", "0%");
      grad.setAttribute("y2", "100%");

      const s1 = document.createElementNS(svgNS, "stop");
      s1.setAttribute("offset", "0%");
      s1.setAttribute("stop-color", this.options.foamColor);
      s1.setAttribute("stop-opacity", "0.65");

      const s2 = document.createElementNS(svgNS, "stop");
      s2.setAttribute("offset", "100%");
      s2.setAttribute("stop-color", this.options.waterColor);
      s2.setAttribute("stop-opacity", "0.35");

      grad.appendChild(s1);
      grad.appendChild(s2);
      defs.appendChild(grad);

      // Subtle rim shadow
      const glowId = `ws-glow-${this.uid}`;
      const filter = document.createElementNS(svgNS, "filter");
      filter.setAttribute("id", glowId);
      filter.setAttribute("x", "-10%");
      filter.setAttribute("y", "-50%");
      filter.setAttribute("width", "120%");
      filter.setAttribute("height", "200%");

      const dropShadow = document.createElementNS(svgNS, "feDropShadow");
      dropShadow.setAttribute("dx", "0");
      dropShadow.setAttribute("dy", "0.4");
      dropShadow.setAttribute("stdDeviation", "0.45");
      dropShadow.setAttribute("flood-color", "rgba(0, 0, 0, 0.28)");

      filter.appendChild(dropShadow);
      defs.appendChild(filter);
      this.defsSvg.appendChild(defs);

      // Wrap every section in a viewport-sized clip layer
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

        section.classList.add("ws-section");
        clipLayer.appendChild(section);
        this.stage.appendChild(clipLayer);

        let path = null;
        if (index > 0) {
          const clipId = `ws-clip-${this.uid}-${index}`;
          const clipPath = document.createElementNS(svgNS, "clipPath");
          clipPath.setAttribute("id", clipId);
          clipPath.setAttribute("clipPathUnits", "objectBoundingBox");

          path = document.createElementNS(svgNS, "path");
          clipPath.appendChild(path);
          defs.appendChild(clipPath);

          clipLayer.style.clipPath = `url(#${clipId})`;
          clipLayer.style.webkitClipPath = `url(#${clipId})`;
        }

        this.items.push({
          index,
          section,
          clipLayer,
          path,
          direction: secDir,
          waterColor: section.dataset.waterColor || autoColor || null,
          revealStart: 0,
          revealDist: 0,
          scrollStart: 0,
          internalScroll: 0,
        });
      });

      // Water surface overlay
      this.overlaySvg = document.createElementNS(svgNS, "svg");
      this.overlaySvg.setAttribute("class", "ws-water-overlay");
      this.overlaySvg.setAttribute("viewBox", "0 0 100 100");
      this.overlaySvg.setAttribute("preserveAspectRatio", "none");

      this.backWavePath = document.createElementNS(svgNS, "path");
      this.defaultGradFill = `url(#${gradId})`;
      this.backWavePath.setAttribute("fill", this.defaultGradFill);

      this.foamLinePath = document.createElementNS(svgNS, "path");
      this.foamLinePath.setAttribute("fill", "none");
      this.foamLinePath.setAttribute("stroke", this.options.foamColor);
      this.foamLinePath.setAttribute("stroke-width", "0.45");
      this.foamLinePath.setAttribute("filter", `url(#${glowId})`);

      this.overlaySvg.appendChild(this.backWavePath);
      this.overlaySvg.appendChild(this.foamLinePath);
      this.stage.appendChild(this.overlaySvg);

      this.container.appendChild(this.defsSvg);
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
      const majorHeightChange = Math.abs(window.innerHeight - this.vh) > 120;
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

      const diff = this.targetScroll - this.currentScroll;
      this.currentScroll += diff * this.options.smoothness;

      let activeWaveDrawn = false;

      this.items.forEach((item) => {
        const {
          index,
          section,
          clipLayer,
          path,
          direction,
          waterColor,
          revealStart,
          revealDist,
          scrollStart,
          internalScroll,
        } = item;

        // 1. Tall section internal vertical scroll
        if (internalScroll > 0) {
          const localY = Math.max(
            0,
            Math.min(internalScroll, this.currentScroll - scrollStart)
          );
          section.style.transform = `translate3d(0, ${-localY.toFixed(2)}px, 0)`;
        } else {
          section.style.transform = "translate3d(0, 0, 0)";
        }

        // 2. Water wave clip reveal (up = bottom-to-top, down = top-to-bottom)
        if (index > 0 && path) {
          const p =
            revealDist > 0
              ? Math.max(
                  0,
                  Math.min(1, (this.currentScroll - revealStart) / revealDist)
                )
              : 1;

          clipLayer.style.pointerEvents = p > 0.02 ? "auto" : "none";
          clipLayer.style.visibility = p > 0.001 ? "visible" : "hidden";

          const isDown = direction === "down";
          const edgeFade = Math.sin(p * Math.PI);
          const amplitude = this.options.waveHeight * edgeFade;

          // Up: bottom (1.06) -> top (-0.06) | Down: top (-0.06) -> bottom (1.06)
          const baseY = isDown ? -0.06 + p * 1.12 : 1.06 - p * 1.12;
          const pts = this.buildWavePoints(baseY, amplitude);

          // Anchor edge: 0 (top) for "down", 1 (bottom) for "up"
          const anchorY = isDown ? 0 : 1;
          let d = `M 0,${anchorY} L 0,${pts[0].y.toFixed(4)}`;
          for (let i = 1; i < pts.length; i++) {
            d += ` L ${pts[i].x.toFixed(4)},${pts[i].y.toFixed(4)}`;
          }
          d += ` L 1,${anchorY} Z`;
          path.setAttribute("d", d);

          if (p > 0.005 && p < 0.995) {
            activeWaveDrawn = true;
            this.overlaySvg.style.opacity = "1";
            this.backWavePath.setAttribute(
              "fill",
              waterColor || this.defaultGradFill
            );

            // Leading translucent water crest flips direction automatically
            const crestOffset = isDown
              ? 0.016 * edgeFade
              : -0.016 * edgeFade;

            const backPts = this.buildWavePoints(
              baseY + crestOffset,
              amplitude * 1.25,
              1.4
            );

            let ribbonD = `M 0,${(backPts[0].y * 100).toFixed(2)}`;
            for (let i = 1; i < backPts.length; i++) {
              ribbonD += ` L ${(backPts[i].x * 100).toFixed(2)},${(
                backPts[i].y * 100
              ).toFixed(2)}`;
            }
            for (let i = pts.length - 1; i >= 0; i--) {
              ribbonD += ` L ${(pts[i].x * 100).toFixed(2)},${(
                pts[i].y * 100
              ).toFixed(2)}`;
            }
            ribbonD += " Z";
            this.backWavePath.setAttribute("d", ribbonD);

            let lineD = `M 0,${(pts[0].y * 100).toFixed(2)}`;
            for (let i = 1; i < pts.length; i++) {
              lineD += ` L ${(pts[i].x * 100).toFixed(2)},${(
                pts[i].y * 100
              ).toFixed(2)}`;
            }
            this.foamLinePath.setAttribute("d", lineD);
          }
        }
      });

      if (!activeWaveDrawn) {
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
      this.defsSvg?.remove();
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
