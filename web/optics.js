// Made by Farbod Yekta.
/**
 * Wave & Optics Playground physics core.
 * Pure ES module (no DOM) shared by the web app, the REST API and tests:
 * Cauchy dispersion from n_d and Abbe number, Snell's law, Fresnel reflectance,
 * critical angle, 2D geometric ray tracing (lenses, mirrors, prisms, blocks)
 * and double-slit / dual-source interference.
 */

export const LAMBDA_D = 587.56;
export const LAMBDA_F = 486.13;
export const LAMBDA_C = 656.27;

const DEG = Math.PI / 180;
const EPS = 1e-6;

// ---------------------------------------------------------------- colour ---
/** Approximate visible-spectrum wavelength (nm) to linear-ish sRGB (0..255). */
export function wavelengthToRGB(wl) {
  let r = 0, g = 0, b = 0;
  if (wl >= 380 && wl < 440) { r = -(wl - 440) / 60; b = 1; }
  else if (wl < 490) { g = (wl - 440) / 50; b = 1; }
  else if (wl < 510) { g = 1; b = -(wl - 510) / 20; }
  else if (wl < 580) { r = (wl - 510) / 70; g = 1; }
  else if (wl < 645) { r = 1; g = -(wl - 645) / 65; }
  else if (wl <= 780) { r = 1; }
  let f = 1;
  if (wl >= 380 && wl < 420) f = 0.3 + 0.7 * (wl - 380) / 40;
  else if (wl > 700 && wl <= 780) f = 0.3 + 0.7 * (780 - wl) / 80;
  else if (wl < 380 || wl > 780) f = 0;
  const gamma = (c) => Math.round(255 * Math.pow(c * f, 0.8));
  return [gamma(r), gamma(g), gamma(b)];
}

export function wavelengthToCSS(wl, alpha = 1) {
  const [r, g, b] = wavelengthToRGB(wl);
  return "rgba(" + r + "," + g + "," + b + "," + alpha + ")";
}

export function spectrumName(wl) {
  if (wl < 380) return "Ultraviolet";
  if (wl < 450) return "Violet";
  if (wl < 485) return "Blue";
  if (wl < 500) return "Cyan";
  if (wl < 565) return "Green";
  if (wl < 590) return "Yellow";
  if (wl < 625) return "Orange";
  if (wl <= 750) return "Red";
  return "Infrared";
}

// ------------------------------------------------------------- materials ---
/** Cauchy coefficients A, B (nm^2) derived from n_d and the Abbe number V_d. */
export function cauchyCoefficients(material) {
  const nd = material.n;
  const vd = material.abbe;
  if (!vd || vd <= 0) return { A: nd, B: 0 };
  if (!Number.isFinite(vd)) return { A: nd, B: 0 };
  const denom = 1 / (LAMBDA_F * LAMBDA_F) - 1 / (LAMBDA_C * LAMBDA_C);
  const B = (nd - 1) / (vd * denom);
  const A = nd - B / (LAMBDA_D * LAMBDA_D);
  return { A, B };
}

/** Refractive index of a material at a wavelength (nm) via Cauchy's equation. */
export function refractiveIndex(material, wl = LAMBDA_D) {
  if (!material) return 1;
  if (material.id === "vacuum") return 1;
  const { A, B } = cauchyCoefficients(material);
  return A + B / (wl * wl);
}

export function findMaterial(materials, id) {
  return materials.find((m) => m.id === id) || null;
}

// ------------------------------------------------------------- interface ---
/**
 * Snell's law + unpolarised Fresnel reflectance at a planar interface.
 * Angles in degrees, measured from the surface normal.
 */
export function snell({ n1, n2, angleDeg }) {
  const t1 = angleDeg * DEG;
  const sin1 = Math.sin(t1);
  const cos1 = Math.cos(t1);
  const criticalAngleDeg = n1 > n2 ? Math.asin(n2 / n1) / DEG : null;
  const sin2 = (n1 / n2) * sin1;
  if (sin2 >= 1 - 1e-12) {
    return {
      n1, n2, incidenceAngleDeg: angleDeg, refractedAngleDeg: null, criticalAngleDeg,
      totalInternalReflection: true, reflectance: 1, transmittance: 0, deviationDeg: null,
    };
  }
  const cos2 = Math.sqrt(1 - sin2 * sin2);
  const rs = (n1 * cos1 - n2 * cos2) / (n1 * cos1 + n2 * cos2);
  const rp = (n1 * cos2 - n2 * cos1) / (n1 * cos2 + n2 * cos1);
  const R = Math.min(1, (rs * rs + rp * rp) / 2);
  const t2 = Math.asin(sin2) / DEG;
  return {
    n1, n2, incidenceAngleDeg: angleDeg, refractedAngleDeg: t2, criticalAngleDeg,
    totalInternalReflection: false, reflectance: R, transmittance: 1 - R,
    deviationDeg: angleDeg - t2,
  };
}

