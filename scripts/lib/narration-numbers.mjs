// Narration-vs-simModel quantity audit.
//
// A step may not quote a measured quantity the model never produces. "9000 watts"
// fails when every sampled simModel output is 86 W. Universal constants the model
// is not meant to compute (20°C, 18 blades) are listed in allowNumbers.
//
// Samples cover the step's active state (variant defaults overlaid with step.sim),
// every variant, and each control at its min, mid, and max. An exact citation must
// round to a sampled output. An inequality (≥, sub-, …) passes when a sampled
// output lies on that side and within 10× of the cited value.

const UNIT_LITERALS = [
  "milliseconds",
  "microseconds",
  "millisecond",
  "microsecond",
  "kilonewtons",
  "kilonewton",
  "megawatts",
  "megawatt",
  "kilowatts",
  "kilowatt",
  "micrometres",
  "micrometers",
  "micrometre",
  "micrometer",
  "kilometres",
  "kilometers",
  "kilometre",
  "kilometer",
  "newtons",
  "newton",
  "seconds",
  "second",
  "metres",
  "meters",
  "metre",
  "meter",
  "degrees",
  "degree",
  "percent",
  "kelvin",
  "tesla",
  "blades",
  "blade",
  "watts",
  "watt",
  "m/s²",
  "m/s2",
  "km/h",
  "km/s",
  "m/s",
  "mph",
  "kWh",
  "kPa",
  "MPa",
  "GPa",
  "°C",
  "°F",
  "℃",
  "kW",
  "MW",
  "GW",
  "kN",
  "µm",
  "μm",
  "µs",
  "μs",
  "mm",
  "cm",
  "km",
  "ms",
  "um",
  "us",
  "Pa",
  "MN",
  "%",
  "×",
  "°",
  "W",
  "N",
  "K",
  "T",
  "m",
  "s",
  "x",
];

const UNITS = [...UNIT_LITERALS].sort((a, b) => b.length - a.length || a.localeCompare(b));

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const PREFIX = String.raw`(?:(?<cmp>>=|<=|≥|≤|>|<)|(?<approx>~|≈)|(?<word>at\s+least|at\s+most|sub|over|under|above|below)[\s-]*)?`;
const SIGN = String.raw`(?<sign>[+−-])?`;
const NUM = String.raw`(?<num>\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)`;
const UNIT_SRC = UNITS.map(escapeRegExp).join("|");

const RATIO_RE = new RegExp(
  String.raw`(?<![A-Za-z0-9_.])${PREFIX}${SIGN}${NUM}\s*:\s*(?<den>\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)(?![A-Za-z0-9.])`,
  "giu",
);

const QUANTITY_RE = new RegExp(
  String.raw`(?<![A-Za-z0-9_.])${PREFIX}${SIGN}${NUM}\s*(?<unit>${UNIT_SRC})(?![A-Za-z0-9µμ°/%])`,
  "giu",
);

function decimalPlaces(raw) {
  const s = String(raw ?? "").replace(/,/g, "");
  const i = s.indexOf(".");
  return i < 0 ? 0 : s.length - i - 1;
}

function signedNumber(sign, raw) {
  const n = Number(String(raw ?? "").replace(/,/g, ""));
  if (!Number.isFinite(n)) return null;
  if (sign === "-" || sign === "−") return -n;
  return n;
}

