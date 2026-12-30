# ChromaField

**Free WebGL2 filmic gradient & optical shader studio in your browser.**

Live studio: **https://chromafield-studio.vercel.app**

ChromaField is an independent, local-first creative studio inspired by modern filmic colour science and tactile glass/print design tools. Everything renders live on your GPU via a 2-pass WebGL2 `RGBA16F` shader pipeline — with perceptual OKLab/OKLCH blending, exact-resolution tiled exports up to 8K+, and seamless looping video capture.

---

## Highlights

- **6 Real-Time WebGL2 Engines (`1–6`)**:
  - **World** — infinite multi-layer OKLab noise worlds explored by panning the canvas
  - **Flow** — domain-warped fluid gradients (`Smooth`, `Silk`, `Ridged`, `Billow`)
  - **Mesh** — interactive multi-point colour meshes with 1–8 draggable handles & reach rings
  - **Linear** — organically warped directional bands with optional mirrored repetition
  - **Radial** — warped radial blooms with a movable centre
  - **Aurora** — luminous angled curtains with `Light on dark` compositing
- **Perceptual Colour Studio**:
  - `Natural` (OKLab) and `Vivid` (OKLCH shortest-arc) interpolation, smooth or stepped transitions
  - 24 curated palettes, 9 algorithmic harmonies with stop locking, 2D SV + Hue picker with `EyeDropper`
  - One-click developer copy: **Hex codes**, **CSS gradient**, **CSS variables**, and **Tailwind colours**
- **9 Resolution-Independent Effects & Seamless Motion**:
  - Analogue **Grain** (mono & colour), **Ribbed glass** refraction, liquid **Sheen & relief**, **Pixel** mosaic, **Split** bands, rotated **Halftone** screen, **Vignette**, 8×8 Bayer **Pixel dither** with square gap, OKLab **Colour correction**, and circular-orbit seamless **Motion** loops (`3–40 s`)
- **26 Studio Presets & Local Favorites**:
  - Curated `Soft`, `Light on dark`, `Liquid`, `Texture`, and `World` libraries with live GPU thumbnails
  - Local `Favorites` persistence with JSON import/export and compressed `?g=` shareable URLs
- **Pin-Sharp Export (`E`)**:
  - 16 frame presets (`Social`, `Wallpaper` up to 8K, `Web & print`) + custom `64–16384 px` dimensions
  - Tiled GPU image export (`0.5×`–`4×`) in `PNG`, `JPG`, `WebP` + real-time seamless `Video loop` (`720p`–`4K`, `30/60 fps`)

---

## Tech Stack

- **UI**: React 19, TypeScript, Vite 6, Lucide Icons, Geist / Geist Mono / Instrument Serif
- **GPU Engine**: Raw WebGL2 (GLSL ES 3.00) 2-pass per-mode `RGBA16F` FBO pipeline
- **URL State**: `fflate` deflate + base64url compressed `?g=` state links

## Local Development

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
npm run preview
```

## Keyboard Shortcuts

| Action | Shortcut |
| --- | --- |
| Generate everything / shape / colours | `G` / `Space` / `C` |
| Switch gradient mode (World → Aurora) | `1` – `6` |
| Play / pause seamless motion | `P` |
| Save to favorites / Export | `S` / `E` |
| Undo / Redo | `⌘Z` / `⇧⌘Z` |
| Frame mask / Focus mode / Sidebars | `F` / `H` / `[` `]` |
| Zoom / Reset view / Shortcuts | `+` `-` / `0` / `?` |

## License

MIT
