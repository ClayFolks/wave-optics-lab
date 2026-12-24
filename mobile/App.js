// Made by Farbod Yekta.
/**
 * Wave & Optics Playground — React Native (Expo) companion app.
 * Tabs: optical presets, Snell's law & thin-lens calculator, material explorer.
 */
import React, { useMemo, useState } from "react";
import {
  SafeAreaView,
  ScrollView,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  Linking,
} from "react-native";
import presetsData from "./data/presets.json";
import materialsData from "./data/materials.json";

const MATERIALS = materialsData.materials;
const PRESETS = presetsData.presets;
const DEG = Math.PI / 180;
const LAMBDA_D = 587.56;
const WEB_URL = "https://clayfolks.github.io/wave-optics-lab/";

const C = {
  bg: "#070b14",
  panel: "#101728",
  panel2: "#0c1324",
  line: "#22304d",
  text: "#e6edf9",
  muted: "#8e9cb8",
  accent: "#4fd1ff",
  gold: "#f5c56b",
  good: "#34d399",
  warn: "#fb7185",
};

function refractiveIndex(m, wl) {
  if (!m) return 1;
  if (!m.abbe || m.abbe <= 0) return m.n;
  const denom = 1 / (486.13 * 486.13) - 1 / (656.27 * 656.27);
  const B = (m.n - 1) / (m.abbe * denom);
  const A = m.n - B / (LAMBDA_D * LAMBDA_D);
  return A + B / (wl * wl);
}

function snell(n1, n2, angleDeg) {
  const sin2 = (n1 / n2) * Math.sin(angleDeg * DEG);
  const critical = n1 > n2 ? Math.asin(n2 / n1) / DEG : null;
  if (sin2 >= 1) return { refracted: null, critical, tir: true, reflectance: 1 };
  const cos1 = Math.cos(angleDeg * DEG);
  const cos2 = Math.sqrt(1 - sin2 * sin2);
  const rs = (n1 * cos1 - n2 * cos2) / (n1 * cos1 + n2 * cos2);
  const rp = (n1 * cos2 - n2 * cos1) / (n1 * cos2 + n2 * cos1);
  return { refracted: Math.asin(sin2) / DEG, critical, tir: false, reflectance: (rs * rs + rp * rp) / 2 };
}

function wavelengthColor(wl) {
  let r = 0, g = 0, b = 0;
  if (wl < 440) { r = -(wl - 440) / 60; b = 1; }
  else if (wl < 490) { g = (wl - 440) / 50; b = 1; }
  else if (wl < 510) { g = 1; b = -(wl - 510) / 20; }
  else if (wl < 580) { r = (wl - 510) / 70; g = 1; }
  else if (wl < 645) { r = 1; g = -(wl - 645) / 65; }
  else { r = 1; }
  const c = (v) => Math.round(255 * Math.max(0, Math.min(1, v)));
  return "rgb(" + c(r) + "," + c(g) + "," + c(b) + ")";
}

const fmt = (v, d = 2) => (v == null || !Number.isFinite(v) ? "—" : v.toFixed(d));
const numOr = (s, fallback) => {
  const v = parseFloat(String(s).replace(",", "."));
  return Number.isFinite(v) ? v : fallback;
};

function Card({ title, children }) {
  return (
    <View style={styles.card}>
      {title ? <Text style={styles.cardTitle}>{title}</Text> : null}
      {children}
    </View>
  );
}

function KV({ k, v, color }) {
  return (
    <View style={styles.kv}>
      <Text style={styles.kvKey}>{k}</Text>
      <Text style={[styles.kvVal, color ? { color } : null]}>{v}</Text>
    </View>
  );
}

function Field({ label, value, onChangeText }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        style={styles.input}
        value={String(value)}
        onChangeText={onChangeText}
        keyboardType="numbers-and-punctuation"
        placeholderTextColor={C.muted}
      />
    </View>
  );
}

