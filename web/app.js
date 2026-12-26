// Made by Farbod Yekta.
/**
 * Wave & Optics Playground — web app.
 * Zero-build ES module: canvas ray-optics bench + double-slit interference lab.
 */
import {
  traceBench,
  elementGeometry,
  hitElement,
  wavelengthToRGB,
  wavelengthToCSS,
  spectrumName,
  refractiveIndex,
  doubleSlit,
  LAMBDA_D,
} from "./optics.js";

const BENCH_W = 1000;
const BENCH_H = 620;
const BOUNDS = { minX: -40, minY: -40, maxX: BENCH_W + 40, maxY: BENCH_H + 40 };
const DEG = Math.PI / 180;

const $ = (id) => document.getElementById(id);
const canvas = $("canvas");
const ctx = canvas.getContext("2d");

const ELEMENT_TYPES = [
  { type: "converging-lens", label: "Convex Lens" },
  { type: "diverging-lens", label: "Concave Lens" },
  { type: "prism", label: "Prism" },
  { type: "glass-block", label: "Glass Block" },
  { type: "flat-mirror", label: "Flat Mirror" },
  { type: "curved-mirror", label: "Curved Mirror" },
];
const TYPE_NAMES = {
  "converging-lens": "Converging (Convex) Lens",
  "diverging-lens": "Diverging (Concave) Lens",
  prism: "Glass Prism",
  "glass-block": "Glass Block",
  "flat-mirror": "Flat Mirror",
  "curved-mirror": "Curved Mirror",
};
const LASER_COLORS = [450, 488, 532, 589, 633, 670];

// ---------- ClayFolks Pro gate ----------
let pro = null;
const FREE_PRESETS = ["converging-lens-focus", "diverging-lens-spread"];
const FREE_ELEMENTS = ["converging-lens", "diverging-lens"];
function isPro() { return Boolean(pro && pro.isUnlocked()); }
function needPro(name) { return pro ? pro.requirePro(name) : false; }
function applyProGating() {
  const locked = !isPro();
  const G = window.ClayFolksGate;
  if (!G) return;
  G.markTab($("tab-waves"), locked);
  for (const chip of document.querySelectorAll("#preset-chips .chip")) {
    const l = locked && !FREE_PRESETS.includes(chip.dataset.id);
    G.markTab(chip, l);
    chip.classList.toggle("cf-locked-item", l);
  }
  for (const b of document.querySelectorAll("#palette .pal-btn")) {
    const l = locked && !FREE_ELEMENTS.includes(b.dataset.type);
    G.markTab(b, l);
    b.classList.toggle("cf-locked-item", l);
  }
  const white = $("in-white").closest("label");
  G.markTab(white, locked);
  G.markTab($("btn-export"), locked);
  G.markTab($("btn-import"), locked);
  G.markTab(document.querySelector("#panel-materials h3"), locked);
  if (locked) G.overlay($("panel-materials"), "Materials & Dispersion Data", "See refractive index and Abbe number for every glass, water and diamond with Pro.");
  else G.removeOverlay($("panel-materials"));
  if (locked && state.mode === "waves") setMode("rays");
  if (locked && state.bench && state.bench.whiteLight) { state.bench.whiteLight = false; $("in-white").checked = false; state.dirty = true; }
}

const state = {
  mode: "rays",
  presetId: null,
  bench: null,
  wave: null,
  selectedId: null,
  placeType: null,
  flowPaused: false,
  time: 0,
  materials: [],
  presets: [],
  trace: null,
  dirty: true,
  view: { scale: 1, ox: 0, oy: 0, w: 0, h: 0, dpr: 1 },
};

// ------------------------------------------------------------ data loading ---
const FALLBACK_MATERIALS = {
  materials: [
    { id: "air", name: "Air", n: 1.000293, abbe: null, color: "#9fb3d9" },
    { id: "water", name: "Water", n: 1.333, abbe: 55.8, color: "#38bdf8" },
    { id: "crown-glass", name: "Crown Glass", n: 1.5168, abbe: 64.17, color: "#a5f3fc" },
    { id: "flint-glass", name: "Flint Glass", n: 1.62, abbe: 36.37, color: "#c4b5fd" },
    { id: "diamond", name: "Diamond", n: 2.417, abbe: 55.3, color: "#f0abfc" },
  ],
};

async function loadJSON(name) {
  const res = await fetch("data/" + name, { cache: "no-cache" });
  if (!res.ok) throw new Error("Failed to load " + name);
  return res.json();
}

function clone(o) { return JSON.parse(JSON.stringify(o)); }

function defaultBench() {
  return {
    ambient: "air",
    whiteLight: false,
    showReflections: true,
    source: { x: 50, y: 310, angle: 0, mode: "parallel", rayCount: 7, beamWidth: 180, spread: 30, wavelengthNm: 532 },
    elements: [],
  };
}
function defaultWave() {
  return { wavelengthNm: 532, slitSeparationUm: 120, phaseOffsetDeg: 0, screenDistanceMm: 1000, slitWidthUm: 0, animate: true };
}

function normalizeBench(b) {
  const d = defaultBench();
  const out = { ...d, ...(b || {}) };
  out.source = { ...d.source, ...((b && b.source) || {}) };
  out.elements = Array.isArray(b && b.elements) ? b.elements.map((e, i) => ({ ...e, id: e.id || "el-" + (i + 1) + "-" + Math.random().toString(36).slice(2, 6) })) : [];
  return out;
}

function materialById(id) {
  return state.materials.find((m) => m.id === id) || state.materials[0];
}
function materialName(id) {
  const m = materialById(id);
  return m ? m.name : id;
}

// ----------------------------------------------------------------- presets ---
function applyPreset(preset, pushUrl = true) {
  if (!isPro() && !FREE_PRESETS.includes(preset.id)) { needPro("The " + preset.name + " experiment"); return; }
  state.presetId = preset.id;
  state.mode = preset.mode === "waves" ? "waves" : "rays";
  if (preset.bench) state.bench = normalizeBench(clone(preset.bench));
  if (preset.wave) state.wave = { ...defaultWave(), ...clone(preset.wave) };
  if (!state.bench) state.bench = normalizeBench(defaultBench());
  if (!state.wave) state.wave = defaultWave();
  state.selectedId = null;
  state.placeType = null;
  $("stage-title").textContent = preset.name;
  $("stage-summary").textContent = preset.summary || "";
  document.querySelectorAll(".chip").forEach((c) => c.classList.toggle("active", c.dataset.id === preset.id));
  setMode(state.mode, false);
  syncControls();
  state.dirty = true;
  if (pushUrl && history.replaceState) history.replaceState(null, "", "?preset=" + encodeURIComponent(preset.id));
}

function setMode(mode, updateTitle = true) {
  if (mode === "waves" && !isPro()) { needPro("Wave Interference Lab"); return; }
  state.mode = mode;
  const rays = mode === "rays";
  $("tab-rays").classList.toggle("active", rays);
  $("tab-waves").classList.toggle("active", !rays);
  $("tab-rays").setAttribute("aria-selected", String(rays));
  $("tab-waves").setAttribute("aria-selected", String(!rays));
  $("panel-rays").classList.toggle("hidden", !rays);
  $("panel-elements").classList.toggle("hidden", !rays);
  $("panel-waves").classList.toggle("hidden", rays);
  $("panel-fringes").classList.toggle("hidden", rays);
  $("ray-tools").style.visibility = rays ? "visible" : "hidden";
  $("canvas-hint").textContent = rays
    ? "Drag elements or the laser to move them · Click an element to edit it"
    : "Drag on the detector graph to probe fringe intensity";
  if (updateTitle) {
    const p = state.presets.find((x) => x.id === state.presetId);
    if (!p || (p.mode === "waves") === rays) {
      $("stage-title").textContent = rays ? "Custom Ray Optics Bench" : "Double-Slit Interference";
      $("stage-summary").textContent = rays
        ? "Add lenses, mirrors, prisms, and glass blocks, then drag them to explore how light bends and reflects."
        : "Adjust wavelength, slit separation, and phase to see how interference fringes change.";
    }
  }
  state.dirty = true;
}