function comparisonOf(groups) {
  const word = String(groups.word ?? "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
  if (word === "at most") return "<=";
  if (word === "sub" || word === "under" || word === "below") return "<";
  if (word === "at least" || word === "over" || word === "above") return ">=";
  if (groups.approx) return "approx";
  const raw = groups.cmp;
  if (raw === "≥" || raw === ">=") return ">=";
  if (raw === "≤" || raw === "<=") return "<=";
  if (raw === ">") return ">";
  if (raw === "<") return "<";
  return null;
}

function quantityFromMatch(match, kind) {
  const groups = match.groups ?? {};
  const value = signedNumber(groups.sign, groups.num);
  if (value == null) return null;
  const den = kind === "ratio" ? signedNumber("", groups.den) : null;
  if (kind === "ratio" && den == null) return null;
  return {
    kind,
    raw: match[0].replace(/\s+/g, " ").trim(),
    value,
    decimals: decimalPlaces(groups.num),
    den,
    denDecimals: kind === "ratio" ? decimalPlaces(groups.den) : 0,
    unit: kind === "ratio" ? "ratio" : String(groups.unit ?? ""),
    cmp: comparisonOf(groups),
  };
}

/**
 * Numeric literals that carry a unit, including ratios (`8:1`), multipliers
 * (`30×`), and word units (`watts`, `blades`). Bare indexes (`O(1)`, `slot 1`,
 * `step 6`) are not quantities.
 * @param {string} text
 */
export function extractNarrationQuantities(text) {
  const src = String(text ?? "");
  if (!src) return [];
  const found = [];
  const spans = [];
  for (const match of src.matchAll(RATIO_RE)) {
    const start = match.index ?? 0;
    const qty = quantityFromMatch(match, "ratio");
    if (!qty) continue;
    spans.push([start, start + match[0].length]);
    found.push({ at: start, qty });
  }
  for (const match of src.matchAll(QUANTITY_RE)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (spans.some(([a, b]) => start < b && end > a)) continue;
    const qty = quantityFromMatch(match, "quantity");
    if (qty) found.push({ at: start, qty });
  }
  found.sort((a, b) => a.at - b.at);
  return found.map((item) => item.qty);
}

/**
 * A cited number matches a model output when rounding the output to the
 * citation's decimal places reproduces the citation.
 */
export function numbersMatch(cited, output, decimals = 0) {
  if (!Number.isFinite(cited) || !Number.isFinite(output)) return false;
  const d = Math.max(0, Math.min(8, decimals | 0));
  const factor = 10 ** d;
  const rounded = Math.round(output * factor) / factor;
  const scale = Math.max(1, Math.abs(cited));
  return Math.abs(cited - rounded) <= 1e-9 * scale;
}

function onSide(cmp, cited, output) {
  if (!Number.isFinite(output)) return false;
  switch (cmp) {
    case ">=":
      return output >= cited - 1e-9;
    case ">":
      return output > cited + 1e-9;
    case "<=":
      return output <= cited + 1e-9;
    case "<":
      return output < cited - 1e-9;
    default:
      return false;
  }
}

function sameOrder(cited, output) {
  const a = Math.abs(cited);
  const b = Math.abs(output);
  if (a === 0) return b <= 0.51;
  const ratio = b / a;
  return ratio >= 0.1 && ratio <= 10;
}

function approxMatch(cited, output, decimals) {
  if (numbersMatch(cited, output, decimals)) return true;
  if (!Number.isFinite(output)) return false;
  const tol = Math.max(0.51, Math.abs(cited) * 0.05);
  return Math.abs(cited - output) <= tol;
}

function bagHas(bag, pred) {
  for (const v of bag) {
    if (pred(v)) return true;
  }
  return false;
}

function quantitySatisfied(qty, bag) {
  if (qty.kind === "ratio") {
    const numOk =
      qty.cmp && qty.cmp !== "approx"
        ? bagHas(bag, (v) => onSide(qty.cmp, qty.value, v) && sameOrder(qty.value, v))
        : qty.cmp === "approx"
          ? bagHas(bag, (v) => approxMatch(qty.value, v, qty.decimals))
          : bagHas(bag, (v) => numbersMatch(qty.value, v, qty.decimals));
    const denOk = bagHas(bag, (v) => numbersMatch(qty.den, v, qty.denDecimals));
    return numOk && denOk;
  }
  if (qty.cmp === "approx") return bagHas(bag, (v) => approxMatch(qty.value, v, qty.decimals));
  if (qty.cmp) return bagHas(bag, (v) => onSide(qty.cmp, qty.value, v) && sameOrder(qty.value, v));
  return bagHas(bag, (v) => numbersMatch(qty.value, v, qty.decimals));
}

const UNIT_CANON = new Map(
  [
    ["w", "w"],
    ["watt", "w"],
    ["watts", "w"],
    ["kw", "kw"],
    ["kilowatt", "kw"],
    ["kilowatts", "kw"],
    ["mw", "mw"],
    ["megawatt", "mw"],
    ["megawatts", "mw"],
    ["%", "%"],
    ["percent", "%"],
    ["pct", "%"],
    ["um", "um"],
    ["µm", "um"],
    ["μm", "um"],
    ["mm", "mm"],
    ["cm", "cm"],
    ["m", "m"],
    ["km", "km"],
    ["meter", "m"],
    ["meters", "m"],
    ["metre", "m"],
    ["metres", "m"],
    ["blade", "blade"],
    ["blades", "blade"],
    ["°c", "degc"],
    ["℃", "degc"],
    ["°f", "degf"],
    ["kpa", "kpa"],
    ["pa", "pa"],
    ["mpa", "mpa"],
    ["m/s", "m/s"],
    ["km/h", "km/h"],
    ["km/s", "km/s"],
    ["mph", "mph"],
    ["×", "x"],
    ["x", "x"],
    ["ratio", "ratio"],
    ["s", "s"],
    ["second", "s"],
    ["seconds", "s"],
    ["n", "n"],
    ["newton", "n"],
    ["newtons", "n"],
    ["kn", "kn"],
    ["kilonewton", "kn"],
    ["kilonewtons", "kn"],
    ["k", "k"],
    ["kelvin", "k"],
    ["t", "t"],
    ["tesla", "t"],
  ].map(([k, v]) => [k.normalize("NFKC").toLowerCase(), v]),
);

export function canonUnit(unit) {
  const key = String(unit ?? "")
    .normalize("NFKC")
    .replace(/\s+/g, "")
    .toLowerCase();
  return UNIT_CANON.get(key) ?? key;
}

function normalizeAllow(list) {
  if (!Array.isArray(list)) return [];
  return list.filter(
    (x) => (typeof x === "number" && Number.isFinite(x)) || (typeof x === "string" && x.trim()),
  );
}

function isAllowed(qty, allow) {
  for (const entry of allow) {
    if (typeof entry === "number") {
      if (numbersMatch(qty.value, entry, Math.max(qty.decimals, decimalPlaces(String(entry))))) return true;
      continue;
    }
    const parsed = extractNarrationQuantities(entry);
    if (parsed.length === 0) {
      const n = Number(String(entry).replace(/,/g, "").trim());
      if (Number.isFinite(n) && numbersMatch(qty.value, n, qty.decimals)) return true;
      continue;
    }
    for (const opt of parsed) {
      if (qty.kind === "ratio" || opt.kind === "ratio") {
        if (
          qty.kind === "ratio" &&
          opt.kind === "ratio" &&
          numbersMatch(qty.value, opt.value, Math.max(qty.decimals, opt.decimals)) &&
          numbersMatch(qty.den, opt.den, Math.max(qty.denDecimals, opt.denDecimals))
        ) {
          return true;
        }
        continue;
      }
      if (canonUnit(qty.unit) !== canonUnit(opt.unit)) continue;
      if (numbersMatch(qty.value, opt.value, Math.max(qty.decimals, opt.decimals))) return true;
    }
  }
  return false;
}

function nearestValue(cited, bag) {
  let best = null;
  let bestD = Infinity;
  for (const v of bag) {
    if (!Number.isFinite(v)) continue;
    const d = Math.abs(v - cited);
    if (d < bestD) {
      bestD = d;
      best = v;
    }
  }
  return best;
}

function formatNear(n) {
  if (Math.abs(n - Math.round(n)) < 1e-9) return String(Math.round(n));
  return String(Number(n.toFixed(6)));
}

function formatFailure(step, source, qty, bag) {
  const where = source === "successText" ? "tryOut.successText" : "narration";
  const near = nearestValue(qty.value, bag);
  const hint =
    near == null ? "simModel returned no numeric outputs" : `nearest sampled value is ${formatNear(near)}`;
  return `step ${step}: ${where} cites "${qty.raw}", which simModel does not produce across this step's active state, variants, and control bounds (${hint})`;
}

/**
 * @param {{ step?: number, narration?: string, successText?: string, allowNumbers?: unknown[], values?: Iterable<number> }} input
 * @returns {string[]}
 */
export function auditNarrationNumbers({
  step = 0,
  narration = "",
  successText = "",
  allowNumbers = [],
  values = [],
} = {}) {
  const failures = [];
  const allow = normalizeAllow(allowNumbers);
  const bag = values instanceof Set ? values : new Set(values);
  const fields = [
    ["narration", narration],
    ["successText", successText],
  ];
  for (const [source, text] of fields) {
    for (const qty of extractNarrationQuantities(text)) {
      if (isAllowed(qty, allow)) continue;
      if (quantitySatisfied(qty, bag)) continue;
      failures.push(formatFailure(step, source, qty, bag));
    }
  }
  return failures;
}

/** Finite numbers a simModel result actually computed, including numbers written into its strings. */
export function collectNumericOutputs(value, into = new Set(), seen = new WeakSet()) {
  if (typeof value === "number") {
    if (Number.isFinite(value)) into.add(value);
    return into;
  }
  if (typeof value === "string") {
    for (const match of value.matchAll(/-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\d+(?:\.\d+)?/g)) {
      const n = Number(match[0].replace(/,/g, ""));
      if (Number.isFinite(n)) into.add(n);
    }
    return into;
  }
  if (!value || typeof value !== "object") return into;
  if (seen.has(value)) return into;
  seen.add(value);
  const entries = Array.isArray(value) ? value : Object.values(value);
  for (const entry of entries) collectNumericOutputs(entry, into, seen);
  return into;
}

export function snapControlMid(min, max, step) {
  const raw = (min + max) / 2;
  if (!Number.isFinite(step) || step <= 0) return raw;
  const snapped = min + Math.round((raw - min) / step) * step;
  return Math.min(max, Math.max(min, Number(snapped.toFixed(6))));
}

function runSim(simModel, params, variantName, samples) {
  try {
    const out = simModel(params, variantName, 0);
    if (out && typeof out === "object") samples.push(out);
  } catch {
    try {
      const out = simModel(params, variantName);
      if (out && typeof out === "object") samples.push(out);
    } catch {
      /* a throwing sample is not a number source */
    }
  }
}

/**
 * simModel results for one step: active state, each variant's own defaults,
 * and every control at min, mid, and max (plus the all-min and all-max corners).
 */
export function sampleSimEnvelope(simModel, { variants, controls, stepSim } = {}) {
  const samples = [];
  const variantList =
    Array.isArray(variants) && variants.length
      ? variants
      : [{ name: "default", defaults: {} }];
  const ctrls = (Array.isArray(controls) ? controls : []).filter(
    (c) => c && c.id && Number.isFinite(Number(c.min)) && Number.isFinite(Number(c.max)),
  );
  const overlay = stepSim && typeof stepSim === "object" ? stepSim : {};

  for (const variant of variantList) {
    const defaults = variant?.defaults && typeof variant.defaults === "object" ? variant.defaults : {};
    const name = variant?.name ?? "default";
    const active = { ...defaults, ...overlay };
    runSim(simModel, active, name, samples);
    runSim(simModel, { ...defaults }, name, samples);
    for (const ctrl of ctrls) {
      const min = Number(ctrl.min);
      const max = Number(ctrl.max);
      const mid = snapControlMid(min, max, Number(ctrl.step) || 0);
      for (const val of [min, mid, max]) {
        runSim(simModel, { ...active, [ctrl.id]: val }, name, samples);
      }
    }
    if (ctrls.length >= 2 && ctrls.length <= 6) {
      runSim(
        simModel,
        { ...active, ...Object.fromEntries(ctrls.map((c) => [c.id, Number(c.min)])) },
        name,
        samples,
      );
      runSim(
        simModel,
        { ...active, ...Object.fromEntries(ctrls.map((c) => [c.id, Number(c.max)])) },
        name,
        samples,
      );
    }
  }
  return samples;
}

export function studioCitesQuantities(config) {
  const steps = Array.isArray(config?.steps) ? config.steps : [];
  return steps.some(
    (step) =>
      extractNarrationQuantities(step?.narration).length > 0 ||
      extractNarrationQuantities(step?.tryOut?.successText).length > 0,
  );
}

/**
 * Audit every step of a STUDIO_CONFIG against simModel.
 * @returns {string[]} failure lines
 */
export function auditStudioNarration(config, simModel) {
  const steps = Array.isArray(config?.steps) ? config.steps : [];
  if (typeof simModel !== "function") {
    if (!studioCitesQuantities(config)) return [];
    return [
      "narration numbers: simModel could not be loaded from the page, so cited quantities could not be checked",
    ];
  }
  const globalAllow = normalizeAllow(config?.allowNumbers);
  const failures = [];
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i] ?? {};
    const samples = sampleSimEnvelope(simModel, {
      variants: config?.variants,
      controls: config?.controls,
      stepSim: step.sim,
    });
    const values = new Set();
    for (const sample of samples) collectNumericOutputs(sample, values);
    failures.push(
      ...auditNarrationNumbers({
        step: typeof step.step === "number" ? step.step : i,
        narration: step.narration ?? "",
        successText: step.tryOut?.successText ?? "",
        allowNumbers: [...globalAllow, ...normalizeAllow(step.allowNumbers)],
        values,
      }),
    );
  }
  return failures;
}

