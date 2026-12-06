import { biggestSwings, majorityThreshold, minimalRangeCoalitions, seatRows, type SeatRow } from "./app/analysis";
import { effectiveSeats, MAX_TOTAL, MIN_TOTAL, normalizeSeats, seatsOf, withSplit, withTotal } from "./app/chamber";
import { hemicycleLayout, seatSlots, seatsToAnimate } from "./app/hemicycle";
import { changeShare, provinceViews, type ProvinceView } from "./app/map";
import { seatColor, seatLabel, seatLr, type Family } from "./app/labels";
import { decodeState, encodeState, type AppState } from "./app/url";
import {
  CURRENT_SYSTEM,
  gallagher,
  nationalVotes,
  differingProvinces,
  officialResult,
  officialSeats,
  runScenario,
  type Election,
  type Scenario,
} from "./engine/scenario";

interface IndexEntry {
  id: string;
  date: string;
  seats: number;
}

const BASE = import.meta.env.BASE_URL;
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const nf = new Intl.NumberFormat("es-ES");
const nf1 = new Intl.NumberFormat("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const SVG = "http://www.w3.org/2000/svg";
const HEMI_PAD = 0.06;
const HEMI_VIEWBOX = `${-1 - HEMI_PAD} ${-1 - HEMI_PAD} ${2 + 2 * HEMI_PAD} ${1 + 2 * HEMI_PAD}`;

// Titles appear in the eyebrow and the share text; the card descriptions live in index.html.
const PRESETS: { id: string; title: string; scenario: Omit<Scenario, "grouping"> }[] = [
  {
    id: "actual",
    title: "Sistema actual",
    scenario: { method: "dhondt", districts: "province", threshold: { pct: 3, scope: "district" } },
  },
  {
    id: "proporcional",
    title: "Cada voto vale igual",
    scenario: {
      method: "dhondt",
      districts: "province",
      threshold: { pct: 0, scope: "national" },
      seats: { provincial: 0, national: 350, minimum: 2 },
    },
  },
  {
    id: "proporcional5",
    title: "Con listón del 5\u00a0%",
    scenario: {
      method: "dhondt",
      districts: "province",
      threshold: { pct: 5, scope: "national" },
      seats: { provincial: 0, national: 350, minimum: 2 },
    },
  },
  {
    id: "ganador",
    title: "El ganador se lo lleva todo",
    scenario: { method: "winner-takes-all", districts: "province", threshold: { pct: 0, scope: "district" } },
  },
  {
    id: "mixto",
    title: "Mixto a la alemana",
    scenario: {
      method: "dhondt",
      districts: "province",
      threshold: { pct: 3, scope: "district" },
      seats: { provincial: 300, national: 50, minimum: 2 },
    },
  },
];

interface MapDoc {
  viewBox: string;
  inset: { x: number; y: number; w: number; h: number };
  provinces: { code: number; name: string; d: string; marker?: { cx: number; cy: number; r: number } }[];
}
type MapMode = "winner" | "change";

interface PopulationDoc {
  years: Record<string, Record<string, number>>;
}
interface ApportionmentDoc {
  elections: Record<string, { population_year: number | null }>;
}

let index: IndexEntry[] = [];
let families: Record<string, Family> = {};
let populationDoc: PopulationDoc = { years: {} };
let apportionmentDoc: ApportionmentDoc = { elections: {} };
let dataReady = false;
let mapDoc: MapDoc | null = null;
let mapMode: MapMode = "winner";
let lastMap: (() => void) | null = null; // redraws the map for the latest scenario (mode switch)
let shareSentence = ""; // plain-text headline with its election and rules, for the share sheet

/** Official population used for this election's seat apportionment, if we have a verified one. */
function populationFor(electionId: string): Record<string, number> | undefined {
  const y = apportionmentDoc.elections[electionId]?.population_year;
  return y == null ? undefined : populationDoc.years[String(y)];
}
const cache = new Map<string, Promise<Election>>();
let state: AppState = decodeState(location.hash);
let prevSeatKeys: string[] | null = null;

const getJSON = <T>(path: string): Promise<T> =>
  fetch(`${BASE}${path}`).then((r) => {
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
    return r.json() as Promise<T>;
  });
const loadElection = (id: string) => {
  if (!cache.has(id)) cache.set(id, getJSON<Election>(`congreso/${id}.json`));
  return cache.get(id)!;
};

function electionLabel(e: IndexEntry): string {
  if (e.id === "2019-04") return "abr 2019";
  if (e.id === "2019-11") return "nov 2019";
  return e.id;
}

function sameScenario(a: Omit<Scenario, "grouping">, b: Scenario): boolean {
  return (
    a.method === b.method &&
    a.districts === b.districts &&
    a.threshold.pct === b.threshold.pct &&
    a.threshold.scope === b.threshold.scope &&
    JSON.stringify(seatsOf(a.seats)) === JSON.stringify(seatsOf(b.seats))
  );
}

/**
 * Deliberate changes (preset, election, dropdown) animate the seats; dragging a slider doesn't.
 * Renders are coalesced to one per frame, however many input events arrive.
 */
let renderQueued = false;
let animateQueued = false;
function scheduleRender(animate: boolean) {
  animateQueued ||= animate;
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    const a = animateQueued;
    animateQueued = false;
    void render(a);
  });
}

function setState(next: AppState, animate = true) {
  state = next;
  history.replaceState(null, "", `#${encodeState(state)}`);
  scheduleRender(animate);
}

// ---------- static controls ----------

/** Elections already held whose official data isn't published yet (checked against the Ministerio del
 *  Interior files on 2026-12-05). Shown as "pronto"; drop an entry once its data is in index.json. */
const UPCOMING: { id: string; date: string }[] = [{ id: "2026", date: "2026-11-29" }];
const soonMessage = (u: { date: string }) =>
  `Aún no hay datos oficiales de las elecciones del ${fullDate.format(dateOf(u))}. Llegarán pronto.`;