function renderPresetChips() {
  const wrap = $("preset-chips");
  wrap.innerHTML = "";
  for (const p of state.presets) {
    const b = document.createElement("button");
    b.className = "chip";
    b.dataset.id = p.id;
    b.dataset.mode = p.mode;
    b.innerHTML = '<span class="mode-dot"></span>' + p.name;
    b.addEventListener("click", () => applyPreset(p));
    wrap.appendChild(b);
  }
}

// -------------------------------------------------------------- controls ---
function fillMaterialSelects() {
  const amb = $("in-ambient");
  amb.innerHTML = "";
  for (const m of state.materials.filter((m) => ["air", "water"].includes(m.id))) {
    const o = document.createElement("option");
    o.value = m.id; o.textContent = m.name + " (n = " + m.n.toFixed(3) + ")";
    amb.appendChild(o);
  }
}

function renderSwatches() {
  const wrap = $("wl-swatches");
  wrap.innerHTML = "";
  for (const wl of LASER_COLORS) {
    const b = document.createElement("button");
    b.className = "swatch";
    b.dataset.wl = wl;
    b.title = wl + " nm · " + spectrumName(wl);
    b.style.background = wavelengthToCSS(wl);
    b.style.color = wavelengthToCSS(wl, 0.7);
    b.setAttribute("aria-label", wl + " nm");
    b.addEventListener("click", () => {
      state.bench.source.wavelengthNm = wl;
      state.bench.whiteLight = false;
      syncControls();
      state.dirty = true;
    });
    wrap.appendChild(b);
  }
}

function paletteIcon(type) {
  const stroke = "#9fdcff";
  const glass = "rgba(125, 211, 252, 0.35)";
  switch (type) {
    case "converging-lens": return '<svg viewBox="0 0 34 26"><path d="M17 2 C23 8 23 18 17 24 C11 18 11 8 17 2Z" fill="' + glass + '" stroke="' + stroke + '"/></svg>';
    case "diverging-lens": return '<svg viewBox="0 0 34 26"><path d="M12 2 C16 8 16 18 12 24 L22 24 C18 18 18 8 22 2 Z" fill="' + glass + '" stroke="' + stroke + '"/></svg>';
    case "prism": return '<svg viewBox="0 0 34 26"><path d="M17 3 L30 23 L4 23 Z" fill="' + glass + '" stroke="' + stroke + '"/><path d="M22 15 L33 12 M22 17 L33 17 M22 19 L33 22" stroke="#f5c56b" stroke-width="1.2"/></svg>';
    case "glass-block": return '<svg viewBox="0 0 34 26"><rect x="11" y="3" width="12" height="20" fill="' + glass + '" stroke="' + stroke + '"/></svg>';
    case "flat-mirror": return '<svg viewBox="0 0 34 26"><path d="M17 2 L17 24" stroke="#e2e8f0" stroke-width="3"/><path d="M19 4 L23 2 M19 10 L23 8 M19 16 L23 14 M19 22 L23 20" stroke="#94a3b8"/></svg>';
    default: return '<svg viewBox="0 0 34 26"><path d="M22 2 Q10 13 22 24" stroke="#e2e8f0" stroke-width="3" fill="none"/><path d="M24 4 L28 2 M24 22 L28 24" stroke="#94a3b8"/></svg>';
  }
}

function renderPalette() {
  const wrap = $("palette");
  wrap.innerHTML = "";
  for (const t of ELEMENT_TYPES) {
    const b = document.createElement("button");
    b.className = "pal-btn";
    b.dataset.type = t.type;
    b.innerHTML = paletteIcon(t.type) + "<span>" + t.label + "</span>";
    b.title = "Add " + t.label + " to the bench";
    b.addEventListener("click", () => addElement(t.type));
    wrap.appendChild(b);
  }
}

function addElement(type) {
  if (!isPro() && !FREE_ELEMENTS.includes(type)) { needPro(TYPE_NAMES[type] || "This optical element"); return; }
  const n = state.bench.elements.length;
  const base = { id: "el-" + Date.now().toString(36), type, x: 520 + (n % 3) * 40, y: 310, rotation: 0 };
  if (type === "converging-lens" || type === "diverging-lens") Object.assign(base, { height: 250, focalLength: 200, material: "crown-glass" });
  if (type === "prism") Object.assign(base, { size: 230, shape: "equilateral", material: "flint-glass" });
  if (type === "glass-block") Object.assign(base, { width: 170, height: 280, material: "crown-glass" });
  if (type === "flat-mirror") Object.assign(base, { length: 220, rotation: 30 });
  if (type === "curved-mirror") Object.assign(base, { length: 240, radius: 420, concave: true, x: 800 });
  state.bench.elements.push(base);
  state.selectedId = base.id;
  markCustom();
  renderInspector();
  state.dirty = true;
  toast(TYPE_NAMES[type] + " added");
}

function markCustom() {
  document.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
}

function syncControls() {
  const b = state.bench, s = b.source, w = state.wave;
  $("in-rays").value = s.rayCount; $("out-rays").textContent = s.rayCount;
  $("in-beam").value = s.beamWidth; $("out-beam").textContent = Math.round(s.beamWidth);
  $("in-spread").value = s.spread; $("out-spread").textContent = Math.round(s.spread);
  $("in-angle").value = s.angle; $("out-angle").textContent = Math.round(s.angle);
  $("in-wl").value = s.wavelengthNm; $("out-wl").textContent = Math.round(s.wavelengthNm) + " nm · " + spectrumName(s.wavelengthNm);
  $("in-white").checked = !!b.whiteLight;
  $("in-refl").checked = b.showReflections !== false;
  $("in-ambient").value = b.ambient || "air";
  const point = s.mode === "point";
  document.querySelectorAll(".seg-btn").forEach((x) => x.classList.toggle("active", (x.dataset.beam === "point") === point));
  $("row-beam").classList.toggle("hidden", point);
  $("row-spread").classList.toggle("hidden", !point);
  document.querySelectorAll(".swatch").forEach((x) => x.classList.toggle("active", !b.whiteLight && Number(x.dataset.wl) === Math.round(s.wavelengthNm)));

  $("in-wwl").value = w.wavelengthNm; $("out-wwl").textContent = Math.round(w.wavelengthNm) + " nm · " + spectrumName(w.wavelengthNm);
  $("in-sep").value = w.slitSeparationUm; $("out-sep").textContent = Math.round(w.slitSeparationUm) + " µm";
  $("in-phase").value = w.phaseOffsetDeg; $("out-phase").textContent = Math.round(w.phaseOffsetDeg);
  $("in-dist").value = w.screenDistanceMm; $("out-dist").textContent = Math.round(w.screenDistanceMm) + " mm";
  $("in-slitw").value = w.slitWidthUm; $("out-slitw").textContent = w.slitWidthUm > 0 ? Math.round(w.slitWidthUm) + " µm" : "off";
  $("in-animate").checked = w.animate !== false;
  renderInspector();
}

