import { biggestSwings, majorityThreshold, minimalRangeCoalitions, seatRows, type SeatRow } from "./app/analysis";
import { effectiveSeats, MAX_TOTAL, MIN_TOTAL, normalizeSeats, seatsOf, withSplit, withTotal } from "./app/chamber";
import { hemicycleLayout, seatSlots, seatsToAnimate } from "./app/hemicycle";
import { seatColor, seatLabel, seatLr, type Family } from "./app/labels";
import { decodeState, encodeState, type AppState } from "./app/url";
import {
  CURRENT_SYSTEM,
  gallagher,
  nationalVotes,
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

const PRESETS: { id: string; title: string; blurb: string; scenario: Omit<Scenario, "grouping"> }[] = [
  {
    id: "actual",
    title: "Sistema actual",
    blurb: "D'Hondt en cada provincia, con un 3 % mínimo.",
    scenario: { method: "dhondt", districts: "province", threshold: { pct: 3, scope: "district" } },
  },
  {
    id: "proporcional",
    title: "Un voto, un voto",
    blurb: "Los 350 escaños se reparten con el voto de toda España, sin umbral.",
    scenario: {
      method: "dhondt",
      districts: "province",
      threshold: { pct: 0, scope: "national" },
      seats: { provincial: 0, national: 350, minimum: 2 },
    },
  },
  {
    id: "proporcional5",
    title: "Proporcional con 5 %",
    blurb: "Reparto nacional, pero hace falta un 5 % para entrar.",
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
    blurb: "Quien gana una provincia se queda todos sus escaños.",
    scenario: { method: "winner-takes-all", districts: "province", threshold: { pct: 0, scope: "district" } },
  },
  {
    id: "mixto",
    title: "Mixto a la alemana",
    blurb: "300 escaños por provincias y 50 nacionales que compensan.",
    scenario: {
      method: "dhondt",
      districts: "province",
      threshold: { pct: 3, scope: "district" },
      seats: { provincial: 300, national: 50, minimum: 2 },
    },
  },
];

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
  if (e.id === "2019-04") return "2019 · abr";
  if (e.id === "2019-11") return "2019 · nov";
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
    (form.elements.namedItem("pctOut") as HTMLOutputElement).textContent = `${nf.format(pct)} %`;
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
    const next =
      target.name === "total" ? withTotal(current, Number(target.value)) : withSplit(current, Number(target.value));
    setState({ ...state, scenario: { ...state.scenario, seats: normalizeSeats(next) } }, false);
  });
  $("#share").addEventListener("click", async () => {
    const url = location.href;
    try {
      if (navigator.share)
        await navigator.share({ title: document.title, text: $("#headline").textContent ?? "", url });
      else {
        await navigator.clipboard.writeText(url);
        toast("Enlace copiado");
      }
    } catch {
      /* user cancelled */
    }
  });
}

function toast(msg: string) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("on");
  setTimeout(() => t.classList.remove("on"), 1800);
}

function syncControls() {
  const s = state.scenario;
  const form = $<HTMLFormElement>("#controls");
  (form.elements.namedItem("method") as HTMLSelectElement).value = s.method;
  (form.elements.namedItem("districts") as HTMLSelectElement).value = s.districts;
  (form.elements.namedItem("pct") as HTMLInputElement).value = String(s.threshold.pct);
  (form.elements.namedItem("pctOut") as HTMLOutputElement).textContent = `${nf.format(s.threshold.pct)} %`;
  (form.elements.namedItem("scope") as HTMLSelectElement).value = s.threshold.scope;
  (form.elements.namedItem("grouping") as HTMLSelectElement).value = s.grouping;
  (form.elements.namedItem("minimum") as HTMLSelectElement).value = String(seatsOf(s.seats).minimum);
  // Chamber block: what the engine will actually use for this election.
  // Until the data arrives, don't lock anything: assume population exists.
  const hasPop = !dataReady || !!populationFor(state.election);
  const eff = seatsOf(effectiveSeats(s.seats, hasPop));
  const total = eff.provincial + eff.national;
  const lockedProvinces = !hasPop && eff.provincial !== 0;
  const totalInput = $<HTMLInputElement>("#total"),
    split = $<HTMLInputElement>("#split");
  totalInput.min = String(lockedProvinces ? eff.provincial : MIN_TOTAL);
  totalInput.max = String(MAX_TOTAL);
  totalInput.value = String(total);
  $("#chamber output[name=totalOut]").textContent = String(total);
  split.max = String(total);
  split.value = String(eff.provincial);
  split.style.setProperty("--p", `${(100 * eff.provincial) / total}%`);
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
}