function buildChips() {
  const box = $("#elections");
  box.innerHTML = "";
  for (const e of index) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip";
    b.textContent = electionLabel(e);
    b.setAttribute("role", "radio");
    b.dataset.id = e.id;
    b.addEventListener("click", () => setState({ ...state, election: e.id }));
    box.append(b);
  }
  for (const u of upcoming()) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip chip-soon";
    b.setAttribute("aria-disabled", "true");
    b.setAttribute("aria-label", `${u.id}: datos pendientes`);
    b.title = soonMessage(u);
    b.innerHTML = `${u.id}<span class="soon">pronto</span>`;
    b.addEventListener("click", () => toast(soonMessage(u)));
    box.append(b);
  }
  buildStepper();
}

const upcoming = () => UPCOMING.filter((u) => !index.some((e) => e.id === u.id));

const longDate = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", timeZone: "UTC" });
const fullDate = new Intl.DateTimeFormat("es-ES", { dateStyle: "long", timeZone: "UTC" });
const dateOf = (e: Pick<IndexEntry, "date">) => new Date(`${e.date}T00:00:00Z`);

/** The compact picker for screens where the chips don't fit: prev / next and a native select. */
function buildStepper() {
  const select = $<HTMLSelectElement>("#election-select");
  select.innerHTML = "";
  for (const e of index) select.add(new Option(fullDate.format(dateOf(e)), e.id));
  for (const u of upcoming()) {
    const o = new Option(`${fullDate.format(dateOf(u))} · pronto`, "");
    o.disabled = true;
    select.add(o);
  }
  select.addEventListener("change", () => setState({ ...state, election: select.value }));

  const step = (by: number) => {
    const next = index[index.findIndex((e) => e.id === state.election) + by];
    if (next) setState({ ...state, election: next.id });
    else if (by > 0 && upcoming().length) toast(soonMessage(upcoming()[0]!)); // past the last: what's coming
  };
  $("#step-prev").addEventListener("click", () => step(-1));
  $("#step-next").addEventListener("click", () => step(1));

  const ticks = $("#ticks");
  ticks.innerHTML = "";
  const t0 = dateOf(index[0]!).getTime();
  const all = [...index, ...upcoming()];
  const span = dateOf(all[all.length - 1]!).getTime() - t0 || 1;
  for (const e of all) {
    const t = document.createElement("span");
    t.className = index.includes(e as IndexEntry) ? "tick" : "tick tick-soon";
    t.dataset.id = e.id;
    t.style.left = `${((dateOf(e).getTime() - t0) / span) * 100}%`;
    ticks.append(t);
  }

  // Chips when they all fit on one line, the stepper otherwise.
  const nav = $(".elections");
  const box = $("#elections");
  const fit = () => nav.classList.toggle("fits", box.scrollWidth <= box.clientWidth);
  new ResizeObserver(fit).observe(nav);
  fit();
}

function syncStepper() {
  const i = index.findIndex((e) => e.id === state.election);
  const e = index[i];
  if (!e) return;
  $<HTMLSelectElement>("#election-select").value = e.id;
  const year = $("#pick-year");
  const label = e.id.slice(0, 4);
  if (year.textContent !== label) {
    year.textContent = label;
    year.classList.remove("swap");
    void year.offsetWidth; // restart the animation
    if (dataReady) year.classList.add("swap");
  }
  $("#pick-date").textContent = longDate.format(dateOf(e));
  $<HTMLButtonElement>("#step-prev").disabled = i === 0;
  const last = i === index.length - 1;
  const next = $<HTMLButtonElement>("#step-next");
  next.disabled = last && upcoming().length === 0;
  next.classList.toggle("step-soon", last && upcoming().length > 0);
  for (const t of document.querySelectorAll<HTMLElement>(".tick")) t.classList.toggle("on", t.dataset.id === e.id);
}

/** The preset buttons are static in index.html (no layout jump on load); attach their behaviour here. */
function buildPresets() {
  for (const p of PRESETS) {
    const b = document.querySelector<HTMLButtonElement>(`.preset[data-id="${p.id}"]`);
    if (!b) throw new Error(`Preset button "${p.id}" missing from index.html`);
    b.addEventListener("click", () =>
      setState({ ...state, scenario: { ...p.scenario, grouping: state.scenario.grouping } }),
    );
  }
}

function bindControls() {
  const form = $<HTMLFormElement>("#controls");
  form.addEventListener("input", (ev) => {
    const animate = (ev.target as HTMLElement).tagName === "SELECT";
    const f = new FormData(form);
    const pct = Number(f.get("pct"));
    const minimum = Number(f.get("minimum") ?? seatsOf(state.scenario.seats).minimum);
    (form.elements.namedItem("pctOut") as HTMLOutputElement).textContent = `${nf.format(pct)}\u00a0%`;
    setState(
      {
        ...state,
        scenario: {
          method: f.get("method") as Scenario["method"],
          districts: f.get("districts") as Scenario["districts"],
          threshold: { pct, scope: f.get("scope") as Scenario["threshold"]["scope"] },
          grouping: f.get("grouping") as Scenario["grouping"],
          seats: normalizeSeats({ ...seatsOf(state.scenario.seats), minimum }),
        },
      },
      animate,
    );
  });
  const chamber = $<HTMLFormElement>("#chamber");
  chamber.addEventListener("submit", (e) => e.preventDefault());
  chamber.addEventListener("input", (ev) => {
    const target = ev.target as HTMLInputElement;
    const current = seatsOf(state.scenario.seats);
    const { eff, lockedProvinces } = chamberLock();
    const next =
      target.name === "total"
        ? withTotal(current, Number(target.value), lockedProvinces ? eff.provincial : undefined)
        : withSplit(current, Number(target.value));
    setState({ ...state, scenario: { ...state.scenario, seats: normalizeSeats(next) } }, false);
  });
  $("#share").addEventListener("click", async () => {
    const url = location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: document.title, text: shareSentence, url });
        return;
      } catch (err) {
        if ((err as DOMException).name === "AbortError") return; // user closed the share sheet
        // e.g. NotAllowedError on some desktops: fall through to the clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(`${shareSentence}\n${url}`);
      toast("Texto y enlace copiados");
    } catch {
      toast("No se pudo copiar: copia la dirección del navegador");
    }
  });
}

