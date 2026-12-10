'use strict';
/**
 * WebGPU-accelerated browser renderer.
 *
 * Architecture (low load by design):
 *  - Scenes are drawn with the exact same Canvas2D character engine as
 *    the fallback renderer (BrowserRender._internals), into two reused
 *    offscreen canvases at the quality-capped internal resolution
 *    (High 1080x1920, Balanced 720x1280, Lite 540x960 for 9:16).
 *  - Each frame uploads the current scene canvas (and the incoming
 *    scene only while a transition is active) to pre-allocated GPU
 *    textures via copyExternalImageToTexture, then one fullscreen
 *    triangle pass composites them: template transition
 *    (fade/slide/zoom/wipe), palette glow, drifting particles,
 *    vignette, subtle colour grade and optional grain.
 *  - Buffers, textures, sampler, pipeline and bind group are created
 *    once and reused; the per-frame uniform update writes into a
 *    pre-allocated Float32Array. No per-frame allocations in the hot
 *    loop beyond the command encoder the API requires.
 *  - Capture, voiceover mixing, 30fps pacing, hidden-tab pause and
 *    chunked upload are shared with the Canvas2D renderer through
 *    BrowserRender._internals.recordCanvas, so behaviour is identical.
 *
 * Fallback chain (renderWithFallback): WebGPU -> Canvas2D characters
 * -> template cards (engine:'template' on the Canvas2D path). The
 * result always reports which renderer actually produced the video.
 */