export function criticalAngle(n1, n2) {
  return n1 > n2 ? Math.asin(n2 / n1) / DEG : null;
}

// -------------------------------------------------------------- vectors ---
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
const mul = (a, s) => ({ x: a.x * s, y: a.y * s });
const dot = (a, b) => a.x * b.x + a.y * b.y;
const len = (a) => Math.hypot(a.x, a.y);
const unit = (a) => { const l = len(a) || 1; return { x: a.x / l, y: a.y / l }; };
const rot = (a, rad) => ({ x: a.x * Math.cos(rad) - a.y * Math.sin(rad), y: a.x * Math.sin(rad) + a.y * Math.cos(rad) });

export function reflectDir(d, n) {
  return sub(d, mul(n, 2 * dot(d, n)));
}

/** Vector refraction; returns null on TIR. n faces the incoming ray. */
export function refractDir(d, n, eta) {
  const cosi = -dot(n, d);
  const k = 1 - eta * eta * (1 - cosi * cosi);
  if (k < 0) return null;
  return add(mul(d, eta), mul(n, eta * cosi - Math.sqrt(k)));
}

// -------------------------------------------------------------- geometry ---
/** Build drawable / traceable geometry for an element in world units. */
export function elementGeometry(el) {
  const c = { x: el.x, y: el.y };
  const a = (el.rotation || 0) * DEG;
  const axis = rot({ x: 1, y: 0 }, a); // optical axis direction
  const tang = rot({ x: 0, y: 1 }, a);
  const g = { type: el.type, c, axis, tang, el };
  if (el.type === "converging-lens" || el.type === "diverging-lens") {
    const h = (el.height || 200) / 2;
    g.kind = "lens";
    g.a = add(c, mul(tang, -h));
    g.b = add(c, mul(tang, h));
    g.f = el.type === "diverging-lens" ? -Math.abs(el.focalLength || 150) : Math.abs(el.focalLength || 150);
  } else if (el.type === "flat-mirror") {
    const h = (el.length || 200) / 2;
    g.kind = "flat-mirror";
    g.a = add(c, mul(tang, -h));
    g.b = add(c, mul(tang, h));
  } else if (el.type === "curved-mirror") {
    const R = Math.abs(el.radius || 300);
    const concave = el.concave !== false;
    const half = Math.min((el.length || 220) / 2, R * 0.95);
    g.kind = "curved-mirror";
    g.R = R;
    g.concave = concave;
    // Concave: centre of curvature on the incoming (left) side.
    g.center = concave ? sub(c, mul(axis, R)) : add(c, mul(axis, R));
    g.halfAngle = Math.asin(half / R);
    g.vertexAngle = Math.atan2(c.y - g.center.y, c.x - g.center.x);
    g.f = concave ? R / 2 : -R / 2;
  } else if (el.type === "prism" || el.type === "glass-block") {
    g.kind = "glass";
    let local;
    if (el.type === "glass-block") {
      const w = (el.width || 150) / 2, h = (el.height || 220) / 2;
      local = [{ x: -w, y: -h }, { x: w, y: -h }, { x: w, y: h }, { x: -w, y: h }];
    } else if (el.shape === "right-angle") {
      const s = el.size || 200;
      local = [{ x: -s / 2, y: -s / 2 }, { x: -s / 2, y: s / 2 }, { x: s / 2, y: s / 2 }];
    } else {
      const s = el.size || 200;
      const hgt = (s * Math.sqrt(3)) / 2;
      local = [{ x: 0, y: (-2 * hgt) / 3 }, { x: s / 2, y: hgt / 3 }, { x: -s / 2, y: hgt / 3 }];
    }
    g.poly = local.map((p) => add(c, rot(p, a)));
    g.centroid = mul(g.poly.reduce((s, p) => add(s, p), { x: 0, y: 0 }), 1 / g.poly.length);
  }
  return g;
}