/** Mobile: while the rules are on screen and the hemicycle is scrolled away, a compact copy of the
 *  result (mini hemicycle + headline + share) slides in under the election chips. */
function bindMini() {
  const mini = $("#mini");
  const nav = $(".elections");
  let hemiVisible = true;
  let rulesVisible = false;
  const update = () => mini.classList.toggle("on", narrow.matches && !hemiVisible && rulesVisible);
  // The sticky chips cover the top of the viewport, so they don't count as "visible".
  const observe = (el: Element, threshold: number, set: (v: boolean) => void) => {
    const io = new IntersectionObserver(
      ([e]) => {
        set(e!.intersectionRatio >= threshold && e!.isIntersecting);
        update();
      },
      { rootMargin: `-${nav.offsetHeight}px 0px 0px 0px`, threshold: [0, threshold] },
    );
    io.observe(el);
  };
  observe($("#view"), 0.4, (v) => (hemiVisible = v));
  observe($(".rules"), 0, (v) => (rulesVisible = v));
  narrow.addEventListener("change", () => {
    update();
    fitLegend();
  });
  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(fitLegend, 150);
  });
  $("#mini-back").addEventListener("click", () =>
    $(".hero").scrollIntoView({
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      block: "start",
    }),
  );
  $("#mini-share").addEventListener("click", () => $("#share").click());
}

/** The hero shows the result as the hemicycle or as the province map. */
function bindViews() {
  // Only the view changes: no recount, just the URL and what's shown.
  const pick = (patch: Pick<AppState, "view" | "mapMode">) => {
    state = { ...state, ...patch };
    history.replaceState(null, "", `#${encodeState(state)}`);
    syncView();
  };
  for (const b of document.querySelectorAll<HTMLButtonElement>("#view-mode button"))
    b.addEventListener("click", () => pick({ view: b.dataset.view === "map" ? "map" : undefined }));
  for (const b of document.querySelectorAll<HTMLButtonElement>("#map-mode button"))
    b.addEventListener("click", () => pick({ mapMode: b.dataset.mode === "change" ? "change" : undefined }));
  $("#fair-pill").addEventListener("click", () =>
    $(".fair").scrollIntoView({
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      block: "start",
    }),
  );
}

/** Show the view and map mode the state asks for. */
function syncView() {
  const view = state.view ?? "congress";
  const box = $("#view");
  box.dataset.view = view;
  for (const o of document.querySelectorAll<HTMLElement>("#view-mode button"))
    o.setAttribute("aria-checked", String(o.dataset.view === view));
  const mode: MapMode = state.mapMode ?? "winner";
  for (const o of document.querySelectorAll<HTMLElement>("#map-mode button"))
    o.setAttribute("aria-checked", String(o.dataset.mode === mode));
  if (mode !== mapMode) {
    mapMode = mode;
    lastMap?.();
  }
}

/** First visit on the real rules: the four alternatives do one staggered lift, as a hint that they're the
 *  thing to play with. Once per load; never after the user has touched anything (reduced motion: no-op via CSS). */
function nudgePresets() {
  if (!sameScenario(CURRENT_SYSTEM, state.scenario)) return;
  const box = $("#presets");
  const cancel = () => box.classList.remove("nudge");
  window.setTimeout(() => {
    if (!sameScenario(CURRENT_SYSTEM, state.scenario)) return;
    box.classList.add("nudge");
    box.addEventListener("animationend", (e) => {
      if ((e.target as HTMLElement).dataset.id === "mixto") cancel();
    });
  }, 900);
  box.addEventListener("pointerdown", cancel, { once: true });
}

function toast(msg: string) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("on");
  setTimeout(() => t.classList.remove("on"), 1800);
}

/** The chamber the engine will actually use for this election. Without population data the provinces
 *  keep their official seats (effectiveSeats). Until the data arrives, nothing is locked. */
function chamberLock() {
  const s = state.scenario;
  const hasPop = !dataReady || !!populationFor(state.election);
  const eff = seatsOf(effectiveSeats(s.seats, hasPop));
  return { hasPop, eff, lockedProvinces: !hasPop && eff.provincial !== 0 };
}

/** A method's name inside a sentence ("con …"). */
const METHOD_PHRASE: Record<Scenario["method"], string> = {
  dhondt: "D'Hondt",
  "sainte-lague": "Sainte-Laguë",
  hare: "resto mayor (Hare)",
  droop: "resto mayor (Droop)",
  "winner-takes-all": "«el ganador se lo lleva todo»",
};