function bindControls() {
  const on = (id, ev, fn) => $(id).addEventListener(ev, fn);
  const src = () => state.bench.source;
  on("in-rays", "input", (e) => { src().rayCount = +e.target.value; markCustom(); syncControls(); state.dirty = true; });
  on("in-beam", "input", (e) => { src().beamWidth = +e.target.value; syncControls(); state.dirty = true; });
  on("in-spread", "input", (e) => { src().spread = +e.target.value; syncControls(); state.dirty = true; });
  on("in-angle", "input", (e) => { src().angle = +e.target.value; markCustom(); syncControls(); state.dirty = true; });
  on("in-wl", "input", (e) => { src().wavelengthNm = +e.target.value; syncControls(); state.dirty = true; });
  on("in-white", "change", (e) => {
    if (!isPro() && e.target.checked) { e.target.checked = false; needPro("White light spectral dispersion"); return; }
    state.bench.whiteLight = e.target.checked; syncControls(); state.dirty = true;
  });
  on("in-refl", "change", (e) => { state.bench.showReflections = e.target.checked; state.dirty = true; });
  on("in-ambient", "change", (e) => { state.bench.ambient = e.target.value; state.dirty = true; });
  document.querySelectorAll(".seg-btn").forEach((btn) => btn.addEventListener("click", () => {
    src().mode = btn.dataset.beam; syncControls(); state.dirty = true;
  }));
  document.querySelectorAll(".mode-tab").forEach((btn) => btn.addEventListener("click", () => setMode(btn.dataset.mode)));

  on("in-wwl", "input", (e) => { state.wave.wavelengthNm = +e.target.value; syncControls(); });
  on("in-sep", "input", (e) => { state.wave.slitSeparationUm = +e.target.value; syncControls(); });
  on("in-phase", "input", (e) => { state.wave.phaseOffsetDeg = +e.target.value; syncControls(); });
  on("in-dist", "input", (e) => { state.wave.screenDistanceMm = +e.target.value; syncControls(); });
  on("in-slitw", "input", (e) => { state.wave.slitWidthUm = +e.target.value; syncControls(); });
  on("in-animate", "change", (e) => { state.wave.animate = e.target.checked; });
  on("btn-wave-reset", "click", () => { state.wave = defaultWave(); waveProbe = null; syncControls(); });

  on("btn-pause", "click", () => {
    state.flowPaused = !state.flowPaused;
    $("btn-pause").textContent = state.flowPaused ? "Resume flow" : "Pause flow";
    $("btn-pause").setAttribute("aria-pressed", String(state.flowPaused));
  });
  on("btn-reset", "click", () => {
    const p = state.presets.find((x) => x.id === state.presetId && x.bench);
    if (p) applyPreset(p, false);
    else { state.bench = normalizeBench(defaultBench()); state.selectedId = null; syncControls(); }
    state.dirty = true;
  });

  on("tab-rays", "click", () => {});
  on("btn-export", "click", exportBench);
  on("btn-import", "click", () => $("file-import").click());
  on("file-import", "change", importBench);

  window.addEventListener("keydown", (e) => {
    if ((e.key === "Delete" || e.key === "Backspace") && state.selectedId && state.mode === "rays" && !/INPUT|SELECT/.test(document.activeElement.tagName)) {
      e.preventDefault();
      deleteSelected();
    }
  });
}

function deleteSelected() {
  state.bench.elements = state.bench.elements.filter((e) => e.id !== state.selectedId);
  state.selectedId = null;
  markCustom();
  renderInspector();
  state.dirty = true;
}

// -------------------------------------------------------------- inspector ---
function renderInspector() {
  const box = $("inspector");
  const el = state.bench && state.bench.elements.find((e) => e.id === state.selectedId);
  if (!el) {
    box.innerHTML = '<p class="muted">Select an element on the bench to edit it, or add one from above.</p>';
    return;
  }
  const glassMats = state.materials.filter((m) => m.id !== "air");
  const num = (key, label, min, max, step) =>
    '<label><span>' + label + '</span><input type="number" data-key="' + key + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + (el[key] ?? 0) + '"></label>';
  let fields = num("x", "X position", -40, 1040, 1) + num("y", "Y position", -40, 660, 1) + num("rotation", "Rotation (°)", -180, 180, 1);
  if (el.type === "converging-lens" || el.type === "diverging-lens") fields += num("focalLength", "Focal length f", 40, 800, 5) + num("height", "Lens height", 60, 500, 5);
  if (el.type === "prism") fields += num("size", "Prism size", 60, 420, 5);
  if (el.type === "glass-block") fields += num("width", "Width", 30, 500, 5) + num("height", "Height", 40, 560, 5);
  if (el.type === "flat-mirror") fields += num("length", "Mirror length", 40, 560, 5);
  if (el.type === "curved-mirror") fields += num("radius", "Radius of curvature R", 80, 1600, 5) + num("length", "Mirror aperture", 40, 560, 5);

  let extra = "";
  if (["converging-lens", "diverging-lens", "prism", "glass-block"].includes(el.type)) {
    extra += '<label style="display:block;margin-top:0.5rem"><span>Material</span><select data-key="material">' +
      glassMats.map((m) => '<option value="' + m.id + '"' + ((el.material || "crown-glass") === m.id ? " selected" : "") + ">" + m.name + " (n = " + m.n.toFixed(3) + ")</option>").join("") +
      "</select></label>";
  }
  if (el.type === "prism") {
    extra += '<label style="display:block;margin-top:0.5rem"><span>Prism shape</span><select data-key="shape">' +
      '<option value="equilateral"' + (el.shape !== "right-angle" ? " selected" : "") + ">Equilateral (60°)</option>" +
      '<option value="right-angle"' + (el.shape === "right-angle" ? " selected" : "") + ">Right-angle (45-45-90)</option></select></label>";
  }
  if (el.type === "curved-mirror") {
    extra += '<label style="display:block;margin-top:0.5rem"><span>Mirror type</span><select data-key="concave">' +
      '<option value="true"' + (el.concave !== false ? " selected" : "") + ">Concave (converging)</option>" +
      '<option value="false"' + (el.concave === false ? " selected" : "") + ">Convex (diverging)</option></select></label>";
    extra += '<p class="formula">Focal length f = R ⁄ 2 = ' + (Math.abs(el.radius || 420) / 2).toFixed(0) + " units</p>";
  }
  if (el.type === "converging-lens" || el.type === "diverging-lens") {
    extra += '<p class="formula">Parallel rays ' + (el.type === "converging-lens" ? "meet at" : "appear to come from") + " F, " + Math.abs(el.focalLength) + " units from the lens.</p>";
  }

  box.innerHTML = "<h4>" + TYPE_NAMES[el.type] + '</h4><div class="grid2">' + fields + "</div>" + extra +
    '<div class="btn-row"><button class="btn small" id="btn-dup">Duplicate</button><button class="btn small danger" id="btn-del">Delete</button></div>';

  box.querySelectorAll("[data-key]").forEach((input) => {
    input.addEventListener("input", () => {
      const key = input.dataset.key;
      if (key === "material" || key === "shape") el[key] = input.value;
      else if (key === "concave") el.concave = input.value === "true";
      else {
        const v = Number(input.value);
        if (!Number.isFinite(v)) return;
        el[key] = key === "focalLength" ? Math.abs(v) : v;
      }
      markCustom();
      state.dirty = true;
      if (key === "radius" && el.type === "curved-mirror") {
        const f = box.querySelector(".formula");
        if (f) f.textContent = "Focal length f = R ⁄ 2 = " + (Math.abs(el.radius) / 2).toFixed(0) + " units";
      }
    });
  });
  $("btn-del").addEventListener("click", deleteSelected);
  $("btn-dup").addEventListener("click", () => {
    const copy = { ...clone(el), id: "el-" + Date.now().toString(36), x: el.x + 40, y: el.y + 30 };
    state.bench.elements.push(copy);
    state.selectedId = copy.id;
    renderInspector();
    state.dirty = true;
  });
}

// --------------------------------------------------------- export/import ---
function exportBench() {
  if (!isPro()) { needPro("Export JSON"); return; }
  const payload = {
    format: "wave-optics-lab-bench",
    version: 1,
    mode: state.mode,
    presetId: state.presetId,
    bench: state.bench,
    wave: state.wave,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "wave-optics-bench.json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast("Bench exported as JSON");
}

async function importBench(e) {
  if (!isPro()) { needPro("Import JSON"); e.target.value = ""; return; }
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const bench = data.bench || (Array.isArray(data.elements) ? data : null);
    if (bench) state.bench = normalizeBench(bench);
    if (data.wave) state.wave = { ...defaultWave(), ...data.wave };
    if (!bench && !data.wave) throw new Error("No bench or wave data found");
    state.selectedId = null;
    markCustom();
    setMode(data.mode === "waves" ? "waves" : bench ? "rays" : "waves");
    $("stage-title").textContent = "Imported Bench";
    $("stage-summary").textContent = "Loaded from " + file.name + ".";
    syncControls();
    state.dirty = true;
    toast("Bench imported");
  } catch (err) {
    toast("Could not import: " + err.message);
  }
  e.target.value = "";
}

let toastTimer = 0;
function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
}

// ---------------------------------------------------------------- canvas ---
function resizeCanvas() {
  const wrap = $("canvas-wrap");
  const rect = wrap.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const narrow = w < 560;
  const logicalH = narrow && state.mode === "waves" ? BENCH_H : BENCH_H;
  const scale = Math.min(w / BENCH_W, h / logicalH);
  state.view = { scale, ox: (w - BENCH_W * scale) / 2, oy: (h - BENCH_H * scale) / 2, w, h, dpr, narrow };
}