function segHit(o, d, a, b) {
  const e = sub(b, a);
  const denom = d.x * e.y - d.y * e.x;
  if (Math.abs(denom) < 1e-12) return null;
  const ao = sub(a, o);
  const t = (ao.x * e.y - ao.y * e.x) / denom;
  const u = (ao.x * d.y - ao.y * d.x) / denom;
  if (t <= EPS || u < -1e-9 || u > 1 + 1e-9) return null;
  return t;
}

function circleHits(o, d, c, R) {
  const oc = sub(o, c);
  const b = dot(oc, d);
  const cc = dot(oc, oc) - R * R;
  const disc = b * b - cc;
  if (disc < 0) return [];
  const s = Math.sqrt(disc);
  return [-b - s, -b + s].filter((t) => t > EPS);
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

function pointInPoly(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const pi = poly[i], pj = poly[j];
    if ((pi.y > p.y) !== (pj.y > p.y) && p.x < ((pj.x - pi.x) * (p.y - pi.y)) / (pj.y - pi.y) + pi.x) inside = !inside;
  }
  return inside;
}

function distToSeg(p, a, b) {
  const ab = sub(b, a);
  const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / (dot(ab, ab) || 1)));
  return len(sub(p, add(a, mul(ab, t))));
}

/** Does the element contain point p (used for medium lookup)? */
export function containsPoint(g, p) {
  return g.kind === "glass" && pointInPoly(p, g.poly);
}

/** Hit test for pointer selection. */
export function hitElement(g, p, tol = 12) {
  if (g.kind === "lens" || g.kind === "flat-mirror") return distToSeg(p, g.a, g.b) <= tol;
  if (g.kind === "glass") {
    if (pointInPoly(p, g.poly)) return true;
    for (let i = 0; i < g.poly.length; i++) if (distToSeg(p, g.poly[i], g.poly[(i + 1) % g.poly.length]) <= tol) return true;
    return false;
  }
  if (g.kind === "curved-mirror") {
    const v = sub(p, g.center);
    if (Math.abs(len(v) - g.R) > tol) return false;
    return Math.abs(angleDiff(Math.atan2(v.y, v.x), g.vertexAngle)) <= g.halfAngle + 0.05;
  }
  return false;
}

function nearestHit(o, d, geoms) {
  let best = null;
  for (const g of geoms) {
    if (g.kind === "lens" || g.kind === "flat-mirror") {
      const t = segHit(o, d, g.a, g.b);
      if (t && (!best || t < best.t)) best = { t, g };
    } else if (g.kind === "glass") {
      for (let i = 0; i < g.poly.length; i++) {
        const a = g.poly[i], b = g.poly[(i + 1) % g.poly.length];
        const t = segHit(o, d, a, b);
        if (t && (!best || t < best.t)) best = { t, g, edge: [a, b] };
      }
    } else if (g.kind === "curved-mirror") {
      for (const t of circleHits(o, d, g.center, g.R)) {
        const p = add(o, mul(d, t));
        const v = sub(p, g.center);
        if (Math.abs(angleDiff(Math.atan2(v.y, v.x), g.vertexAngle)) > g.halfAngle) continue;
        // Only reflect from the coated front: rays arriving from the centre side for concave.
        const fromCenterSide = dot(d, sub(g.center, p)) < 0;
        if (g.concave ? !fromCenterSide : fromCenterSide) continue;
        if (!best || t < best.t) best = { t, g };
      }
    }
  }
  return best;
}

function boundaryT(o, d, bounds) {
  let t = Infinity;
  if (d.x > EPS) t = Math.min(t, (bounds.maxX - o.x) / d.x);
  if (d.x < -EPS) t = Math.min(t, (bounds.minX - o.x) / d.x);
  if (d.y > EPS) t = Math.min(t, (bounds.maxY - o.y) / d.y);
  if (d.y < -EPS) t = Math.min(t, (bounds.minY - o.y) / d.y);
  return Number.isFinite(t) ? Math.max(t, 0) : 2000;
}

function mediumAt(p, geoms, ambient) {
  for (const g of geoms) if (containsPoint(g, p)) return g.el.material || "crown-glass";
  return ambient;
}