function syncControls() {
  const s = state.scenario;
  const form = $<HTMLFormElement>("#controls");
  (form.elements.namedItem("method") as HTMLSelectElement).value = s.method;
  // "¿Cómo funciona?" opens the minigame with the same method
  const help = $<HTMLAnchorElement>("#method-help");
  help.href = `juego.html#${s.method}`;
  help.title = `Un minijuego: reparte uno a uno los escaños de una provincia con ${METHOD_PHRASE[s.method]}`;
  (form.elements.namedItem("districts") as HTMLSelectElement).value = s.districts;
  (form.elements.namedItem("pct") as HTMLInputElement).value = String(s.threshold.pct);
  (form.elements.namedItem("pctOut") as HTMLOutputElement).textContent = `${nf.format(s.threshold.pct)}\u00a0%`;
  (form.elements.namedItem("scope") as HTMLSelectElement).value = s.threshold.scope;
  (form.elements.namedItem("grouping") as HTMLSelectElement).value = s.grouping;
  (form.elements.namedItem("minimum") as HTMLSelectElement).value = String(seatsOf(s.seats).minimum);
  const { hasPop, eff, lockedProvinces } = chamberLock();
  const total = eff.provincial + eff.national;
  const totalInput = $<HTMLInputElement>("#total"),
    split = $<HTMLInputElement>("#split");
  // Same 300–400 scale for every election, so 350 always sits in the same place. When the provinces are
  // locked, values below them snap back (withTotal) and the hint says why.
  totalInput.min = String(MIN_TOTAL);
  totalInput.max = String(MAX_TOTAL);
  totalInput.value = String(total);
  $("#total-hint").textContent = lockedProvinces
    ? `La Constitución permite entre ${MIN_TOTAL} y ${MAX_TOTAL}; en esta elección, desde ${eff.provincial}.`
    : `La Constitución permite entre ${MIN_TOTAL} y ${MAX_TOTAL}.`;
  $("#chamber output[name=totalOut]").textContent = String(total);
  split.max = String(total);
  split.value = String(eff.provincial);
  split.style.setProperty("--p", `${(100 * eff.provincial) / total}%`);
  split.classList.toggle("all-prov", eff.national === 0); // the default: drawn quietly
  split.disabled = lockedProvinces || s.districts === "national";
  split.setAttribute("aria-valuetext", `${eff.provincial} de provincias, ${eff.national} nacionales`);
  $("#provOut").textContent = String(eff.provincial);
  $("#natOut").textContent = String(eff.national);
  $("#house-note").hidden = hasPop;
  (form.elements.namedItem("minimum") as HTMLSelectElement).disabled = !hasPop || s.districts === "national";
  const preset = PRESETS.find((p) => sameScenario(p.scenario, s));
  for (const b of document.querySelectorAll<HTMLElement>(".preset"))
    b.setAttribute("aria-checked", String(b.dataset.id === preset?.id));
  if (!preset) $<HTMLDetailsElement>("#tweak").open = true;
  for (const b of document.querySelectorAll<HTMLElement>(".chip"))
    b.setAttribute("aria-checked", String(b.dataset.id === state.election));
  syncStepper();
  syncView();
}

// ---------- render ----------

async function render(animate = false) {
  syncControls();
  let election: Election;
  try {
    election = await loadElection(state.election);
  } catch {
    $("#headline").textContent = "No se ha encontrado esa elección.";
    return;
  }
  const year = Number(election.date.slice(0, 4));
  const g = state.scenario.grouping;
  const label = (id: string) => seatLabel(id, g, year, families, election.parties);
  const color = (id: string) => seatColor(id, g, families, election.parties);

  const population = populationFor(election.id);
  // Without verified population the provinces keep their official seats (see chamber.ts).
  const scenario = { ...state.scenario, seats: effectiveSeats(state.scenario.seats, !!population) };
  let result = runScenario(election, scenario, population);
  // The real rules show the real result. Where the published votes don't reproduce it (a known case:
  // Santa Cruz de Tenerife 1977, see pipeline/known_anomalies.json), say so instead of inventing a change.
  let unreproduced: string[] = [];
  if (sameScenario(CURRENT_SYSTEM, scenario)) {
    const real = officialResult(election, g);
    unreproduced = differingProvinces(result, real);
    result = real;
  }
  const heroNote = $("#hero-note");
  heroNote.hidden = unreproduced.length === 0;
  heroNote.textContent = unreproduced.length
    ? `Con los votos publicados, D'Hondt no reproduce el reparto oficial en ${unreproduced.join(", ")}: se muestra el resultado oficial.`
    : "";
  const official = officialSeats(election, g);
  const votes = nationalVotes(election, g);
  const rows = seatRows(result.national, official);
  const quota = majorityThreshold(result.totalSeats);

  renderHeadline(election, rows, label, result.totalSeats, result.nationalSeats);
  $("#mini-eyebrow").textContent = $("#eyebrow").textContent;
  $("#mini-headline").innerHTML = $("#headline").innerHTML;
  renderHemicycle(result.national, result.nationalSeats, election, label, color, quota, animate);
  renderTable(rows, votes, result.nationalSeats, label, color);
  // Coalitions are always counted by family: lists that ran apart (PSOE / PSC / PSdeG, the regional
  // Unidas Podemos lists…) sit together in the Congreso, and combining 30+ lists one by one explodes.
  const bloc = (id: string) => (g === "family" ? id : (election.parties[id]?.family ?? id));
  const blocSeats: Record<string, number> = {};
  for (const [id, n] of Object.entries(result.national)) blocSeats[bloc(id)] = (blocSeats[bloc(id)] ?? 0) + n;
  renderCoalitions(
    blocSeats,
    quota,
    (id) => seatLabel(id, "family", year, families, election.parties),
    (id) => seatColor(id, "family", families, election.parties),
    (id) => seatLr(id, "family", families, election.parties),
  );
  renderFairness(votes, result.national, official);
  lastMap = () => renderMap(election, provinceViews(election, result, g), result.nationalSeats, label, color);
  lastMap();
}