// ---------- render ----------

async function render(animate = false) {
  syncControls();
  let election: Election;
  try {
    election = await loadElection(state.election);
  } catch {
    $("#headline").textContent = "No hemos encontrado esa elección.";
    return;
  }
  const year = Number(election.date.slice(0, 4));
  const g = state.scenario.grouping;
  const label = (id: string) => seatLabel(id, g, year, families, election.parties);
  const color = (id: string) => seatColor(id, g, families, election.parties);

  const population = populationFor(election.id);
  // Without verified population the provinces keep their official seats (see chamber.ts).
  const scenario = { ...state.scenario, seats: effectiveSeats(state.scenario.seats, !!population) };
  const result = runScenario(election, scenario, population);
  const official = officialSeats(election, g);
  const votes = nationalVotes(election, g);
  const rows = seatRows(result.national, official);
  const quota = majorityThreshold(result.totalSeats);

  renderHeadline(election, rows, label, result.totalSeats, result.nationalSeats);
  renderHemicycle(result.national, result.nationalSeats, election, label, color, quota, animate);
  renderTable(rows, votes, result.nationalSeats, label, color);
  const lrOf = (id: string) => seatLr(id, g, families, election.parties);
  renderCoalitions(result.national, quota, label, color, lrOf);
  renderFairness(votes, result.national, official);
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
  if (!gainer && !loser) {
    h.innerHTML = `<span>${sameScenario(CURRENT_SYSTEM, state.scenario) ? "Así quedó el Congreso." : "Con estas reglas, nada cambiaría."}</span>`;
    return;
  }
  const parts: string[] = [];
  if (gainer)
    parts.push(`<mark>${label(gainer.id)}</mark> ganaría ${gainer.delta} ${gainer.delta === 1 ? "escaño" : "escaños"}`);
  if (loser) parts.push(`<mark>${label(loser.id)}</mark> perdería ${-loser.delta}`);
  h.innerHTML = `<span>${parts.join("; ")}.</span>`;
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
    s.innerHTML = `<i style="background:${color(id)}"></i>${label(id)} <b>${seats[id]}</b>`;
    legend.append(s);
  }
  if (slots.some((x) => x.national)) {
    const s = document.createElement("span");
    s.className = "legend-item";
    s.innerHTML = `<i class="ring"></i>escaño nacional (compensatorio)`;
    legend.append(s);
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
  const max = Math.max(1, ...rows.map((r) => Math.max(r.seats, r.official)));
  const totalVotes = Object.values(votes).reduce((a, b) => a + b, 0);
  tbody.innerHTML = rows
    .filter((r) => r.seats || r.official)
    .map((r) => {
      const pct = totalVotes ? (100 * (votes[r.id] ?? 0)) / totalVotes : 0;
      const delta =
        r.delta === 0
          ? `<span class="delta zero">=</span>`
          : `<span class="delta ${r.delta > 0 ? "up" : "down"}">${r.delta > 0 ? "▲ +" : "▼ −"}${Math.abs(r.delta)}</span>`;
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
  $("#fair").innerHTML = `
    <div class="stat"><span class="stat-num">${nf1.format(scenario)}</span><span class="stat-label">con estas reglas</span></div>
    <div class="stat muted"><span class="stat-num">${nf1.format(real)}</span><span class="stat-label">con las reglas reales</span></div>`;
}

// ---------- boot ----------

async function boot() {
  // Everything that doesn't need data is drawn immediately, so nothing pops in later.
  buildPresets();
  bindControls();
  $<SVGSVGElement>("#hemicycle").setAttribute("viewBox", HEMI_VIEWBOX);
  syncControls();
  void loadElection(state.election); // start fetching the election in parallel
  [index, families] = await Promise.all([
    getJSON<IndexEntry[]>("congreso/index.json"),
    getJSON<Record<string, Family>>("congreso/families.json"),
  ]);
  [populationDoc, apportionmentDoc] = await Promise.all([
    getJSON<PopulationDoc>("population.json"),
    getJSON<ApportionmentDoc>("congreso/apportionment.json"),
  ]);
  dataReady = true;
  if (!index.some((e) => e.id === state.election)) state = { ...state, election: index[index.length - 1]!.id };
  buildChips();
  window.addEventListener("hashchange", () => {
    state = decodeState(location.hash);
    scheduleRender(true);
  });
  history.replaceState(null, "", `#${encodeState(state)}`);
  await render(false);
  $(".chip[aria-checked=true]")?.scrollIntoView({ inline: "center", block: "nearest" });
}

void boot();