function toBench(ev) {
  const rect = canvas.getBoundingClientRect();
  const v = state.view;
  return { x: (ev.clientX - rect.left - v.ox) / v.scale, y: (ev.clientY - rect.top - v.oy) / v.scale };
}

function beginFrame() {
  const v = state.view;
  ctx.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
  ctx.clearRect(0, 0, v.w, v.h);
  const bg = ctx.createRadialGradient(v.w * 0.5, v.h * 0.45, 10, v.w * 0.5, v.h * 0.5, Math.max(v.w, v.h) * 0.75);
  bg.addColorStop(0, "#0b1326");
  bg.addColorStop(1, "#04070d");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, v.w, v.h);
  ctx.setTransform(v.dpr * v.scale, 0, 0, v.dpr * v.scale, v.dpr * v.ox, v.dpr * v.oy);
}

function drawGrid() {
  ctx.save();
  ctx.lineWidth = 1 / state.view.scale;
  for (let x = 0; x <= BENCH_W; x += 50) {
    ctx.strokeStyle = x % 100 === 0 ? "rgba(120, 150, 210, 0.10)" : "rgba(120, 150, 210, 0.05)";
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, BENCH_H); ctx.stroke();
  }
  for (let y = 0; y <= BENCH_H; y += 50) {
    ctx.strokeStyle = y % 100 === 0 ? "rgba(120, 150, 210, 0.10)" : "rgba(120, 150, 210, 0.05)";
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(BENCH_W, y); ctx.stroke();
  }
  // bench edge ticks like an optical rail ruler
  ctx.fillStyle = "rgba(160, 180, 220, 0.35)";
  ctx.font = "11px system-ui, sans-serif";
  for (let x = 100; x < BENCH_W; x += 100) ctx.fillText(String(x), x + 3, BENCH_H - 6);
  ctx.restore();
}

function drawSource() {
  const s = state.bench.source;
  const a = (s.angle || 0) * DEG;
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(a);
  const col = state.bench.whiteLight ? "#f8fafc" : wavelengthToCSS(s.wavelengthNm);
  ctx.shadowColor = col;
  ctx.shadowBlur = 18;
  const grad = ctx.createLinearGradient(-46, 0, 0, 0);
  grad.addColorStop(0, "#1e293b");
  grad.addColorStop(1, "#334155");
  ctx.fillStyle = grad;
  ctx.strokeStyle = "#64748b";
  ctx.lineWidth = 1.5;
  roundRect(-50, -13, 46, 26, 5);
  ctx.fill(); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = col;
  ctx.fillRect(-8, -7, 6, 14);
  ctx.fillStyle = "#94a3b8";
  ctx.fillRect(-40, -3, 18, 6);
  if (s.mode === "point") {
    ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 20; ctx.fill();
  }
  ctx.restore();
  if (state.dragKind === "source") {
    ctx.save(); ctx.strokeStyle = "rgba(245,197,107,0.8)"; ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.arc(s.x - 25, s.y, 34, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  }
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawLensShape(g, diverging) {
  const h = Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y) / 2;
  const rot = Math.atan2(g.tang.y, g.tang.x) - Math.PI / 2;
  ctx.save();
  ctx.translate(g.c.x, g.c.y);
  ctx.rotate(rot);
  const bulge = Math.min(26, h * 0.22);
  ctx.beginPath();
  if (!diverging) {
    ctx.moveTo(0, -h);
    ctx.quadraticCurveTo(bulge * 2, 0, 0, h);
    ctx.quadraticCurveTo(-bulge * 2, 0, 0, -h);
  } else {
    ctx.moveTo(-bulge, -h);
    ctx.quadraticCurveTo(-bulge * 0.25, 0, -bulge, h);
    ctx.lineTo(bulge, h);
    ctx.quadraticCurveTo(bulge * 0.25, 0, bulge, -h);
    ctx.closePath();
  }
  const grad = ctx.createLinearGradient(-bulge, 0, bulge, 0);
  grad.addColorStop(0, "rgba(125, 211, 252, 0.18)");
  grad.addColorStop(0.5, "rgba(186, 230, 253, 0.42)");
  grad.addColorStop(1, "rgba(125, 211, 252, 0.18)");
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = "rgba(165, 225, 255, 0.9)";
  ctx.lineWidth = 1.6;
  ctx.shadowColor = "rgba(79, 209, 255, 0.6)";
  ctx.shadowBlur = 10;
  ctx.stroke();
  ctx.shadowBlur = 0;
  // arrow heads indicating lens type
  ctx.fillStyle = "rgba(186, 230, 253, 0.95)";
  const arrow = (y, dir, up) => {
    ctx.beginPath();
    if (!diverging) {
      ctx.moveTo(0, y + (up ? -9 : 9)); ctx.lineTo(-6, y + (up ? 1 : -1)); ctx.lineTo(6, y + (up ? 1 : -1));
    } else {
      ctx.moveTo(0, y + (up ? 1 : -1)); ctx.lineTo(-6, y + (up ? -9 : 9)); ctx.lineTo(6, y + (up ? -9 : 9));
    }
    ctx.closePath(); ctx.fill();
  };
  arrow(-h, 1, true);
  arrow(h, 1, false);
  ctx.restore();

  // focal markers
  const f = Math.abs(g.f);
  ctx.save();
  ctx.fillStyle = "rgba(245, 197, 107, 0.85)";
  ctx.font = "12px system-ui, sans-serif";
  for (const sgn of [-1, 1]) {
    const p = { x: g.c.x + g.axis.x * f * sgn, y: g.c.y + g.axis.y * f * sgn };
    ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillText(sgn > 0 ? "F" : "F′", p.x - 4, p.y - 8);
  }
  ctx.restore();
}

function drawHatching(a, b, backDir) {
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  const t = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
  ctx.save();
  ctx.strokeStyle = "rgba(148, 163, 184, 0.75)";
  ctx.lineWidth = 1.2;
  for (let d = 6; d < L; d += 12) {
    const p = { x: a.x + t.x * d, y: a.y + t.y * d };
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + backDir.x * 9 - t.x * 6, p.y + backDir.y * 9 - t.y * 6);
    ctx.stroke();
  }
  ctx.restore();
}