function renderHeadline(
  election: Election,
  rows: SeatRow[],
  label: (id: string) => string,
  totalSeats: number,
  nationalSeats: Record<string, number>,
) {
  const nat = Object.values(nationalSeats).reduce((a, b) => a + b, 0);
  const d = new Date(election.date);
  const preset = PRESETS.find((p) => sameScenario(p.scenario, state.scenario));
  void nat;
  $("#eyebrow").textContent =
    `${d.toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" })}` +
    ` · ${preset ? preset.title : "Reglas a medida"}` +
    (totalSeats !== 350 ? ` · ${totalSeats} escaños` : "");
  const { gainer, loser } = biggestSwings(rows);
  const h = $("#headline");
  const date = d.toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
  const rules =
    (preset ? `«${preset.title}»` : "reglas a medida") + (totalSeats !== 350 ? ` y ${totalSeats} escaños` : "");
  if (!gainer && !loser) {
    const real = sameScenario(CURRENT_SYSTEM, state.scenario);
    h.innerHTML = real
      ? `<span>Así quedó el Congreso.<span class="invite">¿Y si…?</span></span>`
      : `<span>Con estas reglas, nada cambiaría.</span>`;
    shareSentence = real
      ? `Así quedó el Congreso el ${date}. ¿Y si las reglas fueran otras?`
      : `Elecciones del ${date}, con ${rules}: nada cambiaría.`;
    return;
  }
  const parts: string[] = [];
  if (gainer)
    parts.push(`<mark>${label(gainer.id)}</mark> ganaría ${gainer.delta} ${gainer.delta === 1 ? "escaño" : "escaños"}`);
  if (loser) parts.push(`<mark>${label(loser.id)}</mark> perdería ${-loser.delta}`);
  h.innerHTML = `<span>${parts.join("; ")}.</span>`;
  shareSentence = `¿Y si…? Elecciones del ${date}, con ${rules}: ${h.textContent}`;
}

function renderHemicycle(
  seats: Record<string, number>,
  nationalSeats: Record<string, number>,
  election: Election,
  label: (id: string) => string,
  color: (id: string) => string,
  quota: number,
  animate: boolean,
) {
  const svg = $<SVGSVGElement>("#hemicycle");
  const lr = Object.fromEntries(
    Object.keys(seats).map((id) => [id, seatLr(id, state.scenario.grouping, families, election.parties)]),
  );
  const slots = seatSlots(seats, nationalSeats, lr);
  const order = slots.map((s) => s.id);
  const layout = hemicycleLayout(order.length);
  svg.setAttribute("viewBox", HEMI_VIEWBOX); // constant, so the page never moves when the seat count changes
  // Reuse circles: add or remove only the difference, then move them into place.
  // Layers: all seats, then a paper-coloured veil, then copies of the hovered party's seats.
  // Hover fades only the veil; fading ~350 circles at once dropped frames and looked like flicker.
  let seatLayer = svg.querySelector<SVGGElement>("g.seats");
  if (!seatLayer) {
    seatLayer = document.createElementNS(SVG, "g");
    seatLayer.classList.add("seats");
    seatLayer.id = "seats"; // also drawn by the mobile mini bar (<use href="#seats">)
    const veil = document.createElementNS(SVG, "rect");
    veil.classList.add("veil");
    const [vx, vy, vw, vh] = HEMI_VIEWBOX.split(" ");
    veil.setAttribute("x", vx!);
    veil.setAttribute("y", vy!);
    veil.setAttribute("width", vw!);
    veil.setAttribute("height", vh!);
    const hi = document.createElementNS(SVG, "g");
    hi.classList.add("hi");
    svg.replaceChildren(seatLayer, veil, hi);
  }
  const hiLayer = svg.querySelector<SVGGElement>("g.hi")!;
  const circles = [...seatLayer.querySelectorAll<SVGCircleElement>("circle")];
  while (circles.length > order.length) circles.pop()!.remove();
  while (circles.length < order.length) {
    const c = document.createElementNS(SVG, "circle");
    seatLayer.append(c);
    circles.push(c);
  }
  layout.seats.forEach((pt, i) => {
    circles[i]!.setAttribute("cx", String(pt.x));
    circles[i]!.setAttribute("cy", String(pt.y));
  });
  const keys = slots.map((x) => `${x.id}${x.national ? "/n" : ""}`);
  const changed = seatsToAnimate(prevSeatKeys, keys, animate);
  prevSeatKeys = keys;
  const rank = new Map(changed.map((i, k) => [i, k]));
  const step = Math.min(1.2, 300 / Math.max(1, changed.length)); // whole wave ≤ 0.3 s
  // Pass 1: arm the colour transition on seats that change (others switch instantly), then flush styles once.
  circles.forEach((c, i) => {
    const k = rank.get(i);
    if (k === undefined) c.classList.remove("changed");
    else {
      c.style.setProperty("--delay", `${k * step}ms`);
      c.classList.add("changed");
    }
  });
  if (changed.length) void svg.getBoundingClientRect();
  // Pass 2: apply colours (and hover behaviour).
  const tip = $("#tooltip");
  order.forEach((id, i) => {
    const c = circles[i]!;
    const col = color(id);
    const national = slots[i]!.national;
    // National seats: hollow ring in the party colour
    c.style.fill = national ? "var(--paper)" : col;
    c.style.stroke = national ? col : "var(--paper)";
    c.style.strokeWidth = String(national ? layout.seatRadius * 0.55 : 0.004);
    c.setAttribute("r", String(national ? layout.seatRadius * 0.72 : layout.seatRadius));
    c.dataset.id = id;
  });

  // Hover is handled once on the whole SVG, picking the seat nearest the pointer (within about
  // one seat spacing). Gaps between seats therefore always belong to a seat, so the highlight
  // never flashes off while moving along the arc, and it clears at once over empty space.
  // Dimming only changes when the hovered party changes.
  const reach = (layout.seatRadius * 2) ** 2;
  let hovered: string | null = null;
  const clearHover = () => {
    hovered = null;
    tip.hidden = true;
    svg.classList.remove("focus"); // the copies stay until the veil has faded out (below)
  };
  svg.onpointermove = (ev) => {
    const ctm = svg.getScreenCTM();
    if (!ctm) return;
    const pt = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(ctm.inverse());
    let best = -1;
    let bestD = reach;
    layout.seats.forEach((s, i) => {
      const d = (s.x - pt.x) ** 2 + (s.y - pt.y) ** 2;
      if (d < bestD) [best, bestD] = [i, d];
    });
    const id = best >= 0 ? order[best]! : null;
    if (!id) {
      if (hovered) clearHover();
      return;
    }
    if (id !== hovered) {
      hovered = id;
      const nat = nationalSeats[id] ?? 0;
      tip.textContent = `${label(id)} · ${seats[id]} escaños` + (nat ? ` (${nat} nacionales)` : "");
      tip.hidden = false;
      svg.classList.add("focus");
      hiLayer.replaceChildren(
        ...circles.filter((o) => o.dataset.id === id).map((o) => o.cloneNode(false) as SVGCircleElement),
      );
    }
    const box = svg.getBoundingClientRect();
    tip.style.left = `${ev.clientX - box.left}px`;
    tip.style.top = `${ev.clientY - box.top}px`;
  };
  svg.onpointerleave = clearHover;
  svg.querySelector<SVGRectElement>(".veil")!.ontransitionend = () => {
    if (!svg.classList.contains("focus")) hiLayer.replaceChildren();
  };
  // Re-render: drop any highlight at once (the copies would show stale colours).
  clearHover();
  hiLayer.replaceChildren();

  const top = Object.entries(seats).sort(([, a], [, b]) => b - a)[0];
  const winner = top && top[1] >= quota;
  $("#hemi-desc").innerHTML = top
    ? `<span class="centre-num">${top[1]}</span><span class="centre-label">${label(top[0])}${winner ? " · mayoría absoluta" : ""}</span>` +
      `<span class="centre-quota">${quota} para gobernar en solitario</span>`
    : "";

  // legend: parties with ≥1 seat, left→right
  const legend = $("#legend");
  legend.innerHTML = "";
  const seen = [...new Set(order)];
  for (const id of seen) {
    const s = document.createElement("span");
    s.className = "legend-item";
    s.dataset.seats = String(seats[id]);
    s.innerHTML = `<i style="background:${color(id)}"></i>${label(id)} <b>${seats[id]}</b>`;
    legend.append(s);
  }
  if (slots.some((x) => x.national)) {
    const s = document.createElement("span");
    s.className = "legend-item";
    s.innerHTML = `<i class="ring"></i>escaño nacional (de toda España)`;
    legend.append(s);
  }
  const more = document.createElement("button");
  more.type = "button";
  more.className = "legend-more";
  more.setAttribute("aria-controls", "legend");
  more.onclick = () => {
    legend.classList.toggle("open");
    fitLegend();
  };
  legend.append(more);
  fitLegend();
}