function MaterialPicker({ label, value, onChange }) {
  return (
    <View style={{ marginBottom: 10 }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.chips}>
        {MATERIALS.map((m) => (
          <TouchableOpacity key={m.id} style={[styles.chip, value === m.id && styles.chipActive]} onPress={() => onChange(m.id)}>
            <Text style={[styles.chipText, value === m.id && styles.chipTextActive]}>{m.name}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

function PresetsTab() {
  const [selected, setSelected] = useState(PRESETS[0] ? PRESETS[0].id : null);
  const preset = PRESETS.find((p) => p.id === selected);
  return (
    <ScrollView contentContainerStyle={styles.content}>
      {PRESETS.map((p) => {
        const active = p.id === selected;
        const b = p.bench;
        return (
          <TouchableOpacity key={p.id} onPress={() => setSelected(p.id)} activeOpacity={0.8}>
            <View style={[styles.card, active && styles.cardActive]}>
              <View style={styles.rowBetween}>
                <Text style={styles.presetName}>{p.name}</Text>
                <Text style={[styles.badge, p.mode === "waves" && styles.badgeWave]}>{p.mode === "waves" ? "Waves" : "Rays"}</Text>
              </View>
              <Text style={styles.summary}>{p.summary}</Text>
              {active && b ? (
                <View style={styles.detail}>
                  <KV k="Light" v={b.whiteLight ? "White light" : b.source.wavelengthNm + " nm"} color={b.whiteLight ? C.gold : wavelengthColor(b.source.wavelengthNm)} />
                  <KV k="Rays" v={String(b.source.rayCount) + (b.source.mode === "point" ? " (point source)" : " (parallel)")} />
                  <KV k="Source angle" v={b.source.angle + "°"} />
                  {b.elements.map((el) => (
                    <KV
                      key={el.id}
                      k={el.type.replace(/-/g, " ")}
                      v={
                        el.focalLength ? "f = " + el.focalLength + " · " + (MATERIALS.find((m) => m.id === el.material) || {}).name
                          : el.radius ? "R = " + el.radius + " · f = " + el.radius / 2
                          : el.material ? (MATERIALS.find((m) => m.id === el.material) || {}).name
                          : "—"
                      }
                    />
                  ))}
                </View>
              ) : null}
              {active && p.wave ? (
                <View style={styles.detail}>
                  <KV k="Wavelength" v={p.wave.wavelengthNm + " nm"} color={wavelengthColor(p.wave.wavelengthNm)} />
                  <KV k="Slit separation" v={p.wave.slitSeparationUm + " µm"} />
                  <KV k="Screen distance" v={p.wave.screenDistanceMm + " mm"} />
                  <KV k="Fringe spacing λL ⁄ d" v={fmt(((p.wave.wavelengthNm * 1e-6) * p.wave.screenDistanceMm) / (p.wave.slitSeparationUm * 1e-3), 3) + " mm"} />
                </View>
              ) : null}
              {active ? (
                <TouchableOpacity style={styles.linkBtn} onPress={() => Linking.openURL(WEB_URL + "?preset=" + p.id)}>
                  <Text style={styles.linkText}>Open in the interactive web lab →</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

function CalculatorTab() {
  const [m1, setM1] = useState("air");
  const [m2, setM2] = useState("crown-glass");
  const [angle, setAngle] = useState("45");
  const [wl, setWl] = useState("589");
  const [focal, setFocal] = useState("200");
  const [objectDist, setObjectDist] = useState("500");
  const [lensType, setLensType] = useState("converging");

  const res = useMemo(() => {
    const w = numOr(wl, 589);
    const n1 = refractiveIndex(MATERIALS.find((m) => m.id === m1), w);
    const n2 = refractiveIndex(MATERIALS.find((m) => m.id === m2), w);
    const a = Math.max(0, Math.min(90, numOr(angle, 45)));
    return { n1, n2, a, ...snell(n1, n2, a) };
  }, [m1, m2, angle, wl]);

  const lens = useMemo(() => {
    const f0 = Math.abs(numOr(focal, 200));
    const f = lensType === "diverging" ? -f0 : f0;
    const dO = numOr(objectDist, 500);
    if (!dO || Math.abs(dO - f) < 1e-9) return { f, dI: Infinity, m: null };
    const dI = 1 / (1 / f - 1 / dO);
    return { f, dI, m: -dI / dO };
  }, [focal, objectDist, lensType]);

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Card title="Snell's Law">
        <MaterialPicker label="From medium (n₁)" value={m1} onChange={setM1} />
        <MaterialPicker label="To medium (n₂)" value={m2} onChange={setM2} />
        <View style={styles.row}>
          <Field label="Incidence angle (°)" value={angle} onChangeText={setAngle} />
          <Field label="Wavelength (nm)" value={wl} onChangeText={setWl} />
        </View>
        <KV k="n₁ at λ" v={fmt(res.n1, 4)} />
        <KV k="n₂ at λ" v={fmt(res.n2, 4)} />
        <KV k="Refracted angle θ₂" v={res.tir ? "none" : fmt(res.refracted) + "°"} />
        <KV k="Critical angle θc" v={res.critical == null ? "n/a (n₁ < n₂)" : fmt(res.critical) + "°"} />
        <KV k="Fresnel reflectance" v={fmt(res.reflectance * 100, 2) + " %"} />
        <KV k="Result" v={res.tir ? "Total internal reflection" : "Refraction"} color={res.tir ? C.warn : C.good} />
        <Text style={styles.formula}>n₁ sin θ₁ = n₂ sin θ₂</Text>
      </Card>

      <Card title="Thin Lens & Mirror Equation">
        <View style={styles.chips}>
          {["converging", "diverging"].map((t) => (
            <TouchableOpacity key={t} style={[styles.chip, lensType === t && styles.chipActive]} onPress={() => setLensType(t)}>
              <Text style={[styles.chipText, lensType === t && styles.chipTextActive]}>{t === "converging" ? "Converging" : "Diverging"}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={styles.row}>
          <Field label="Focal length |f|" value={focal} onChangeText={setFocal} />
          <Field label="Object distance dₒ" value={objectDist} onChangeText={setObjectDist} />
        </View>
        <KV k="Signed focal length" v={fmt(lens.f, 1)} />
        <KV k="Image distance dᵢ" v={Number.isFinite(lens.dI) ? fmt(lens.dI, 1) : "∞ (image at infinity)"} />
        <KV k="Magnification m" v={lens.m == null ? "—" : fmt(lens.m, 3)} />
        <KV
          k="Image"
          v={
            !Number.isFinite(lens.dI) ? "At infinity"
              : (lens.dI > 0 ? "Real, " : "Virtual, ") + (lens.m < 0 ? "inverted, " : "upright, ") + (Math.abs(lens.m) > 1 ? "magnified" : "reduced")
          }
          color={C.gold}
        />
        <Text style={styles.formula}>1 ⁄ f = 1 ⁄ dₒ + 1 ⁄ dᵢ · m = −dᵢ ⁄ dₒ (same units as f)</Text>
      </Card>
    </ScrollView>
  );
}

function MaterialsTab() {
  const [wl, setWl] = useState("589");
  const [selected, setSelected] = useState("diamond");
  const w = numOr(wl, 589);
  const m = MATERIALS.find((x) => x.id === selected) || MATERIALS[0];
  const n = refractiveIndex(m, w);
  const nAir = refractiveIndex(MATERIALS.find((x) => x.id === "air"), w);
  const crit = n > nAir ? Math.asin(nAir / n) / DEG : null;
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Card title="Refractive Index Explorer">
        <Field label="Wavelength (nm)" value={wl} onChangeText={setWl} />
        <View style={[styles.wlBar, { backgroundColor: wavelengthColor(w) }]} />
        {MATERIALS.map((x) => (
          <TouchableOpacity key={x.id} onPress={() => setSelected(x.id)} style={[styles.matRow, selected === x.id && styles.cardActive]}>
            <View style={[styles.dot, { backgroundColor: x.color || C.accent }]} />
            <Text style={styles.matName}>{x.name}</Text>
            <Text style={styles.matNum}>n {fmt(refractiveIndex(x, w), 4)}</Text>
            <Text style={styles.matNum}>V {x.abbe ? fmt(x.abbe, 1) : "—"}</Text>
          </TouchableOpacity>
        ))}
      </Card>
      <Card title={m.name}>
        {m.note ? <Text style={styles.summary}>{m.note}</Text> : null}
        <KV k="n_d (587.56 nm)" v={fmt(m.n, 4)} />
        <KV k={"n at " + w + " nm"} v={fmt(n, 4)} color={wavelengthColor(w)} />
        <KV k="Abbe number V_d" v={m.abbe ? fmt(m.abbe, 2) : "—"} />
        <KV k="Critical angle to air" v={crit == null ? "n/a" : fmt(crit) + "°"} />
        <KV k="Speed of light in medium" v={fmt(299792.458 / n, 0) + " km/s"} />
        <KV k="Brewster angle from air" v={fmt(Math.atan(n / nAir) / DEG) + "°"} />
        <Text style={styles.formula}>Dispersion from Cauchy's equation fitted to n_d and V_d.</Text>
      </Card>
    </ScrollView>
  );
}

const TABS = [
  { id: "presets", label: "Presets" },
  { id: "calc", label: "Calculator" },
  { id: "materials", label: "Materials" },
];

export default function App() {
  const [tab, setTab] = useState("presets");
  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor={C.bg} />
      <View style={styles.header}>
        <Text style={styles.title}>Wave & Optics Playground</Text>
        <Text style={styles.subtitle}>Ray optics · Snell's law · Interference</Text>
      </View>
      <View style={styles.tabs}>
        {TABS.map((t) => (
          <TouchableOpacity key={t.id} style={[styles.tab, tab === t.id && styles.tabActive]} onPress={() => setTab(t.id)}>
            <Text style={[styles.tabText, tab === t.id && styles.tabTextActive]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {tab === "presets" ? <PresetsTab /> : tab === "calc" ? <CalculatorTab /> : <MaterialsTab />}
      <Text style={styles.footer}>Copyright (c) 2026 ClayFolks</Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  header: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8 },
  title: { color: C.text, fontSize: 22, fontWeight: "700" },
  subtitle: { color: C.muted, fontSize: 13, marginTop: 2 },
  tabs: { flexDirection: "row", marginHorizontal: 16, backgroundColor: C.panel, borderRadius: 999, padding: 4, borderWidth: 1, borderColor: C.line },
  tab: { flex: 1, paddingVertical: 8, borderRadius: 999, alignItems: "center" },
  tabActive: { backgroundColor: C.accent },
  tabText: { color: C.muted, fontWeight: "600" },
  tabTextActive: { color: "#04101c" },
  content: { padding: 16, paddingBottom: 24 },
  card: { backgroundColor: C.panel, borderRadius: 14, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: "#1a2540" },
  cardActive: { borderColor: C.gold },
  cardTitle: { color: C.accent, fontSize: 12, fontWeight: "700", letterSpacing: 1.4, textTransform: "uppercase", marginBottom: 10 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  presetName: { color: C.text, fontSize: 16, fontWeight: "700", flexShrink: 1 },
  badge: { color: C.accent, fontSize: 11, borderWidth: 1, borderColor: C.accent, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, overflow: "hidden" },
  badgeWave: { color: "#a78bfa", borderColor: "#a78bfa" },
  summary: { color: C.muted, fontSize: 13, marginTop: 6, lineHeight: 18 },
  detail: { marginTop: 10, borderTopWidth: 1, borderTopColor: "#1a2540", paddingTop: 8 },
  kv: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 },
  kvKey: { color: C.muted, fontSize: 13, flexShrink: 1 },
  kvVal: { color: C.text, fontSize: 13, fontWeight: "600", marginLeft: 10 },
  linkBtn: { marginTop: 10 },
  linkText: { color: C.accent, fontWeight: "600" },
  row: { flexDirection: "row", gap: 10 },
  field: { flex: 1, marginBottom: 10 },
  fieldLabel: { color: C.muted, fontSize: 12, marginBottom: 4 },
  input: { backgroundColor: C.panel2, color: C.text, borderWidth: 1, borderColor: C.line, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 15 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 6 },
  chip: { borderWidth: 1, borderColor: C.line, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: C.panel2 },
  chipActive: { borderColor: C.accent, backgroundColor: "#13243f" },
  chipText: { color: C.muted, fontSize: 12 },
  chipTextActive: { color: C.accent, fontWeight: "700" },
  formula: { color: C.muted, fontSize: 12, marginTop: 8 },
  wlBar: { height: 6, borderRadius: 3, marginBottom: 10 },
  matRow: { flexDirection: "row", alignItems: "center", paddingVertical: 9, paddingHorizontal: 8, borderRadius: 8, borderWidth: 1, borderColor: "transparent" },
  dot: { width: 12, height: 12, borderRadius: 6, marginRight: 8 },
  matName: { color: C.text, flex: 1, fontSize: 14 },
  matNum: { color: "#c5d0e6", width: 78, textAlign: "right", fontSize: 13 },
  footer: { color: C.muted, textAlign: "center", fontSize: 12, paddingVertical: 8 },
});