function drawElements() {
  for (const el of state.bench.elements) {
    const g = elementGeometry(el);
    const selected = el.id === state.selectedId;
    ctx.save();
    if (g.kind === "lens") {
      drawLensShape(g, el.type === "diverging-lens");
    } else if (g.kind === "flat-mirror") {
      const back = { x: g.axis.x, y: g.axis.y };
      // decide back side: opposite to incoming light (assume from left along axis)
      drawHatching(g.a, g.b, back);
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 4;
      ctx.shadowColor = "rgba(226, 232, 240, 0.7)";
      ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.moveTo(g.a.x, g.a.y); ctx.lineTo(g.b.x, g.b.y); ctx.stroke();
    } else if (g.kind === "curved-mirror") {
      const start = g.vertexAngle - g.halfAngle, end = g.vertexAngle + g.halfAngle;
      ctx.strokeStyle = "rgba(148, 163, 184, 0.7)";
      ctx.lineWidth = 1.2;
      const steps = 18;
      for (let i = 0; i <= steps; i++) {
        const ang = start + ((end - start) * i) / steps;
        const p = { x: g.center.x + Math.cos(ang) * g.R, y: g.center.y + Math.sin(ang) * g.R };
        const out = g.concave ? { x: Math.cos(ang), y: Math.sin(ang) } : { x: -Math.cos(ang), y: -Math.sin(ang) };
        const tg = { x: -Math.sin(ang), y: Math.cos(ang) };
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + out.x * 9 + tg.x * 6, p.y + out.y * 9 + tg.y * 6); ctx.stroke();
      }
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 4;
      ctx.shadowColor = "rgba(226, 232, 240, 0.7)";
      ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.arc(g.center.x, g.center.y, g.R, start, end); ctx.stroke();
      ctx.shadowBlur = 0;
      // focal point and centre of curvature markers
      const f = Math.abs(g.f);
      const fp = { x: el.x - g.axis.x * f, y: el.y - g.axis.y * f };
      ctx.fillStyle = "rgba(245, 197, 107, 0.9)";
      ctx.font = "12px system-ui, sans-serif";
      ctx.beginPath(); ctx.arc(fp.x, fp.y, 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillText("F", fp.x - 4, fp.y - 8);
      if (g.concave) {
        ctx.fillStyle = "rgba(167, 139, 250, 0.9)";
        ctx.beginPath(); ctx.arc(g.center.x, g.center.y, 3, 0, Math.PI * 2); ctx.fill();
        ctx.fillText("C", g.center.x - 4, g.center.y - 8);
      }
    } else if (g.kind === "glass") {
      ctx.beginPath();
      g.poly.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      const m = materialById(el.material || "crown-glass");
      const grad = ctx.createLinearGradient(g.c.x - 100, g.c.y - 100, g.c.x + 100, g.c.y + 100);
      grad.addColorStop(0, "rgba(186, 230, 253, 0.20)");
      grad.addColorStop(1, "rgba(129, 140, 248, 0.16)");
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = "rgba(165, 225, 255, 0.85)";
      ctx.lineWidth = 1.8;
      ctx.shadowColor = "rgba(79, 209, 255, 0.45)";
      ctx.shadowBlur = 12;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "rgba(226, 240, 255, 0.75)";
      ctx.font = "12px system-ui, sans-serif";
      ctx.textAlign = "center";
      const label = m ? m.name : "";
      const ly = el.type === "prism" && el.shape !== "right-angle" ? g.c.y + 34 : g.c.y + 4;
      const lx = el.type === "prism" && el.shape === "right-angle" ? g.c.x - (el.size || 200) * 0.16 : g.c.x;
      ctx.fillText(label, lx, ly);
      ctx.fillText("n = " + refractiveIndex(m, LAMBDA_D).toFixed(3), lx, ly + 15);
      ctx.textAlign = "start";
    }
    if (selected) {
      ctx.strokeStyle = "rgba(245, 197, 107, 0.9)";
      ctx.setLineDash([6, 5]);
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(el.x, el.y, selectionRadius(g), 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }
}

function selectionRadius(g) {
  if (g.kind === "lens" || g.kind === "flat-mirror") return Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y) / 2 + 16;
  if (g.kind === "glass") return Math.max(...g.poly.map((p) => Math.hypot(p.x - g.c.x, p.y - g.c.y))) + 14;
  return (g.el.length || 220) / 2 + 16;
}

function drawRays() {
  const tr = state.trace;
  if (!tr) return;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  const flow = state.flowPaused ? 0 : state.time * 60;
  for (const s of tr.segments) {
    const a = Math.max(0.08, Math.min(1, s.intensity));
    const col = wavelengthToCSS(s.wl);
    ctx.strokeStyle = wavelengthToCSS(s.wl, 0.10 * a + 0.03);
    ctx.lineWidth = 11;
    ctx.beginPath(); ctx.moveTo(s.a.x, s.a.y); ctx.lineTo(s.b.x, s.b.y); ctx.stroke();
    ctx.strokeStyle = wavelengthToCSS(s.wl, 0.28 * a + 0.05);
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(s.a.x, s.a.y); ctx.lineTo(s.b.x, s.b.y); ctx.stroke();
    ctx.strokeStyle = wavelengthToCSS(s.wl, 0.55 + 0.45 * a);
    ctx.lineWidth = state.bench.whiteLight ? 1.6 : 2.1;
    ctx.beginPath(); ctx.moveTo(s.a.x, s.a.y); ctx.lineTo(s.b.x, s.b.y); ctx.stroke();
    // flowing energy dashes
    if (!state.flowPaused) {
      ctx.save();
      ctx.setLineDash([3, 27]);
      ctx.lineDashOffset = -flow;
      ctx.strokeStyle = "rgba(255,255,255," + (0.55 * a).toFixed(3) + ")";
      ctx.lineWidth = state.bench.whiteLight ? 1.4 : 2.2;
      ctx.beginPath(); ctx.moveTo(s.a.x, s.a.y); ctx.lineTo(s.b.x, s.b.y); ctx.stroke();
      ctx.restore();
    }
    void col;
  }
  ctx.restore();
}

function drawPrimaryEvent() {
  const tr = state.trace;
  if (!tr || !tr.primary) return;
  const e = tr.primary;
  if (!e.normal && e.kind !== "flat-mirror" && e.kind !== "curved-mirror") return;
  const p = e.point;
  ctx.save();
  ctx.fillStyle = e.totalInternalReflection ? "#fb7185" : "#f5c56b";
  ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 12;
  ctx.beginPath(); ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
  if (e.normal) {
    ctx.strokeStyle = "rgba(245, 197, 107, 0.6)";
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(p.x - e.normal.x * 55, p.y - e.normal.y * 55);
    ctx.lineTo(p.x + e.normal.x * 55, p.y + e.normal.y * 55);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(245, 197, 107, 0.85)";
    ctx.font = "11px system-ui, sans-serif";
    ctx.fillText("normal", p.x + e.normal.x * 60 - 16, p.y + e.normal.y * 60);
  }
  const label = e.totalInternalReflection
    ? "TIR · θᵢ = " + e.incidenceAngleDeg.toFixed(1) + "° > θc = " + e.criticalAngleDeg.toFixed(1) + "°"
    : "θᵢ = " + e.incidenceAngleDeg.toFixed(1) + "°" + (e.refractedAngleDeg != null ? " · θᵣ = " + e.refractedAngleDeg.toFixed(1) + "°" : "");
  ctx.font = "600 13px system-ui, sans-serif";
  const w = ctx.measureText(label).width + 14;
  let lx = p.x + 14, ly = p.y - 26;
  if (lx + w > BENCH_W - 6) lx = p.x - w - 14;
  if (ly < 8) ly = p.y + 18;
  ctx.fillStyle = "rgba(5, 8, 15, 0.78)";
  roundRect(lx, ly, w, 22, 6); ctx.fill();
  ctx.strokeStyle = e.totalInternalReflection ? "rgba(251, 113, 133, 0.7)" : "rgba(245, 197, 107, 0.6)";
  ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = e.totalInternalReflection ? "#fda4af" : "#fde68a";
  ctx.fillText(label, lx + 7, ly + 15);
  ctx.restore();
}

function renderRays() {
  beginFrame();
  drawGrid();
  if (state.dirty || !state.trace) {
    state.trace = traceBench(state.bench, state.materials, BOUNDS);
    state.dirty = false;
    updateRayReadout();
  }
  // optical axis
  ctx.save();
  ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
  ctx.setLineDash([8, 8]);
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, state.bench.source.y); ctx.lineTo(BENCH_W, state.bench.source.y); ctx.stroke();
  ctx.restore();
  drawElements();
  drawRays();
  drawSource();
  drawPrimaryEvent();
}

const fmt = (v, d = 1) => (v == null || !Number.isFinite(v) ? "—" : v.toFixed(d));

function stat(k, v, cls = "") {
  return '<div class="stat"><div class="k">' + k + '</div><div class="v ' + cls + '">' + v + "</div></div>";
}