/**
 * Trace all rays for a bench.
 * bench: { source, elements, ambient, whiteLight, showReflections }
 * Returns { segments: [{a,b,wl,intensity,tir}], events: [...], tirCount }
 */
export function traceBench(bench, materials, bounds) {
  const geoms = (bench.elements || []).map(elementGeometry);
  const mat = (id) => findMaterial(materials, id) || { id, n: 1, abbe: null };
  const src = bench.source || {};
  const ambient = bench.ambient || "air";
  const count = Math.max(1, Math.min(21, Math.round(src.rayCount || 5)));
  const spread = (src.spread || 0) * DEG;
  const base = (src.angle || 0) * DEG;
  const beam = src.beamWidth ?? 140;
  const dir0 = { x: Math.cos(base), y: Math.sin(base) };
  const perp = { x: -dir0.y, y: dir0.x };
  const wavelengths = bench.whiteLight
    ? [415, 440, 465, 490, 515, 540, 565, 590, 615, 640, 665, 690]
    : [src.wavelengthNm || 532];

  const rays = [];
  for (let i = 0; i < count; i++) {
    const f = count === 1 ? 0 : i / (count - 1) - 0.5;
    let o, d;
    if (src.mode === "point") {
      const ang = base + f * spread;
      o = { x: src.x, y: src.y };
      d = { x: Math.cos(ang), y: Math.sin(ang) };
    } else {
      o = add({ x: src.x, y: src.y }, mul(perp, f * beam));
      d = dir0;
    }
    for (const wl of wavelengths) rays.push({ o, d, wl, intensity: bench.whiteLight ? 1 : 1, depth: 0 });
  }

  const segments = [];
  const events = [];
  let tirCount = 0;
  let guard = 0;
  const maxDepth = 14;
  while (rays.length && guard++ < 4000) {
    const ray = rays.pop();
    if (ray.intensity < 0.015 || ray.depth > maxDepth) continue;
    const hit = nearestHit(ray.o, ray.d, geoms);
    const tEnd = hit ? hit.t : boundaryT(ray.o, ray.d, bounds);
    const end = add(ray.o, mul(ray.d, tEnd));
    segments.push({ a: ray.o, b: end, wl: ray.wl, intensity: ray.intensity });
    if (!hit) continue;
    if (segments.length > 3000) break;
    const g = hit.g;
    const p = end;
    const push = (o, d, intensity) => rays.push({ o, d, wl: ray.wl, intensity, depth: ray.depth + 1 });

    if (g.kind === "lens") {
      // Thin-lens deviation with chromatic focal length from lensmaker's equation.
      const nd = refractiveIndex(mat(g.el.material || "crown-glass"), LAMBDA_D);
      const nl = refractiveIndex(mat(g.el.material || "crown-glass"), ray.wl);
      const na = refractiveIndex(mat(ambient), ray.wl);
      const ratio = (nd - na) / Math.max(1e-6, nl - na);
      const f = g.f * ratio;
      const s = dot(ray.d, g.axis) >= 0 ? 1 : -1;
      const F = mul(g.axis, s);
      const mIn = dot(ray.d, g.tang) / dot(ray.d, F);
      const h = dot(sub(p, g.c), g.tang);
      const mOut = mIn - h / f;
      const dOut = unit(add(F, mul(g.tang, mOut)));
      // Glass reflection loss at two surfaces (~4% each).
      push(add(p, mul(dOut, 1e-3)), dOut, ray.intensity * 0.92);
      events.push({ kind: "lens", point: p, height: h, focalLength: f, wl: ray.wl });
    } else if (g.kind === "flat-mirror" || g.kind === "curved-mirror") {
      let n;
      if (g.kind === "flat-mirror") n = g.axis;
      else n = unit(sub(g.center, p));
      if (dot(n, ray.d) > 0) n = mul(n, -1);
      const dOut = reflectDir(ray.d, n);
      const inc = Math.acos(Math.min(1, -dot(n, ray.d))) / DEG;
      push(add(p, mul(dOut, 1e-3)), dOut, ray.intensity * 0.95);
      events.push({ kind: g.kind, point: p, incidenceAngleDeg: inc, reflectionAngleDeg: inc, wl: ray.wl });
    } else if (g.kind === "glass") {
      const [ea, eb] = hit.edge;
      const e = sub(eb, ea);
      let nOut = unit({ x: e.y, y: -e.x });
      if (dot(nOut, sub(mul(add(ea, eb), 0.5), g.centroid)) < 0) nOut = mul(nOut, -1);
      const before = add(p, mul(ray.d, -1e-2));
      const entering = !pointInPoly(before, g.poly);
      const glassId = g.el.material || "crown-glass";
      const outsideId = mediumAt(before, geoms.filter((x) => x !== g), ambient);
      const n1 = refractiveIndex(mat(entering ? outsideId : glassId), ray.wl);
      const n2 = refractiveIndex(mat(entering ? glassId : outsideId), ray.wl);
      const n = entering ? nOut : mul(nOut, -1);
      const cosi = Math.max(0, -dot(n, ray.d));
      const incDeg = Math.acos(Math.min(1, cosi)) / DEG;
      const res = snell({ n1, n2, angleDeg: incDeg });
      const dRefl = reflectDir(ray.d, n);
      const ev = {
        kind: g.el.type, point: p, entering, n1, n2, material: glassId, wl: ray.wl,
        incidenceAngleDeg: incDeg, refractedAngleDeg: res.refractedAngleDeg,
        criticalAngleDeg: res.criticalAngleDeg, totalInternalReflection: res.totalInternalReflection,
        reflectance: res.reflectance, normal: n,
      };
      events.push(ev);
      if (res.totalInternalReflection) {
        tirCount++;
        push(add(p, mul(dRefl, 1e-3)), dRefl, ray.intensity);
        segments[segments.length - 1].tir = false;
        continue;
      }
      const dRefr = unit(refractDir(ray.d, n, n1 / n2));
      if (bench.showReflections !== false && res.reflectance > 0.004) {
        push(add(p, mul(dRefl, 1e-3)), dRefl, ray.intensity * res.reflectance);
      }
      push(add(p, mul(dRefr, 1e-3)), dRefr, ray.intensity * res.transmittance);
    }
  }
  // Choose the most informative event for the readout: TIR first, then glass interface, then mirror.
  const primary =
    events.find((e) => e.totalInternalReflection) ||
    events.find((e) => e.n1 !== undefined) ||
    events.find((e) => e.incidenceAngleDeg !== undefined) ||
    events[0] || null;
  return { segments, events, tirCount, primary };
}

