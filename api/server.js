// Made by Farbod Yekta.
/**
 * Wave & Optics Playground REST API (Node built-in http, zero dependencies).
 *
 *   GET  /api/health     service status
 *   GET  /api/presets    optical bench experiments (optional ?mode=rays|waves)
 *   GET  /api/presets/:id
 *   GET  /api/materials  refractive indices and Abbe numbers (optional ?wavelengthNm=)
 *   POST /api/snell      refraction / critical angle / Fresnel, or interference
 *   POST /api/trace      trace a bench (presetId or bench) and return ray segments
 *
 * Also serves the static web app from ../web.
 */
import http from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  snell,
  doubleSlit,
  fringeProfile,
  refractiveIndex,
  traceBench,
  criticalAngle,
  LAMBDA_D,
} from "../web/optics.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");

export function loadData(dir) {
  const base = dir || path.join(root, "data");
  const read = (name) => JSON.parse(readFileSync(path.join(base, name + ".json"), "utf8"));
  return { presets: read("presets"), materials: read("materials") };
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

function sendJSON(res, status, body) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(body, null, 2));
}

function readBody(req, limit = 256 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        reject(Object.assign(new Error("Request body too large"), { status: 413, code: "payload_too_large" }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error("Body must be valid JSON"), { status: 400, code: "bad_request" }));
      }
    });
    req.on("error", reject);
  });
}

function serveStatic(req, res, pathname) {
  const webRoot = path.join(root, "web");
  let rel = decodeURIComponent(pathname);
  if (rel === "/") rel = "/index.html";
  if (rel.endsWith("/")) rel += "index.html";
  const file = path.normalize(path.join(webRoot, rel));
  if (!file.startsWith(webRoot) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }
  res.writeHead(200, { "content-type": MIME[path.extname(file)] || "application/octet-stream" });
  res.end(readFileSync(file));
}

const bad = (message) => Object.assign(new Error(message), { status: 400, code: "bad_request" });

function num(v, name, { min = -Infinity, max = Infinity, required = true, fallback } = {}) {
  if (v === undefined || v === null || v === "") {
    if (!required) return fallback;
    throw bad("Missing " + name);
  }
  const n = Number(v);
  if (!Number.isFinite(n)) throw bad(name + " must be a number");
  if (n < min || n > max) throw bad(name + " must be between " + min + " and " + max);
  return n;
}

const round = (v, d = 4) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d);

function resolveIndex(body, side, materials, wl) {
  const direct = body[side];
  if (direct !== undefined) return { n: num(direct, side, { min: 1, max: 5 }), material: null };
  const id = body[side.replace("n", "material")];
  if (id !== undefined) {
    const m = materials.find((x) => x.id === id || x.name.toLowerCase() === String(id).toLowerCase());
    if (!m) throw bad("Unknown material '" + id + "'");
    return { n: refractiveIndex(m, wl), material: m.id };
  }
  return null;
}

export function computeSnell(body, materials) {
  const calc = body.calculation || (body.slitSeparationUm !== undefined ? "interference" : "snell");
  if (calc === "interference") {
    const params = {
      wavelengthNm: num(body.wavelengthNm, "wavelengthNm", { min: 100, max: 2000, required: false, fallback: 532 }),
      slitSeparationUm: num(body.slitSeparationUm, "slitSeparationUm", { min: 0.1, max: 100000 }),
      screenDistanceMm: num(body.screenDistanceMm, "screenDistanceMm", { min: 0.1, max: 1e6, required: false, fallback: 1000 }),
      phaseOffsetDeg: num(body.phaseOffsetDeg, "phaseOffsetDeg", { min: -3600, max: 3600, required: false, fallback: 0 }),
      slitWidthUm: num(body.slitWidthUm, "slitWidthUm", { min: 0, max: 100000, required: false, fallback: 0 }),
    };
    const positionMm = num(body.positionMm, "positionMm", { min: -1e6, max: 1e6, required: false, fallback: 0 });
    const r = doubleSlit({ ...params, positionMm });
    const halfRangeMm = num(body.profileHalfRangeMm, "profileHalfRangeMm", { min: 0.01, max: 1e5, required: false, fallback: Math.max(10, r.fringeSpacingMm * 4) });
    const samples = Math.round(num(body.profileSamples, "profileSamples", { min: 3, max: 1001, required: false, fallback: 121 }));
    return {
      calculation: "interference",
      ...params,
      positionMm,
      pathDifferenceMm: r.pathDifferenceMm,
      intensity: round(r.intensity, 6),
      fringeSpacingMm: round(r.fringeSpacingMm, 6),
      firstOrderAngleDeg: round(r.firstOrderAngleDeg, 6),
      profile: fringeProfile(params, halfRangeMm, samples).map((p) => ({ positionMm: round(p.positionMm, 4), intensity: round(p.intensity, 6) })),
    };
  }
  if (calc !== "snell") throw bad("calculation must be 'snell' or 'interference'");
  const wl = num(body.wavelengthNm, "wavelengthNm", { min: 100, max: 2000, required: false, fallback: LAMBDA_D });
  const a = resolveIndex(body, "n1", materials, wl) || { n: 1.000293, material: "air" };
  const b = resolveIndex(body, "n2", materials, wl) || { n: 1.5168, material: "crown-glass" };
  const angleDeg = num(body.angleDeg ?? body.incidenceAngleDeg, "angleDeg", { min: 0, max: 90, required: false, fallback: 45 });
  const r = snell({ n1: a.n, n2: b.n, angleDeg });
  return {
    calculation: "snell",
    wavelengthNm: wl,
    from: a.material,
    to: b.material,
    n1: round(r.n1, 5),
    n2: round(r.n2, 5),
    incidenceAngleDeg: angleDeg,
    refractedAngleDeg: round(r.refractedAngleDeg),
    criticalAngleDeg: round(r.criticalAngleDeg),
    totalInternalReflection: r.totalInternalReflection,
    reflectance: round(r.reflectance, 6),
    transmittance: round(r.transmittance, 6),
    brewsterAngleDeg: round(Math.atan(b.n / a.n) / (Math.PI / 180)),
  };
}

