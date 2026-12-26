# Wave & Optics Playground

An interactive 2D physics playground for light. Build a ray-optics bench from converging and diverging lenses, flat and curved mirrors, glass prisms, and glass blocks, then watch animated rays bend, reflect, and split. Switch to the wave lab to explore double-slit interference and the bright and dark fringes it paints on a detector screen.

**Live Demo:** [https://clayfolks.github.io/wave-optics-lab/](https://clayfolks.github.io/wave-optics-lab/)

## Key Features

### Ray Optics Bench
- **Drag-and-drop elements:** add Converging Lens, Diverging Lens, Prism (equilateral or right-angle), Glass Block, Flat Mirror, and Curved Mirror (concave or convex). Drag any element or the laser source to move it; select an element to edit position, rotation, size, focal length, radius, shape, and material.
- **Light source controls:** parallel beam or point-source fan, 1–15 rays, beam width, fan spread, source angle, and wavelength (400–700 nm) with quick laser-colour swatches.
- **Physically based tracing:** refraction from Snell's law, unpolarised Fresnel reflectance at every glass surface (toggle partial reflections), total internal reflection when the incidence angle exceeds the critical angle, and the law of reflection at mirrors.
- **Dispersion:** White Light mode traces 12 spectral wavelengths. Each material's index at each wavelength comes from Cauchy's equation fitted to its n_d and Abbe number, so a flint-glass prism splits white light into a rainbow and lenses show slight chromatic focal shift.
- **Thin lenses and mirrors:** lenses use the thin-lens deviation with wavelength-dependent focal length; concave mirrors converge parallel rays at f = R ⁄ 2.
- **Live readouts:** interface, n₁ → n₂, incidence, refraction and critical angles, Fresnel reflectance, and TIR status, with the primary interface highlighted on the canvas.
- **Surrounding medium:** air or water.

### Wave Interference Lab
- Animated double-slit / dual-source wave field rendered on canvas, with plane waves before the barrier and circular wavefronts from each slit.
- Sliders for wavelength, slit separation, phase offset, screen distance, and slit width (single-slit diffraction envelope).
- Detector screen with coloured fringes and a live intensity profile graph. Drag across the graph to probe position, intensity, and path difference.
- Readouts for fringe spacing Δy = λL ⁄ d, first-order angle, and central-fringe intensity.

### Everywhere
- **Preset experiments:** Converging Lens Focus, Prism Rainbow Dispersion, Total Internal Reflection, Concave Mirror, Double-Slit Interference, Diverging Lens Spread, and Glass Block Shift. Deep-link with `?preset=<id>`.
- **JSON bench export/import** to save and share benches.
- **Materials table:** Air, Water, Crown Glass, Flint Glass, and Diamond with n_d and Abbe numbers.
- **Offline-ready PWA:** installable, with a service worker and bundled JSON data so GitHub Pages works standalone.
- Dark studio lab design, responsive on desktop and mobile.

## Screenshots

| Converging Lens Focus | Prism Rainbow Dispersion |
| --- | --- |
| ![Parallel rays focused by a converging lens](docs/screenshots/converging-lens.png) | ![White light split into a rainbow by a flint-glass prism](docs/screenshots/prism-rainbow.png) |

| Total Internal Reflection | Double-Slit Interference |
| --- | --- |
| ![Total internal reflection inside a right-angle prism](docs/screenshots/total-internal-reflection.png) | ![Double-slit interference field with fringe profile](docs/screenshots/double-slit.png) |

| Mobile Viewport |
| --- |
| <img src="docs/screenshots/mobile.png" alt="Mobile view" width="320"> |

## Stack & Project Structure

- `web/` — Zero-build HTML5, CSS3, and vanilla JavaScript (ES modules) PWA: `index.html`, `styles.css`, `app.js`, `optics.js` (physics core), `manifest.webmanifest`, `sw.js`, `icons/`, and a `data/` copy of the JSON files.
- `data/` — Canonical JSON datasets: `presets.json` (optical bench experiments) and `materials.json` (refractive indices n and Abbe dispersion numbers).
- `api/` — Lightweight Node.js RESTful API (`server.js`, built-in `http`, zero dependencies).
- `mobile/` — React Native (Expo) app with optical presets, a Snell's law & focal-length calculator, and a material refractive-index explorer.
- `tests/` — Node built-in test runner checks for the physics core, REST API, data files, and PWA files.

## REST API

| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `/api/health` | Service status |
| GET | `/api/presets` | All presets (optional `?mode=rays` or `?mode=waves`) |
| GET | `/api/presets/:id` | One preset |
| GET | `/api/materials` | Materials with n at `?wavelengthNm=` and critical angle to air |
| POST | `/api/snell` | Refraction, critical angle, TIR, and Fresnel reflectance; or double-slit interference |
| POST | `/api/trace` | Trace a bench (`presetId` or `bench`) and return ray segments |

```bash
curl -X POST http://localhost:3000/api/snell \
  -H "Content-Type: application/json" \
  -d '{"material1":"crown-glass","material2":"air","angleDeg":45}'

curl -X POST http://localhost:3000/api/snell \
  -H "Content-Type: application/json" \
  -d '{"calculation":"interference","wavelengthNm":550,"slitSeparationUm":100,"screenDistanceMm":1000}'
```

## Running Locally

### Web app + REST API
```bash
npm start
# Open http://localhost:3000
```

### Tests
```bash
npm test
```

### Sync JSON data (after editing `data/`)
```bash
npm run sync
```

### React Native (Expo) mobile app
```bash
cd mobile
npm install
npm start
```

## Free vs. Pro

Wave & Optics Lab is free for its core features (about 25% of the features). Pro unlocks the rest with a ClayFolks license key.

- [$4.99 Wave & Optics Lab Pro License](https://payhip.com/b/neXRg)
- [$24.99 ClayFolks Bundle 2 (10 New Apps)](https://payhip.com/b/SZ2GI)
- [$29.99 ClayFolks All-Access Pass](https://payhip.com/b/DQT94)

To activate, click **Unlock Pro** in the app and paste the license key from your Payhip download. The key is checked on your device, and Pro stays unlocked in that browser until you click **Clear / Lock**.

## License

MIT License — see [LICENSE](LICENSE) for details. Copyright (c) 2026 ClayFolks.