const narrow = matchMedia("(max-width: 959px)");

/** Narrow screens: the legend keeps a constant two-line height (so the rules below never move);
 *  the smallest parties that don't fit fold into a "+k más" button that opens the full list. */
function fitLegend() {
  const legend = $("#legend");
  const more = legend.querySelector<HTMLButtonElement>(".legend-more");
  if (!more) return;
  const parties = [...legend.querySelectorAll<HTMLElement>(".legend-item[data-seats]")];
  for (const el of parties) el.hidden = false;
  const open = legend.classList.contains("open");
  more.hidden = true;
  more.setAttribute("aria-expanded", String(open));
  if (!narrow.matches) return;
  const overflows = () => legend.scrollHeight > legend.clientHeight + 1;
  if (open) {
    more.hidden = false;
    more.textContent = "ver menos";
    return;
  }
  if (!overflows()) return;
  more.hidden = false;
  const bySize = [...parties].sort((a, b) => Number(a.dataset.seats) - Number(b.dataset.seats));
  let folded = 0;
  for (const el of bySize) {
    if (!overflows()) break;
    el.hidden = true;
    folded++;
    more.textContent = `+${folded} más`;
  }
}

function renderTable(
  rows: SeatRow[],
  votes: Record<string, number>,
  nationalSeats: Record<string, number>,
  label: (id: string) => string,
  color: (id: string) => string,
) {
  const tbody = $("#seat-table tbody");
  // Nothing changes (the real rules): the Real and Cambio columns would only repeat the seats, so hide them.
  const same = rows.every((r) => r.delta === 0);
  $("#seat-table").classList.toggle("same", same);
  $("#seats-col").textContent = same ? "Escaños" : "Escenario";
  const max = Math.max(1, ...rows.map((r) => Math.max(r.seats, r.official)));
  const totalVotes = Object.values(votes).reduce((a, b) => a + b, 0);
  tbody.innerHTML = rows
    .filter((r) => r.seats || r.official)
    .map((r) => {
      const pct = totalVotes ? (100 * (votes[r.id] ?? 0)) / totalVotes : 0;
      const delta =
        r.delta === 0
          ? `<span class="delta zero">=</span>`
          : `<span class="delta ${r.delta > 0 ? "up" : "down"}">${r.delta > 0 ? "▲&nbsp;+" : "▼&nbsp;−"}${Math.abs(r.delta)}</span>`;
      return `<tr>
      <th scope="row"><span class="swatch" style="background:${color(r.id)}"></span>${label(r.id)}<span class="vote-pct">${nf1.format(pct)} % votos</span></th>
      <td class="num"><span class="bar" style="--w:${(100 * r.seats) / max}%;--c:${color(r.id)}"></span><b>${r.seats}</b>${nationalSeats[r.id] ? `<span class="nat-count">${nationalSeats[r.id]} nac.</span>` : ""}</td>
      <td class="num muted">${r.official}</td>
      <td class="num">${delta}</td>
    </tr>`;
    })
    .join("");
}

function renderCoalitions(
  seats: Record<string, number>,
  quota: number,
  label: (id: string) => string,
  color: (id: string) => string,
  lrOf: (id: string) => number,
) {
  const lr = Object.fromEntries(Object.keys(seats).map((id) => [id, lrOf(id)]));
  const all = minimalRangeCoalitions(seats, quota, lr);
  const list = $("#coalitions");
  const note = $("#govern-note");
  if (all.length === 0) {
    note.textContent = `Ninguna combinación de partidos llega a ${quota}.`;
    list.innerHTML = "";
    return;
  }
  note.textContent =
    all[0]!.members.length === 1
      ? `${label(all[0]!.members[0]!)} tendría mayoría absoluta (${quota}).`
      : `Nadie llega solo a ${quota}. Mayorías en las que todos los socios hacen falta, de las más cercanas en el eje izquierda–derecha a las más lejanas:`;
  const total = Object.values(seats).reduce((a, b) => a + b, 0);
  list.innerHTML = all
    .slice(0, 6)
    .map(
      (c) => `<li class="coalition">
      <div class="coal-bar" aria-hidden="true">
        ${c.members.map((m) => `<span style="flex:${seats[m]};background:${color(m)}"></span>`).join("")}
        <span class="coal-rest" style="flex:${total - c.seats}"></span>
        <i class="coal-line" style="left:${(100 * quota) / total}%"></i>
      </div>
      <span class="coal-names">${c.members.map(label).join(" + ")}</span>
      <span class="coal-seats">${c.seats}</span>
    </li>`,
    )
    .join("");
}

