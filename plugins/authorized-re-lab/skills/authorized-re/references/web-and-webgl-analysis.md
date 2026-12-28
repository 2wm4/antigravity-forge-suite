# Authorized Web Frontend, API & WebGL Analysis

Use this guide strictly on open-source web apps, your own deployments, or explicitly permitted targets for interoperability, debugging, and architecture study.

## 1. Frontend & State Architecture Analysis
- **Source & Build Inspection**: Start with official repository / TypeScript definitions / source maps when available before inspecting minified bundles.
- **State & Event Flow**: Map component hierarchy, global store mutations (Redux/Zustand/Pinia/Signals), and WebWorker/WASM message boundaries.
- **API Contract Recovery**: Document REST/GraphQL/WebSocket message schemas, pagination cursors, and typed error envelopes from authorized traffic captures or OpenAPI/GraphQL introspection schemas.

## 2. WebGL / WebGPU Rendering Analysis
- Use **Spector.js** (WebGL) or **RenderDoc** (desktop Chromium/Electron with `--disable-gpu-sandbox` on local dev builds) to inspect:
  - Shader uniforms, vertex attribute layouts, draw call ordering, FBO/render-target attachments, and sRGB/Linear color pipeline stages.
- Reproduce mathematical behavior from first principles (refer to `3d-graphics-rigor`) rather than copying proprietary assets or shaders.

## 3. Compliance Boundary
- Never bypass login/auth, WAF, rate limits, paywalls, or CAPTCHA challenges; never scrape unauthorized private user data.