export function createServer(options) {
  const opts = options || {};
  const data = opts.data || loadData();
  const materials = data.materials.materials;

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      const p = url.pathname.replace(/\/+$/, "") || "/";
      if (req.method === "OPTIONS") {
        res.writeHead(204, {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "GET, POST, OPTIONS",
          "access-control-allow-headers": "content-type",
        });
        res.end();
        return;
      }
      if (p === "/api/health" && req.method === "GET") {
        return sendJSON(res, 200, { status: "ok", service: "wave-optics-lab", version: "1.0.0", presets: data.presets.presets.length, materials: materials.length });
      }
      if (p === "/api/presets" && req.method === "GET") {
        const mode = url.searchParams.get("mode");
        const list = data.presets.presets.filter((x) => !mode || x.mode === mode);
        return sendJSON(res, 200, { count: list.length, bench: data.presets.bench, presets: list });
      }
      if (p.startsWith("/api/presets/") && req.method === "GET") {
        const id = decodeURIComponent(p.slice("/api/presets/".length));
        const found = data.presets.presets.find((x) => x.id === id);
        if (!found) return sendJSON(res, 404, { error: "not_found", message: "No preset with id '" + id + "'" });
        return sendJSON(res, 200, found);
      }
      if (p === "/api/materials" && req.method === "GET") {
        const wl = num(url.searchParams.get("wavelengthNm"), "wavelengthNm", { min: 100, max: 2000, required: false, fallback: LAMBDA_D });
        const list = materials.map((m) => ({
          ...m,
          wavelengthNm: wl,
          nAtWavelength: round(refractiveIndex(m, wl), 5),
          criticalAngleToAirDeg: round(criticalAngle(refractiveIndex(m, wl), 1.000293), 3),
        }));
        return sendJSON(res, 200, { count: list.length, wavelengthNm: wl, materials: list });
      }
      if (p === "/api/snell" && req.method === "POST") {
        const body = await readBody(req);
        return sendJSON(res, 200, computeSnell(body, materials));
      }
      if (p === "/api/snell" && req.method === "GET") {
        const body = Object.fromEntries(url.searchParams.entries());
        return sendJSON(res, 200, computeSnell(body, materials));
      }
      if (p === "/api/trace" && req.method === "POST") {
        const body = await readBody(req);
        let bench = body.bench;
        if (!bench && body.presetId) {
          const found = data.presets.presets.find((x) => x.id === body.presetId);
          if (!found || !found.bench) throw bad("presetId must name a ray-optics preset");
          bench = found.bench;
        }
        if (!bench || typeof bench !== "object") throw bad("Provide a bench object or presetId");
        if (bench.elements && bench.elements.length > 40) throw bad("At most 40 elements");
        const t = traceBench(bench, materials, { minX: -40, minY: -40, maxX: 1040, maxY: 660 });
        return sendJSON(res, 200, {
          segments: t.segments.map((s) => ({ x1: round(s.a.x, 2), y1: round(s.a.y, 2), x2: round(s.b.x, 2), y2: round(s.b.y, 2), wavelengthNm: s.wl, intensity: round(s.intensity, 4) })),
          tirCount: t.tirCount,
          primaryEvent: t.primary ? { ...t.primary, normal: undefined, point: { x: round(t.primary.point.x, 2), y: round(t.primary.point.y, 2) } } : null,
        });
      }
      if (p.startsWith("/api/")) return sendJSON(res, 404, { error: "not_found", message: "Unknown API route " + p });
      if (req.method !== "GET" && req.method !== "HEAD") return sendJSON(res, 405, { error: "method_not_allowed", message: "Method not allowed" });
      return serveStatic(req, res, url.pathname);
    } catch (err) {
      const status = err.status || 500;
      return sendJSON(res, status, { error: err.code || "internal_error", message: status === 500 ? "Unexpected server error" : err.message });
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  createServer().listen(port, () => {
    console.log("Wave & Optics Playground running at http://localhost:" + port);
  });
}