function renderFairness(
  votes: Record<string, number>,
  seats: Record<string, number>,
  official: Record<string, number>,
) {
  const scenario = gallagher(votes, seats);
  const real = gallagher(votes, official);
  // Compare what the reader sees: one decimal
  const [a, b] = [Math.round(scenario * 10), Math.round(real * 10)];
  const pill = $("#fair-pill");
  pill.dataset.tone = a === b ? "same" : a < b ? "up" : "down";
  // Only the section's title, no verdict yet: wide screens show the section beside it already (CSS)
  pill.toggleAttribute("data-title-only", a === b && sameScenario(CURRENT_SYSTEM, state.scenario));
  $("#fair-pill-text").textContent =
    a === b
      ? sameScenario(CURRENT_SYSTEM, state.scenario)
        ? "¿Cuánto se parecen escaños y votos?"
        : "Igual de fiel a los votos que el sistema real"
      : a < b
        ? "Más fiel a los votos que el sistema real"
        : "Menos fiel a los votos que el sistema real";
  $("#fair-verdict").textContent =
    a === b
      ? sameScenario(CURRENT_SYSTEM, state.scenario)
        ? "Así de lejos quedaron escaños y votos con las reglas reales."
        : "Igual de parecido a los votos que con las reglas reales."
      : a < b
        ? "Con estas reglas, el Congreso se parece más a los votos que con las reales."
        : "Con estas reglas, el Congreso se parece menos a los votos que con las reales.";
  $("#fair").innerHTML = `
    <div class="stat"><span class="stat-num">${nf1.format(scenario)}</span><span class="stat-label">con estas reglas</span></div>
    <div class="stat muted"><span class="stat-num">${nf1.format(real)}</span><span class="stat-label">con las reglas reales</span></div>`;
}

// ---------- map ----------

/** Draw the province shapes once; renderMap only recolours them. */
function buildMap(doc: MapDoc) {
  const svg = $<SVGSVGElement>("#map");
  svg.setAttribute("viewBox", doc.viewBox);
  const shapes = document.createElementNS(SVG, "g");
  shapes.classList.add("provinces");
  for (const p of doc.provinces) {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", p.d);
    path.dataset.code = String(p.code);
    shapes.append(path);
    if (p.marker) {
      const c = document.createElementNS(SVG, "circle");
      c.setAttribute("cx", String(p.marker.cx));
      c.setAttribute("cy", String(p.marker.cy));
      c.setAttribute("r", String(p.marker.r));
      c.dataset.code = String(p.code);
      c.classList.add("marker");
      shapes.append(c);
    }
  }
  const frame = document.createElementNS(SVG, "rect");
  frame.classList.add("inset");
  for (const [k, v] of Object.entries(doc.inset))
    frame.setAttribute(k === "w" ? "width" : k === "h" ? "height" : k, String(v));
  frame.setAttribute("rx", "6");
  const hi = document.createElementNS(SVG, "g");
  hi.classList.add("hi");
  svg.replaceChildren(frame, shapes, hi);
}

function seatList(seats: Record<string, number>, label: (id: string) => string): string {
  return Object.entries(seats)
    .filter(([, n]) => n > 0)
    .sort(([, a], [, b]) => b - a)
    .map(([id, n]) => `${label(id)} ${n}`)
    .join(" · ");
}