function updateRayReadout() {
  const b = state.bench, s = b.source;
  const tr = state.trace;
  const e = tr && tr.primary;
  const wl = s.wavelengthNm;
  let html = "";
  html += stat("Light", b.whiteLight ? "White (400–700 nm)" : Math.round(wl) + " nm · " + spectrumName(wl), "gold");
  if (e && e.n1 !== undefined) {
    html += stat("Interface", (e.entering ? materialName(b.ambient || "air") + " → " : "") + (e.entering ? materialName(e.material) : materialName(e.material) + " → " + materialName(b.ambient || "air")));
    html += stat("n₁ → n₂", e.n1.toFixed(3) + " → " + e.n2.toFixed(3));
    html += stat("Incidence θᵢ", fmt(e.incidenceAngleDeg) + "°");
    html += stat("Refraction θᵣ", e.totalInternalReflection ? "none" : fmt(e.refractedAngleDeg) + "°");
    html += stat("Critical angle θc", e.criticalAngleDeg == null ? "n/a (n₁ < n₂)" : fmt(e.criticalAngleDeg) + "°");
    html += stat("Fresnel reflectance", (e.reflectance * 100).toFixed(1) + " %");
    html += stat("Result", e.totalInternalReflection ? "Total internal reflection" : tr.tirCount ? "Refraction (+" + tr.tirCount + " TIR)" : "Refraction", e.totalInternalReflection ? "tir" : "ok");
  } else if (e && e.kind === "lens") {
    const m = materialById((b.elements.find((x) => x.type.includes("lens")) || {}).material || "crown-glass");
    html += stat("Lens glass", materialName(m.id) + " · n = " + refractiveIndex(m, wl).toFixed(3));
    html += stat("Focal length", fmt(Math.abs(e.focalLength), 0) + " units");
    html += stat("Ray height at lens", fmt(e.height, 0));
    html += stat("Elements", String(b.elements.length));
  } else if (e) {
    html += stat("Surface", e.kind === "curved-mirror" ? "Curved mirror" : "Flat mirror");
    html += stat("Incidence θᵢ", fmt(e.incidenceAngleDeg) + "°");
    html += stat("Reflection θᵣ", fmt(e.reflectionAngleDeg) + "°");
    const mir = b.elements.find((x) => x.type === "curved-mirror");
    if (mir) html += stat("Focal length R ⁄ 2", fmt(Math.abs(mir.radius || 420) / 2, 0) + " units");
  } else {
    html += stat("Elements", String(b.elements.length));
    html += stat("Rays", String(s.rayCount));
  }
  $("readout").innerHTML = html;
}

// -------------------------------------------------------------- waves ---
let waveProbe = null; // position in mm on the screen
const field = document.createElement("canvas");
const fctx = field.getContext("2d");

function waveLayout() {
  const narrow = state.view.narrow;
  if (narrow) {
    return {
      barrierX: 80, fieldTop: 30, fieldBottom: 590, cy: 310,
      screenX: 790, graphLeft: 846, graphRight: 975,
      profileTop: 30, profileBottom: 590, narrow: true,
    };
  }
  return {
    barrierX: 150, fieldTop: 24, fieldBottom: 596, cy: 310,
    screenX: 720, graphLeft: 770, graphRight: 975,
    profileTop: 24, profileBottom: 596, narrow: false,
  };
}