(function () {
  const TRANSITION_CODES = { fade: 0, slide: 1, zoom: 2, wipe: 3, none: 4 };

  // Effect strength per quality: Lite drops particles/grain entirely.
  const EFFECTS = {
    high: { glow: 0.35, particles: 0.5, grain: 0.015, vignette: 0.32 },
    balanced: { glow: 0.25, particles: 0.3, grain: 0.008, vignette: 0.28 },
    lite: { glow: 0.15, particles: 0, grain: 0, vignette: 0.22 },
  };

  function effectParams(quality) {
    return EFFECTS[String(quality || 'balanced').toLowerCase()] || EFFECTS.balanced;
  }

  function transitionStyleCode(style) {
    const code = TRANSITION_CODES[String(style || 'fade').toLowerCase()];
    return code === undefined ? 0 : code;
  }

  /** '#rrggbb' (or '#rgb') -> [r, g, b] floats 0..1. */
  function hexToRgb(hex, fallback) {
    const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(String(hex || '').trim());
    if (!m) return fallback || [0.49, 0.36, 1];
    let h = m[1];
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  function isSupportedWith(nav) {
    return Boolean(nav && nav.gpu && typeof nav.gpu.requestAdapter === 'function');
  }

  function isSupported() {
    return typeof navigator !== 'undefined' && isSupportedWith(navigator);
  }

  /**
   * Probe WebGPU with an injectable navigator (for tests). Never
   * throws: returns { supported, reason?, adapter?, device? }.
   */
  async function detectWith(nav) {
    if (!isSupportedWith(nav)) return { supported: false, reason: 'no-webgpu' };
    try {
      const adapter = await nav.gpu.requestAdapter({ powerPreference: 'low-power' });
      if (!adapter) return { supported: false, reason: 'no-adapter' };
      const device = await adapter.requestDevice();
      if (!device) return { supported: false, reason: 'no-device' };
      return { supported: true, adapter, device };
    } catch (err) {
      return { supported: false, reason: 'error', message: String(err && err.message || err) };
    }
  }

  let detectCache = null;
  function detect() {
    if (!detectCache) {
      detectCache = detectWith(typeof navigator !== 'undefined' ? navigator : null)
        .then((result) => {
          if (result.device && result.device.lost) {
            result.device.lost.then(() => { detectCache = null; }).catch(() => {});
          }
          return result;
        });
    }
    return detectCache;
  }

  function unavailableError(reason) {
    const err = new Error('WebGPU is not available in this browser (' + reason + '). '
      + 'Falling back to the Canvas renderer.');
    err.code = 'WEBGPU_UNAVAILABLE';
    err.reason = reason;
    return err;
  }

  const SHADER = /* wgsl */ `
    struct Uniforms {
      time: f32,
      transition: f32,
      style: f32,
      aspect: f32,
      accent: vec4f,
      accent2: vec4f,
      bg: vec4f,
      params: vec4f, // vignette, glow, particles, grain
    };
    @group(0) @binding(0) var<uniform> u: Uniforms;
    @group(0) @binding(1) var texA: texture_2d<f32>;
    @group(0) @binding(2) var texB: texture_2d<f32>;
    @group(0) @binding(3) var samp: sampler;

    struct VsOut {
      @builtin(position) pos: vec4f,
      @location(0) uv: vec2f,
    };

    @vertex
    fn vs(@builtin(vertex_index) i: u32) -> VsOut {
      var p = array<vec2f, 3>(
        vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
      var out: VsOut;
      out.pos = vec4f(p[i], 0.0, 1.0);
      out.uv = vec2f(p[i].x * 0.5 + 0.5, 0.5 - p[i].y * 0.5);
      return out;
    }

    fn hash(p: vec2f) -> f32 {
      return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453);
    }

    @fragment
    fn fs(in: VsOut) -> @location(0) vec4f {
      let uv = in.uv;
      var col = textureSample(texA, samp, uv).rgb;

      // Template transition into the incoming scene texture.
      let tr = u.transition;
      if (tr > 0.001 && u.style < 3.5) {
        var uvB = uv;
        var amt = tr;
        if (u.style > 0.5 && u.style < 1.5) {
          // slide: subtle offset + faster fade
          uvB = uv - vec2f((1.0 - tr) * 0.16, 0.0);
          amt = clamp(tr * 1.6, 0.0, 1.0);
        } else if (u.style > 1.5 && u.style < 2.5) {
          // zoom: incoming settles from 1.05x to 1x
          let scale = 1.05 - 0.05 * tr;
          uvB = (uv - vec2f(0.5)) / scale + vec2f(0.5);
        } else if (u.style > 2.5) {
          // wipe: soft-edged left-to-right reveal
          amt = 1.0 - smoothstep(tr - 0.015, tr + 0.015, uv.x);
        }
        let incoming = textureSample(texB, samp, uvB).rgb;
        col = mix(col, incoming, clamp(amt, 0.0, 1.0));
      }

      // Palette glow: accent top-right, accent2 bottom-left, breathing.
      let breathe = 0.85 + 0.15 * sin(u.time * 0.7);
      let dA = distance(uv * vec2f(u.aspect, 1.0), vec2f(0.85 * u.aspect, 0.08));
      let dB = distance(uv * vec2f(u.aspect, 1.0), vec2f(0.08 * u.aspect, 0.95));
      col += u.accent.rgb * pow(max(0.0, 1.0 - dA), 2.4) * u.params.y * breathe;
      col += u.accent2.rgb * pow(max(0.0, 1.0 - dB), 2.4) * u.params.y * 0.8 * breathe;

      // Drifting sparkle particles (skipped at Lite quality).
      if (u.params.z > 0.001) {
        let p = vec2f(uv.x * u.aspect, uv.y + u.time * 0.008);
        let g = p * 18.0;
        let id = floor(g);
        let f = fract(g) - vec2f(0.5);
        let rnd = hash(id);
        let twinkle = smoothstep(0.32, 0.0, length(f))
          * step(0.93, rnd)
          * (0.5 + 0.5 * sin(u.time * 2.0 + rnd * 40.0));
        col += u.accent2.rgb * twinkle * u.params.z;
      }

      // Subtle colour grade: gentle saturation lift.
      let luma = dot(col, vec3f(0.2126, 0.7152, 0.0722));
      col = mix(vec3f(luma), col, 1.06);

      // Vignette keeps focus centre-frame and captions readable.
      let d = distance(uv, vec2f(0.5));
      col *= 1.0 - u.params.x * smoothstep(0.55, 0.98, d);

      // Optional film grain (High/Balanced only).
      if (u.params.w > 0.0001) {
        col += (hash(uv * vec2f(1920.0, 1080.0) + vec2f(u.time)) - 0.5) * u.params.w;
      }

      return vec4f(clamp(col, vec3f(0.0), vec3f(1.0)), 1.0);
    }
  `;

  /**
   * Render with WebGPU. Throws a coded WEBGPU_UNAVAILABLE error when
   * the GPU path cannot start, so callers can fall back cleanly.
   * opts: same as BrowserRender.renderProjectVideo, plus container.
   */
  async function renderProjectVideo(project, opts = {}) {
    const internals = window.BrowserRender && window.BrowserRender._internals;
    if (!internals) throw unavailableError('canvas-renderer-missing');
    const probe = await detect();
    if (!probe.supported) throw unavailableError(probe.reason || 'unknown');
    const device = probe.device;

    const prepared = await internals.prepareRender(project, opts);
    const { width: W, height: H, scenes, durations, total, plans, engine, template, quality } = prepared;

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    canvas.className = 'browser-render-canvas';
    if (opts.container) {
      opts.container.innerHTML = '';
      opts.container.appendChild(canvas);
    }
    const gpuCtx = canvas.getContext('webgpu');
    if (!gpuCtx) throw unavailableError('no-webgpu-context');
    const format = navigator.gpu.getPreferredCanvasFormat();
    gpuCtx.configure({ device, format, alphaMode: 'opaque' });

    // Offscreen scene canvases (reused every frame).
    const sceneCanvasA = document.createElement('canvas');
    const sceneCanvasB = document.createElement('canvas');
    sceneCanvasA.width = W; sceneCanvasA.height = H;
    sceneCanvasB.width = W; sceneCanvasB.height = H;
    const ctxA = sceneCanvasA.getContext('2d');
    const ctxB = sceneCanvasB.getContext('2d');

    const drawScene = (ctx2d, index, localT, globalProgress) => {
      if (engine === 'template') {
        internals.drawTemplateScene(ctx2d, W, H, scenes[index], index, scenes.length,
          localT, durations[index], project.topic, prepared.subtitleStyle, globalProgress, template);
      } else {
        internals.drawToonScene(ctx2d, W, H, plans[index], scenes.length,
          localT, durations[index], project.topic, prepared.subtitleStyle, globalProgress);
      }
    };

    // Pre-allocated GPU resources, reused for every frame.
    const texUsage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
      | GPUTextureUsage.RENDER_ATTACHMENT;
    const texA = device.createTexture({ size: [W, H], format: 'rgba8unorm', usage: texUsage });
    const texB = device.createTexture({ size: [W, H], format: 'rgba8unorm', usage: texUsage });
    const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    const uniformBuffer = device.createBuffer({
      size: 80,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const module = device.createShaderModule({ code: SHADER });
    const pipeline = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets: [{ format }] },
      primitive: { topology: 'triangle-list' },
    });
    const bindGroup = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: uniformBuffer } },
        { binding: 1, resource: texA.createView() },
        { binding: 2, resource: texB.createView() },
        { binding: 3, resource: sampler },
      ],
    });

    const pal = (template && template.palette) || {};
    const accent = hexToRgb(pal.accent, [0.49, 0.36, 1]);
    const accent2 = hexToRgb(pal.accent2, [0.13, 0.83, 0.93]);
    const bg = hexToRgb(pal.bg && pal.bg[0], [0.04, 0.11, 0.23]);
    const fx = effectParams(quality);
    const uniforms = new Float32Array(20);
    uniforms[3] = W / H;
    uniforms.set([...accent, 1], 4);
    uniforms.set([...accent2, 1], 8);
    uniforms.set([...bg, 1], 12);
    uniforms.set([fx.vignette, fx.glow, fx.particles, fx.grain], 16);

    const drawAt = (elapsed) => {
      const clamped = Math.min(elapsed, total);
      const { index, localT } = internals.sceneAt(prepared, clamped);
      const globalProgress = total > 0 ? clamped / total : 1;
      drawScene(ctxA, index, localT, globalProgress);
      device.queue.copyExternalImageToTexture(
        { source: sceneCanvasA }, { texture: texA }, [W, H]);

      const tr = internals.transitionProgress(
        localT, durations[index], template, index + 1 < scenes.length);
      if (tr) {
        drawScene(ctxB, index + 1, 0, globalProgress);
        device.queue.copyExternalImageToTexture(
          { source: sceneCanvasB }, { texture: texB }, [W, H]);
        uniforms[1] = tr.progress;
        uniforms[2] = transitionStyleCode(tr.style);
      } else {
        uniforms[1] = 0;
        uniforms[2] = 0;
      }
      uniforms[0] = clamped;
      device.queue.writeBuffer(uniformBuffer, 0, uniforms);

      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [{
          view: gpuCtx.getCurrentTexture().createView(),
          loadOp: 'clear',
          clearValue: { r: bg[0], g: bg[1], b: bg[2], a: 1 },
          storeOp: 'store',
        }],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bindGroup);
      pass.draw(3);
      pass.end();
      device.queue.submit([encoder.finish()]);
    };

    try {
      const result = await internals.recordCanvas(
        canvas, prepared, drawAt, { ...opts, rendererLabel: 'webgpu' });
      return { ...result, renderer: 'webgpu' };
    } finally {
      texA.destroy();
      texB.destroy();
      uniformBuffer.destroy();
    }
  }

  /**
   * Full fallback chain. opts.renderer: 'auto' (default) tries
   * WebGPU then Canvas2D; 'webgpu' prefers WebGPU but still falls
   * back rather than failing the video; 'canvas' skips the GPU.
   * opts.engine 'template' selects gradient cards on the Canvas path.
   */
  async function renderWithFallback(project, opts = {}) {
    const wanted = String(opts.renderer || project.options?.renderer || 'auto').toLowerCase();
    if (wanted !== 'canvas') {
      try {
        return await renderProjectVideo(project, opts);
      } catch (err) {
        if (!err || err.code !== 'WEBGPU_UNAVAILABLE') throw err;
        const result = await window.BrowserRender.renderProjectVideo(project, opts);
        return {
          ...result,
          fallbackFrom: 'webgpu',
          fallbackReason: err.reason || 'unavailable',
          forcedFallback: wanted === 'webgpu',
        };
      }
    }
    return window.BrowserRender.renderProjectVideo(project, opts);
  }

  window.WebGPURender = {
    isSupported,
    detect,
    renderProjectVideo,
    renderWithFallback,
    // Pure helpers exposed for tests; harmless in production.
    _test: { hexToRgb, effectParams, transitionStyleCode, detectWith, isSupportedWith },
  };
})();