/** Marker written into standalone studio HTML just after the model script. */
export const SIM_MODEL_MARKER = "globalThis.__vizSimModel";

export function extractSimModelSource(html) {
  if (typeof html !== "string") return null;
  const markerAt = html.indexOf(SIM_MODEL_MARKER);
  if (markerAt < 0) return null;
  const scriptAt = html.lastIndexOf("<script>", markerAt);
  if (scriptAt < 0) return null;
  return html.slice(scriptAt + "<script>".length, markerAt);
}

/**
 * Evaluate the model prefix of a built studio page.
 * @returns {{ simModel: Function|null, error: string|null }}
 */
export function loadSimModelFromHtml(html) {
  const src = extractSimModelSource(html);
  if (src == null) return { simModel: null, error: "simModel marker missing" };
  try {
    const fn = new Function(`${src}\nreturn typeof simModel === "function" ? simModel : null;`);
    const simModel = fn();
    if (typeof simModel !== "function") {
      return { simModel: null, error: "simModel is not a function" };
    }
    return { simModel, error: null };
  } catch (err) {
    return { simModel: null, error: err?.message ?? String(err) };
  }
}

/**
 * The planted fault for verify:controls. Narration quotes 9000 watts; the model
 * only ever returns 86 W.
 */
export function plantedNarrationMismatch() {
  return auditStudioNarration(
    {
      steps: [
        {
          step: 2,
          narration: "The core dumps 9000 watts into the bypass stream.",
          sim: {},
        },
      ],
      variants: [{ name: "cruise", label: "Cruise", defaults: {} }],
      controls: [],
    },
    () => ({ powerW: 86 }),
  );
}

/**
 * Run the audit against a built page. A page with no cited quantities passes
 * even when the model cannot be loaded; a page that cites quantities must load.
 * @param {string} html
 * @param {object|null} config parsed STUDIO_CONFIG
 */
export function auditPageNarration(html, config) {
  if (!config) return [];
  const loaded = loadSimModelFromHtml(html);
  if (!loaded.simModel) {
    if (!studioCitesQuantities(config)) return [];
    return [
      `narration numbers: simModel could not be loaded from the page (${loaded.error}), so cited quantities could not be checked`,
    ];
  }
  return auditStudioNarration(config, loaded.simModel);
}
