// Made by Farbod Yekta.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { snell, refractiveIndex, doubleSlit, traceBench, criticalAngle } from "../web/optics.js";
import { createServer } from "../api/server.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const materials = JSON.parse(readFileSync(path.join(root, "data/materials.json"), "utf8")).materials;
const presets = JSON.parse(readFileSync(path.join(root, "data/presets.json"), "utf8")).presets;
const bounds = { minX: -40, minY: -40, maxX: 1040, maxY: 660 };

test("Snell's law and TIR", () => {
  const r = snell({ n1: 1, n2: 1.5, angleDeg: 45 });
  assert.ok(Math.abs(r.refractedAngleDeg - 28.1255) < 1e-3);
  const t = snell({ n1: 1.5, n2: 1, angleDeg: 45 });
  assert.equal(t.totalInternalReflection, true);
  assert.ok(Math.abs(criticalAngle(1.5, 1) - 41.8103) < 1e-3);
});

test("dispersion: blue bends more than red in glass", () => {
  const flint = materials.find((m) => m.id === "flint-glass");
  assert.ok(refractiveIndex(flint, 450) > refractiveIndex(flint, 650));
  assert.ok(Math.abs(refractiveIndex(flint, 587.56) - flint.n) < 1e-9);
});

test("double-slit fringe spacing", () => {
  const r = doubleSlit({ wavelengthNm: 550, slitSeparationUm: 100, screenDistanceMm: 1000 });
  assert.ok(Math.abs(r.fringeSpacingMm - 5.5) < 1e-9);
  assert.equal(r.intensity, 1);
});

test("presets trace without errors", () => {
  for (const p of presets.filter((x) => x.bench)) {
    const t = traceBench(p.bench, materials, bounds);
    assert.ok(t.segments.length > 0, p.id);
  }
  const tir = presets.find((p) => p.id === "total-internal-reflection");
  assert.ok(traceBench(tir.bench, materials, bounds).tirCount > 0);
});

test("REST API endpoints", async () => {
  const server = createServer().listen(0);
  const port = server.address().port;
  const base = "http://localhost:" + port;
  try {
    assert.equal((await (await fetch(base + "/api/health")).json()).status, "ok");
    assert.equal((await (await fetch(base + "/api/presets")).json()).count, presets.length);
    assert.equal((await (await fetch(base + "/api/materials")).json()).count, materials.length);
    const s = await (await fetch(base + "/api/snell", { method: "POST", body: JSON.stringify({ n1: 1.5, n2: 1, angleDeg: 50 }) })).json();
    assert.equal(s.totalInternalReflection, true);
    const i = await (await fetch(base + "/api/snell", { method: "POST", body: JSON.stringify({ calculation: "interference", wavelengthNm: 550, slitSeparationUm: 100 }) })).json();
    assert.equal(i.fringeSpacingMm, 5.5);
    assert.equal((await fetch(base + "/api/snell", { method: "POST", body: "{bad" })).status, 400);
  } finally {
    server.close();
  }
});