function renderMap(
  election: Election,
  views: Map<number, ProvinceView>,
  nationalSeats: Record<string, number>,
  label: (id: string) => string,
  color: (id: string) => string,
) {
  if (!mapDoc) return;
  const svg = $<SVGSVGElement>("#map");
  const names = new Map(election.provinces.map((p) => [p.code, p.name]));
  /** [fill, opacity]. Opacity over the paper keeps the party's own hue (a colour mix shifted PP to teal). */
  const fillOf = (v: ProvinceView | undefined): [string, number] => {
    if (!v) return ["var(--paper-2)", 1];
    if (mapMode === "winner") return [v.winner ? color(v.winner) : "var(--paper-2)", 1];
    // Changes vs the real result: colour of the party that gains most here, stronger when more seats change.
    const share = changeShare(v);
    if (share === 0) return ["var(--paper-2)", 1];
    return [v.gainer ? color(v.gainer) : "var(--ink-3)", 0.25 + 0.75 * share];
  };
  for (const el of svg.querySelectorAll<SVGElement>(".provinces [data-code]")) {
    const [fill, opacity] = fillOf(views.get(Number(el.dataset.code)));
    el.style.fill = fill;
    el.style.fillOpacity = String(opacity);
  }

  // Note above the map
  const nat = Object.values(nationalSeats).reduce((a, b) => a + b, 0);
  const note = $("#map-note");
  if (views.size === 0)
    note.textContent = "Con un reparto nacional ningún escaño sale de una provincia: no hay mapa que pintar.";
  else if (mapMode === "winner")
    note.textContent =
      "Cada provincia, del color del partido con más escaños en ella." +
      (nat ? ` Los ${nat} escaños nacionales no son de ninguna provincia.` : "");
  else
    note.textContent =
      "Del color del partido que más escaños gana en cada provincia; más intenso, más cambios." +
      (nat ? ` Sin los ${nat} nacionales.` : "");

  // Legend
  const legend = $("#map-legend");
  if (views.size === 0) legend.innerHTML = "";
  else if (mapMode === "winner") {
    const count = new Map<string, number>();
    for (const v of views.values()) if (v.winner) count.set(v.winner, (count.get(v.winner) ?? 0) + 1);
    legend.innerHTML =
      `<span class="muted">Provincias ganadas:</span>` +
      [...count.entries()]
        .sort(([, a], [, b]) => b - a)
        .map(
          ([id, n]) =>
            `<span class="legend-item"><i style="background:${color(id)}"></i>${label(id)} <b>${n}</b></span>`,
        )
        .join("");
  } else {
    const changed = [...views.values()].reduce((a, v) => a + v.changed, 0);
    const provinces = [...views.values()].filter((v) => v.changed > 0).length;
    const count = new Map<string, number>();
    for (const v of views.values()) if (v.gainer) count.set(v.gainer, (count.get(v.gainer) ?? 0) + 1);
    legend.innerHTML =
      changed === 0
        ? `<span class="muted">Ningún escaño cambia de partido respecto al resultado real.</span>`
        : `<span class="muted">${nf.format(changed)} ${changed === 1 ? "escaño cambia" : "escaños cambian"} en ${provinces} ${provinces === 1 ? "provincia" : "provincias"}.${count.size ? " Ganan:" : ""}</span>` +
          [...count.entries()]
            .sort(([, a], [, b]) => b - a)
            .map(
              ([id, n]) =>
                `<span class="legend-item"><i style="background:${color(id)}"></i>${label(id)} <b>${n}</b></span>`,
            )
            .join("") +
          ([...views.values()].some((v) => v.changed > 0 && !v.gainer)
            ? `<span class="legend-item"><i style="background:var(--ink-3)"></i>solo pierde escaños</span>`
            : "");
  }

  // Hover / tap: outline the province and show its seats.
  const tip = $("#map-tip");
  const hi = svg.querySelector<SVGGElement>("g.hi")!;
  let current: number | null = null;
  const clear = () => {
    current = null;
    tip.hidden = true;
    hi.replaceChildren();
  };
  const place = (ev: PointerEvent) => {
    const box = svg.parentElement!.getBoundingClientRect();
    const half = Math.min(tip.offsetWidth, box.width) / 2 + 4; // keep the whole tooltip inside the map
    tip.style.left = `${Math.min(Math.max(ev.clientX - box.left, half), box.width - half)}px`;
    tip.style.top = `${ev.clientY - box.top}px`;
  };
  svg.onpointerover = (ev) => {
    const el = (ev.target as Element).closest<SVGElement>("[data-code]");
    if (!el) return clear();
    const code = Number(el.dataset.code);
    if (code !== current) {
      current = code;
      hi.replaceChildren(
        ...[...svg.querySelectorAll<SVGElement>(`.provinces [data-code="${code}"]`)].map(
          (o) => o.cloneNode(false) as SVGElement,
        ),
      );
      const v = views.get(code);
      const total = v ? Object.values(v.seats).reduce((a, b) => a + b, 0) : 0;
      let html = `<b>${names.get(code) ?? ""}</b>`;
      if (v) {
        html += ` · ${total} ${total === 1 ? "escaño" : "escaños"}<br>${seatList(v.seats, label) || "nadie"}`;
        // Same notation as the table's "Cambio" column.
        const diff =
          v.deltas.length === 0
            ? `<span class="tip-muted">= igual que el resultado real</span>`
            : `<span class="tip-muted">vs. real:</span> ` +
              v.deltas.map((x) => `${label(x.id)} ${x.delta > 0 ? "▲ +" : "▼ −"}${Math.abs(x.delta)}`).join(" · ");
        html += `<br>${diff}`;
        if (v.winner !== v.officialWinner && v.officialWinner)
          html += `<br><span class="tip-muted">Antes ganaba ${label(v.officialWinner)}</span>`;
      }
      tip.innerHTML = html;
      tip.hidden = false;
    }
    place(ev);
  };
  svg.onpointermove = (ev) => {
    if (current !== null) place(ev);
  };
  svg.onpointerleave = clear;
  clear();
}

// ---------- boot ----------

async function boot() {
  // Everything that doesn't need data is drawn immediately, so nothing pops in later.
  buildPresets();
  bindControls();
  bindMini();
  bindViews();
  $<SVGSVGElement>("#hemicycle").setAttribute("viewBox", HEMI_VIEWBOX);
  $<SVGSVGElement>("#mini-hemi").setAttribute("viewBox", HEMI_VIEWBOX);
  syncControls();
  void loadElection(state.election); // start fetching the election in parallel
  const mapReady = getJSON<MapDoc>("map/provinces.json"); // the map is drawn when it arrives
  [index, families] = await Promise.all([
    getJSON<IndexEntry[]>("congreso/index.json"),
    getJSON<Record<string, Family>>("congreso/families.json"),
  ]);
  [populationDoc, apportionmentDoc] = await Promise.all([
    getJSON<PopulationDoc>("population.json"),
    getJSON<ApportionmentDoc>("congreso/apportionment.json"),
  ]);
  dataReady = true;
  void mapReady.then((doc) => {
    mapDoc = doc;
    buildMap(doc);
    lastMap?.();
  });
  if (!index.some((e) => e.id === state.election)) state = { ...state, election: index[index.length - 1]!.id };
  buildChips();
  window.addEventListener("hashchange", () => {
    state = decodeState(location.hash);
    scheduleRender(true);
  });
  history.replaceState(null, "", `#${encodeState(state)}`);
  await render(false);
  nudgePresets();
  // Centre the current chip by scrolling the row itself: scrollIntoView would also scroll the
  // page sideways while the chips are hidden (wider than the screen) behind the stepper.
  const chip = $<HTMLElement>(".chip[aria-checked=true]");
  const row = $("#elections");
  row.scrollLeft = chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2;
}

void boot();