// ---------------------------------------------------------- interference ---
/**
 * Double-slit interference. Units: wavelength nm, slit separation µm,
 * screen distance mm, screen position mm from centre.
 */
export function doubleSlit({ wavelengthNm, slitSeparationUm, screenDistanceMm, phaseOffsetDeg = 0, slitWidthUm = 0, positionMm = 0 }) {
  const lambda = wavelengthNm * 1e-6; // mm
  const d = slitSeparationUm * 1e-3; // mm
  const L = screenDistanceMm;
  const y1 = positionMm - d / 2;
  const y2 = positionMm + d / 2;
  const r1 = Math.hypot(L, y1);
  const r2 = Math.hypot(L, y2);
  const phase = ((2 * Math.PI) / lambda) * (r2 - r1) + phaseOffsetDeg * DEG;
  let I = Math.pow(Math.cos(phase / 2), 2);
  if (slitWidthUm > 0) {
    const a = slitWidthUm * 1e-3;
    const theta = Math.atan2(positionMm, L);
    const beta = (Math.PI * a * Math.sin(theta)) / lambda;
    const env = Math.abs(beta) < 1e-12 ? 1 : Math.sin(beta) / beta;
    I *= env * env;
  }
  const fringeSpacingMm = (lambda * L) / d;
  const theta1 = Math.asin(Math.min(1, lambda / d)) / DEG;
  return {
    wavelengthNm, slitSeparationUm, screenDistanceMm, phaseOffsetDeg, positionMm,
    pathDifferenceMm: r2 - r1, phaseDifferenceRad: phase, intensity: I,
    fringeSpacingMm, firstOrderAngleDeg: theta1,
    order: phase / (2 * Math.PI),
  };
}

/** Intensity profile along the detector screen (positions in mm). */
export function fringeProfile(params, halfRangeMm, samples = 241) {
  const out = [];
  for (let i = 0; i < samples; i++) {
    const positionMm = -halfRangeMm + (2 * halfRangeMm * i) / (samples - 1);
    out.push({ positionMm, intensity: doubleSlit({ ...params, positionMm }).intensity });
  }
  return out;
}