function renderWavesNarrow() {
  beginFrame();
  const w = state.wave;
  const col = wavelengthToRGB(w.wavelengthNm);
  const top = 26, bottom = 392, cy = 209;
  const barrierX = 120, screenX = 900;
  const lambdaPx = 20 * (w.wavelengthNm / 532);
  const dPx = 34 + ((w.slitSeparationUm - 40) / 260) * 76;
  const k = (2 * Math.PI) / lambdaPx;
  const omega = 3.2;
  const t = w.animate !== false ? state.time : 0;
  const phi = w.phaseOffsetDeg * DEG;
  const s1 = { x: barrierX, y: cy - dPx / 2 };
  const s2 = { x: barrierX, y: cy + dPx / 2 };
  const fw = screenX - 20, fh = bottom - top;
  const res = 3;
  const cw = Math.ceil(fw / res), ch = Math.ceil(fh / res);
  if (field.width !== cw || field.height !== ch) { field.width = cw; field.height = ch; }
  const img = fctx.createImageData(cw, ch);
  const data = img.data;
  for (let j = 0; j < ch; j++) {
    const y = top + j * res;
    for (let i = 0; i < cw; i++) {
      const x = 20 + i * res;
      let u;
      if (x < barrierX) u = Math.cos(k * x - omega * t) * 0.9;
      else {
        const r1 = Math.hypot(x - s1.x, y - s1.y), r2 = Math.hypot(x - s2.x, y - s2.y);
        u = 0.75 * (Math.cos(k * r1 - omega * t) / Math.sqrt(1 + r1 / 60) + Math.cos(k * r2 - omega * t + phi) / Math.sqrt(1 + r2 / 60));
      }
      const idx = (j * cw + i) * 4;
      const m = Math.max(-1, Math.min(1, u / 1.3));
      if (m >= 0) { data[idx] = 8 + col[0] * m; data[idx + 1] = 12 + col[1] * m; data[idx + 2] = 22 + col[2] * m; }
      else { const q = -m; data[idx] = 8 + 20 * q; data[idx + 1] = 12 + 24 * q; data[idx + 2] = 22 + 60 * q; }
      data[idx + 3] = 255;
    }
  }
  fctx.putImageData(img, 0, 0);
  ctx.drawImage(field, 20, top, fw, fh);
  // barrier
  ctx.save();
  ctx.fillStyle = "#0f172a"; ctx.strokeStyle = "#64748b"; ctx.lineWidth = 1.5;
  const gap = 7;
  for (const [ya, yb] of [[top, s1.y - gap], [s1.y + gap, s2.y - gap], [s2.y + gap, bottom]]) {
    ctx.fillRect(barrierX - 5, ya, 10, yb - ya); ctx.strokeRect(barrierX - 5, ya, 10, yb - ya);
  }
  ctx.fillStyle = wavelengthToCSS(w.wavelengthNm);
  ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 14;
  for (const s of [s1, s2]) { ctx.beginPath(); ctx.arc(s.x, s.y, 4, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();

  const params = { wavelengthNm: w.wavelengthNm, slitSeparationUm: w.slitSeparationUm, screenDistanceMm: w.screenDistanceMm, phaseOffsetDeg: w.phaseOffsetDeg, slitWidthUm: w.slitWidthUm };
  const halfRangeMm = 30;
  const yToMm = (y) => ((top + bottom) / 2 - y) / ((bottom - top) / 2) * halfRangeMm;
  const mmToY = (mm) => (top + bottom) / 2 - (mm / halfRangeMm) * ((bottom - top) / 2);
  // vertical detector screen strip
  for (let y = top; y <= bottom; y += 2) {
    const I = doubleSlit({ ...params, positionMm: yToMm(y) }).intensity;
    ctx.fillStyle = "rgb(" + Math.round(col[0] * I) + "," + Math.round(col[1] * I) + "," + Math.round(col[2] * I) + ")";
    ctx.fillRect(screenX, y, 60, 2.2);
  }
  ctx.strokeStyle = "#475569"; ctx.lineWidth = 1.5;
  ctx.strokeRect(screenX, top, 60, bottom - top);

  // horizontal intensity profile underneath (screen position along x, intensity upward)
  const pL = 60, pR = 960, pT = 440, pB = 596;
  ctx.save();
  ctx.fillStyle = "rgba(8, 12, 24, 0.72)";
  roundRect(30, pT - 26, 950, pB - pT + 40, 8); ctx.fill();
  ctx.fillStyle = "rgba(226, 232, 240, 0.85)";
  ctx.font = "600 20px system-ui, sans-serif";
  ctx.fillText("Intensity profile on detector screen", 44, pT - 6);
  ctx.strokeStyle = "rgba(100, 116, 139, 0.5)"; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(pL, pB); ctx.lineTo(pR, pB); ctx.stroke();
  const mmToX = (mm) => (pL + pR) / 2 + (mm / halfRangeMm) * ((pR - pL) / 2);
  const xToMm = (x) => ((x - (pL + pR) / 2) / ((pR - pL) / 2)) * halfRangeMm;
  ctx.beginPath();
  const steps = 600;
  for (let i = 0; i <= steps; i++) {
    const mm = -halfRangeMm + (2 * halfRangeMm * i) / steps;
    const I = doubleSlit({ ...params, positionMm: mm }).intensity;
    const x = mmToX(mm), y = pB - (pB - pT) * I;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = wavelengthToCSS(w.wavelengthNm);
  ctx.lineWidth = 3;
  ctx.shadowColor = wavelengthToCSS(w.wavelengthNm, 0.8); ctx.shadowBlur = 10;
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.lineTo(pR, pB); ctx.lineTo(pL, pB); ctx.closePath();
  ctx.fillStyle = wavelengthToCSS(w.wavelengthNm, 0.14); ctx.fill();
  if (waveProbe != null) {
    const x = mmToX(waveProbe);
    const I = doubleSlit({ ...params, positionMm: waveProbe }).intensity;
    ctx.strokeStyle = "rgba(245, 197, 107, 0.85)"; ctx.setLineDash([5, 5]); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, pT - 4); ctx.lineTo(x, pB); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#f5c56b";
    ctx.beginPath(); ctx.arc(x, pB - (pB - pT) * I, 6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  updateWaveReadout(params);
  state.waveLayout = { narrow: true, yToMm, xToMm, screenTop: top, screenBottom: bottom };
}

function renderWaves() {
  if (state.view.narrow) return renderWavesNarrow();
  beginFrame();
  const L = waveLayout();
  const w = state.wave;
  const col = wavelengthToRGB(w.wavelengthNm);
  // visual units
  const lambdaPx = 20 * (w.wavelengthNm / 532);
  const dPx = 34 + ((w.slitSeparationUm - 40) / 260) * 76;
  const k = (2 * Math.PI) / lambdaPx;
  const omega = 3.2;
  const t = w.animate !== false ? state.time : 0;
  const phi = w.phaseOffsetDeg * DEG;
  const s1 = { x: L.barrierX, y: L.cy - dPx / 2 };
  const s2 = { x: L.barrierX, y: L.cy + dPx / 2 };

  // field image
  const fw = Math.round(L.screenX - 20);
  const fh = Math.round(L.fieldBottom - L.fieldTop);
  const res = 2; // bench units per cell
  const cw = Math.ceil(fw / res), ch = Math.ceil(fh / res);
  if (field.width !== cw || field.height !== ch) { field.width = cw; field.height = ch; }
  const img = fctx.createImageData(cw, ch);
  const data = img.data;
  for (let j = 0; j < ch; j++) {
    const y = L.fieldTop + j * res;
    for (let i = 0; i < cw; i++) {
      const x = 20 + i * res;
      let u;
      if (x < L.barrierX) {
        u = Math.cos(k * x - omega * t) * 0.9;
      } else {
        const r1 = Math.hypot(x - s1.x, y - s1.y);
        const r2 = Math.hypot(x - s2.x, y - s2.y);
        const a1 = 1 / Math.sqrt(1 + r1 / 60), a2 = 1 / Math.sqrt(1 + r2 / 60);
        u = a1 * Math.cos(k * r1 - omega * t) + a2 * Math.cos(k * r2 - omega * t + phi);
        u *= 0.75;
      }
      const idx = (j * cw + i) * 4;
      const m = Math.max(-1, Math.min(1, u / 1.3));
      if (m >= 0) {
        data[idx] = 8 + col[0] * m; data[idx + 1] = 12 + col[1] * m; data[idx + 2] = 22 + col[2] * m;
      } else {
        const q = -m;
        data[idx] = 8 + 20 * q; data[idx + 1] = 12 + 24 * q; data[idx + 2] = 22 + 60 * q;
      }
      data[idx + 3] = 255;
    }
  }
  fctx.putImageData(img, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(field, 20, L.fieldTop, fw, fh);
  ctx.restore();

  // barrier with two slits
  ctx.save();
  ctx.fillStyle = "#0f172a";
  ctx.strokeStyle = "#64748b";
  ctx.lineWidth = 1.5;
  const bw = 10;
  const gap = 7;
  const parts = [
    [L.fieldTop, s1.y - gap],
    [s1.y + gap, s2.y - gap],
    [s2.y + gap, L.fieldBottom],
  ];
  for (const [ya, yb] of parts) {
    ctx.fillRect(L.barrierX - bw / 2, ya, bw, yb - ya);
    ctx.strokeRect(L.barrierX - bw / 2, ya, bw, yb - ya);
  }
  ctx.fillStyle = wavelengthToCSS(w.wavelengthNm);
  ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 14;
  ctx.beginPath(); ctx.arc(s1.x, s1.y, 3.5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(s2.x, s2.y, 3.5, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = "rgba(226, 232, 240, 0.8)";
  ctx.font = "12px system-ui, sans-serif";
  ctx.fillText("S₁", s1.x + 12, s1.y + 4);
  ctx.fillText("S₂", s2.x + 12, s2.y + 4);
  ctx.fillStyle = "rgba(148, 163, 184, 0.8)";
  ctx.fillText("Plane waves", 30, L.fieldTop + 18);
  ctx.restore();

  // detector screen with fringe colours
  const params = {
    wavelengthNm: w.wavelengthNm, slitSeparationUm: w.slitSeparationUm, screenDistanceMm: w.screenDistanceMm,
    phaseOffsetDeg: w.phaseOffsetDeg, slitWidthUm: w.slitWidthUm,
  };
  const halfRangeMm = 30; // screen spans -30..30 mm
  const screenTop = L.fieldTop, screenBottom = L.fieldBottom;
  const yToMm = (y) => ((screenTop + screenBottom) / 2 - y) / ((screenBottom - screenTop) / 2) * halfRangeMm;
  const mmToY = (mm) => (screenTop + screenBottom) / 2 - (mm / halfRangeMm) * ((screenBottom - screenTop) / 2);
  ctx.save();
  for (let y = screenTop; y <= screenBottom; y += 2) {
    const I = doubleSlit({ ...params, positionMm: yToMm(y) }).intensity;
    ctx.fillStyle = "rgb(" + Math.round(col[0] * I) + "," + Math.round(col[1] * I) + "," + Math.round(col[2] * I) + ")";
    ctx.fillRect(L.screenX, y, 18, 2.2);
  }
  ctx.strokeStyle = "#475569";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(L.screenX, screenTop, 18, screenBottom - screenTop);
  ctx.fillStyle = "rgba(226, 232, 240, 0.8)";
  ctx.font = "12px system-ui, sans-serif";
  ctx.fillText("Screen", L.screenX - 8, screenTop - 8 > 10 ? screenTop - 8 : screenTop + 14);
  ctx.restore();

  // intensity profile graph
  ctx.save();
  const gL = L.graphLeft, gR = L.graphRight;
  ctx.fillStyle = "rgba(8, 12, 24, 0.72)";
  roundRect(gL - 8, L.profileTop, gR - gL + 22, L.profileBottom - L.profileTop, 8); ctx.fill();
  ctx.strokeStyle = "rgba(100, 116, 139, 0.5)";
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(gL, L.profileTop + 6); ctx.lineTo(gL, L.profileBottom - 6); ctx.stroke();
  for (const f of [0.25, 0.5, 0.75, 1]) {
    const x = gL + (gR - gL) * f;
    ctx.strokeStyle = "rgba(100, 116, 139, 0.18)";
    ctx.beginPath(); ctx.moveTo(x, L.profileTop + 6); ctx.lineTo(x, L.profileBottom - 6); ctx.stroke();
  }
  ctx.beginPath();
  const steps = Math.round(screenBottom - screenTop);
  for (let i = 0; i <= steps; i++) {
    const y = screenTop + ((screenBottom - screenTop) * i) / steps;
    const I = doubleSlit({ ...params, positionMm: yToMm(y) }).intensity;
    const x = gL + (gR - gL) * I;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = wavelengthToCSS(w.wavelengthNm);
  ctx.lineWidth = 2;
  ctx.shadowColor = wavelengthToCSS(w.wavelengthNm, 0.8);
  ctx.shadowBlur = 10;
  ctx.stroke();
  ctx.shadowBlur = 0;
  // fill under curve
  ctx.lineTo(gL, screenBottom); ctx.lineTo(gL, screenTop); ctx.closePath();
  ctx.fillStyle = wavelengthToCSS(w.wavelengthNm, 0.12);
  ctx.fill();
  ctx.fillStyle = "rgba(226, 232, 240, 0.8)";
  ctx.font = "12px system-ui, sans-serif";
  ctx.fillText("Intensity profile", gL - 2, L.profileTop + 16 > L.profileTop ? L.profileTop - 8 : L.profileTop);
  ctx.fillStyle = "rgba(148, 163, 184, 0.8)";
  ctx.fillText("I = 0", gL - 4, L.profileBottom + 0 > 0 ? Math.min(BENCH_H - 4, L.profileBottom + 14) : 0);
  ctx.fillText("I = 1", gR - 18, Math.min(BENCH_H - 4, L.profileBottom + 14));

  if (waveProbe != null) {
    const y = mmToY(waveProbe);
    const I = doubleSlit({ ...params, positionMm: waveProbe }).intensity;
    ctx.strokeStyle = "rgba(245, 197, 107, 0.85)";
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(L.screenX, y); ctx.lineTo(gR, y); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#f5c56b";
    ctx.beginPath(); ctx.arc(gL + (gR - gL) * I, y, 4, 0, Math.PI * 2); ctx.fill();
    ctx.font = "600 12px system-ui, sans-serif";
    ctx.fillText("y = " + waveProbe.toFixed(1) + " mm · I = " + I.toFixed(3), gL, Math.max(L.profileTop + 30, y - 8));
  }
  ctx.restore();

  updateWaveReadout(params);
  L.yToMm = yToMm;
  state.waveLayout = { ...L, screenTop, screenBottom, yToMm };
}

let lastWaveKey = "";
function updateWaveReadout(params) {
  const key = JSON.stringify(params) + "|" + waveProbe;
  if (key === lastWaveKey) return;
  lastWaveKey = key;
  const r = doubleSlit({ ...params, positionMm: 0 });
  const html =
    stat("Wavelength", Math.round(params.wavelengthNm) + " nm · " + spectrumName(params.wavelengthNm), "gold") +
    stat("Fringe spacing Δy", r.fringeSpacingMm.toFixed(2) + " mm") +
    stat("Slit separation d", Math.round(params.slitSeparationUm) + " µm") +
    stat("Centre intensity", r.intensity.toFixed(3)) +
    stat("1st-order angle", r.firstOrderAngleDeg.toFixed(3) + "°") +
    stat("Phase offset", Math.round(params.phaseOffsetDeg) + "°");
  $("readout").innerHTML = html;
  const rows = [
    ["Wavelength λ", Math.round(params.wavelengthNm) + " nm"],
    ["Slit separation d", Math.round(params.slitSeparationUm) + " µm"],
    ["Screen distance L", Math.round(params.screenDistanceMm) + " mm"],
    ["Fringe spacing λL ⁄ d", r.fringeSpacingMm.toFixed(3) + " mm"],
    ["Path difference at centre", r.pathDifferenceMm.toExponential(2) + " mm"],
    ["Central fringe", r.intensity > 0.5 ? "Bright" : "Dark"],
  ];
  if (waveProbe != null) {
    const p = doubleSlit({ ...params, positionMm: waveProbe });
    rows.push(["Probe position", waveProbe.toFixed(2) + " mm"], ["Probe intensity", p.intensity.toFixed(3)], ["Path difference", (p.pathDifferenceMm * 1000).toFixed(2) + " µm"]);
  }
  $("fringe-kv").innerHTML = rows.map(([a, b]) => "<dt>" + a + "</dt><dd>" + b + "</dd>").join("");
}

// -------------------------------------------------------------- pointer ---
let drag = null;
state.dragKind = null;

function sourceHit(p) {
  const s = state.bench.source;
  return Math.hypot(p.x - (s.x - 25), p.y - s.y) < 36 || Math.hypot(p.x - s.x, p.y - s.y) < 22;
}

canvas.addEventListener("pointerdown", (ev) => {
  const p = toBench(ev);
  canvas.setPointerCapture(ev.pointerId);
  if (state.mode === "waves") {
    const L = state.waveLayout;
    if (L) {
      const mm = L.narrow && p.y > 410 ? L.xToMm(p.x) : L.yToMm(p.y);
      if (Math.abs(mm) <= 30) { waveProbe = mm; lastWaveKey = ""; }
    }
    drag = { kind: "probe" };
    return;
  }
  if (sourceHit(p)) {
    drag = { kind: "source", dx: state.bench.source.x - p.x, dy: state.bench.source.y - p.y };
    state.dragKind = "source";
    canvas.classList.add("dragging");
    return;
  }
  let found = null;
  for (let i = state.bench.elements.length - 1; i >= 0; i--) {
    const el = state.bench.elements[i];
    if (hitElement(elementGeometry(el), p, 14 / Math.max(0.5, state.view.scale))) { found = el; break; }
  }
  if (found) {
    state.selectedId = found.id;
    drag = { kind: "element", id: found.id, dx: found.x - p.x, dy: found.y - p.y };
    canvas.classList.add("dragging");
  } else {
    state.selectedId = null;
    drag = null;
  }
  renderInspector();
});

canvas.addEventListener("pointermove", (ev) => {
  if (!drag) return;
  const p = toBench(ev);
  if (drag.kind === "probe") {
    const L = state.waveLayout;
    if (L) { const mm = L.narrow && p.y > 410 ? L.xToMm(p.x) : L.yToMm(p.y); waveProbe = Math.max(-30, Math.min(30, mm)); lastWaveKey = ""; }
    return;
  }
  if (drag.kind === "source") {
    const s = state.bench.source;
    s.x = Math.max(30, Math.min(BENCH_W - 10, p.x + drag.dx));
    s.y = Math.max(10, Math.min(BENCH_H - 10, p.y + drag.dy));
  } else if (drag.kind === "element") {
    const el = state.bench.elements.find((e) => e.id === drag.id);
    if (el) {
      el.x = Math.round(Math.max(-20, Math.min(BENCH_W + 20, p.x + drag.dx)));
      el.y = Math.round(Math.max(-20, Math.min(BENCH_H + 20, p.y + drag.dy)));
    }
  }
  markCustom();
  state.dirty = true;
});

function endDrag() {
  if (drag && drag.kind === "element") renderInspector();
  drag = null;
  state.dragKind = null;
  canvas.classList.remove("dragging");
}
canvas.addEventListener("pointerup", endDrag);
canvas.addEventListener("pointercancel", endDrag);

// ------------------------------------------------------------- materials ---
function renderMaterials() {
  const wrap = $("mat-table");
  const wl = state.mode === "waves" ? state.wave.wavelengthNm : state.bench.source.wavelengthNm;
  let html = '<div class="mat-row mat-head"><span></span><span>Material</span><span class="n">n<sub>d</sub></span><span class="v">V<sub>d</sub></span></div>';
  for (const m of state.materials) {
    html += '<div class="mat-row" title="' + (m.note || "") + '"><span class="dot" style="background:' + (m.color || "#9fb3d9") + '"></span><span>' + m.name +
      '</span><span class="n">' + m.n.toFixed(3) + '</span><span class="v">' + (m.abbe ? m.abbe.toFixed(1) : "—") + "</span></div>";
  }
  wrap.innerHTML = html;
  void wl;
}

// ------------------------------------------------------------------ loop ---
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  state.time += dt;
  resizeCanvas();
  if (state.mode === "rays") renderRays();
  else renderWaves();
  requestAnimationFrame(frame);
}

// ------------------------------------------------------------------ init ---
async function init() {
  let mats, presets;
  try {
    [mats, presets] = await Promise.all([loadJSON("materials.json"), loadJSON("presets.json")]);
  } catch (err) {
    mats = FALLBACK_MATERIALS;
    presets = { presets: [] };
    console.warn("Using fallback data:", err.message);
  }
  state.materials = mats.materials;
  state.presets = presets.presets || [];
  state.bench = normalizeBench(defaultBench());
  state.wave = defaultWave();
  fillMaterialSelects();
  renderSwatches();
  renderPalette();
  renderPresetChips();
  bindControls();
  if (window.ClayFolksPro && window.ClayFolksProConfig) {
    const cfg = window.ClayFolksProConfig;
    pro = window.ClayFolksPro.init({
      app: cfg.slug,
      buyBundleUrl: cfg.buyBundleUrl,
      buyAllUrl: cfg.buyAllUrl,
      mount: ".topbar",
      freeLabel: "Free Mode",
      onChange: () => { renderPresetChips(); renderPalette(); applyProGating(); },
    });
    if (pro.badge) { pro.badge.style.marginLeft = "auto"; }
  }
  renderMaterials();

  const wanted = new URLSearchParams(location.search).get("preset");
  const initial = state.presets.find((p) => p.id === wanted) || state.presets[0];
  if (initial && (isPro() || FREE_PRESETS.includes(initial.id))) applyPreset(initial, false);
  else if (state.presets[0]) applyPreset(state.presets.find((x) => x.id === FREE_PRESETS[0]) || state.presets[0], false);
  else { syncControls(); }
  applyProGating();

  window.__waveOpticsReady = true;
  window.__waveOpticsState = state;
  requestAnimationFrame(frame);

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}

init();
