import { biggestSwings, majorityThreshold, minimalWinningCoalitions, seatRows, type SeatRow } from "./app/analysis";
import { effectiveSeats, MAX_TOTAL, MIN_TOTAL, normalizeSeats, seatsOf, withSplit, withTotal } from "./app/chamber";
import { hemicycleLayout, seatSlots } from "./app/hemicycle";
import { seatColor, seatLabel, seatLr, type Family } from "./app/labels";
import { decodeState, encodeState, type AppState } from "./app/url";
import { CURRENT_SYSTEM, gallagher, nationalVotes, officialSeats, runScenario, type Election, type Scenario } from "./engine/scenario";

interface IndexEntry { id: string; date: string; seats: number }

const BASE = import.meta.env.BASE_URL;
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const nf = new Intl.NumberFormat("es-ES");
const nf1 = new Intl.NumberFormat("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const SVG = "http://www.w3.org/2000/svg";

const PRESETS: { id: string; title: string; blurb: string; scenario: Omit<Scenario, "grouping"> }[] = [
  { id: "actual", title: "Sistema actual", blurb: "D'Hondt en cada provincia, con un 3 % mínimo.",
    scenario: { method: "dhondt", districts: "province", threshold: { pct: 3, scope: "district" } } },
  { id: "proporcional", title: "Un voto, un voto", blurb: "Los 350 escaños se reparten con el voto de toda España, sin umbral.",
    scenario: { method: "dhondt", districts: "province", threshold: { pct: 0, scope: "national" },
                seats: { provincial: 0, national: 350, minimum: 2 } } },
  { id: "proporcional5", title: "Proporcional con 5 %", blurb: "Reparto nacional, pero hace falta un 5 % para entrar.",
    scenario: { method: "dhondt", districts: "province", threshold: { pct: 5, scope: "national" },
                seats: { provincial: 0, national: 350, minimum: 2 } } },
  { id: "ganador", title: "El ganador se lo lleva todo", blurb: "Quien gana una provincia se queda todos sus escaños.",
    scenario: { method: "winner-takes-all", districts: "province", threshold: { pct: 0, scope: "district" } } },
  { id: "mixto", title: "Mixto a la alemana", blurb: "300 escaños por provincias y 50 nacionales que compensan.",
    scenario: { method: "dhondt", districts: "province", threshold: { pct: 3, scope: "district" },
                seats: { provincial: 300, national: 50, minimum: 2 } } },
];

interface PopulationDoc { years: Record<string, Record<string, number>> }
interface ApportionmentDoc { elections: Record<string, { population_year: number | null }> }

let index: IndexEntry[] = [];
let families: Record<string, Family> = {};
let populationDoc: PopulationDoc = { years: {} };
let apportionmentDoc: ApportionmentDoc = { elections: {} };

/** Official population used for this election's seat apportionment, if we have a verified one. */
function populationFor(electionId: string): Record<string, number> | undefined {
  const y = apportionmentDoc.elections[electionId]?.population_year;
  return y == null ? undefined : populationDoc.years[String(y)];
}
const cache = new Map<string, Promise<Election>>();
let state: AppState = decodeState(location.hash);
let prevSeatColors: string[] = [];

const getJSON = <T>(path: string): Promise<T> => fetch(`${BASE}${path}`).then((r) => {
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
  return a.method === b.method && a.districts === b.districts &&
    a.threshold.pct === b.threshold.pct && a.threshold.scope === b.threshold.scope &&
    JSON.stringify(seatsOf(a.seats)) === JSON.stringify(seatsOf(b.seats));
}

function setState(next: AppState) {
  state = next;
  history.replaceState(null, "", `#${encodeState(state)}`);
  void render();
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

function buildPresets() {
  const box = $("#presets");
  for (const p of PRESETS) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "preset";
    b.dataset.id = p.id;
    b.setAttribute("role", "radio");
    b.innerHTML = `<span class="preset-title">${p.title}</span><span class="preset-blurb">${p.blurb}</span>`;
    b.addEventListener("click", () => setState({ ...state, scenario: { ...p.scenario, grouping: state.scenario.grouping } }));
    box.append(b);
  }
}

function bindControls() {
  const form = $<HTMLFormElement>("#controls");
  form.addEventListener("input", () => {
    const f = new FormData(form);
    const pct = Number(f.get("pct"));
    const minimum = Number(f.get("minimum") ?? seatsOf(state.scenario.seats).minimum);
    (form.elements.namedItem("pctOut") as HTMLOutputElement).textContent = `${nf.format(pct)} %`;
    setState({
      ...state,
      scenario: {
        method: f.get("method") as Scenario["method"],
        districts: f.get("districts") as Scenario["districts"],
        threshold: { pct, scope: f.get("scope") as Scenario["threshold"]["scope"] },
        grouping: f.get("grouping") as Scenario["grouping"],
        seats: normalizeSeats({ ...seatsOf(state.scenario.seats), minimum }),
      },
    });
  });
  const chamber = $<HTMLFormElement>("#chamber");
  chamber.addEventListener("submit", (e) => e.preventDefault());
  chamber.addEventListener("input", (ev) => {
    const target = ev.target as HTMLInputElement;
    const current = seatsOf(state.scenario.seats);
    const next = target.name === "total" ? withTotal(current, Number(target.value)) : withSplit(current, Number(target.value));
    setState({ ...state, scenario: { ...state.scenario, seats: normalizeSeats(next) } });
  });
  $("#share").addEventListener("click", async () => {
    const url = location.href;
    try {
      if (navigator.share) await navigator.share({ title: document.title, text: $("#headline").textContent ?? "", url });
      else { await navigator.clipboard.writeText(url); toast("Enlace copiado"); }
    } catch { /* user cancelled */ }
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
  const hasPop = !!populationFor(state.election);
  const eff = seatsOf(effectiveSeats(s.seats, hasPop));
  const total = eff.provincial + eff.national;
  const lockedProvinces = !hasPop && eff.provincial !== 0;
  const totalInput = $<HTMLInputElement>("#total"), split = $<HTMLInputElement>("#split");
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

async function render() {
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
  renderHemicycle(result.national, result.nationalSeats, election, label, color, quota);
  renderTable(rows, votes, result.nationalSeats, label, color);
  renderCoalitions(result.national, quota, label, color);
  renderFairness(votes, result.national, official);
}

function renderHeadline(election: Election, rows: SeatRow[], label: (id: string) => string, totalSeats: number,
                        nationalSeats: Record<string, number>) {
  const nat = Object.values(nationalSeats).reduce((a, b) => a + b, 0);
  const d = new Date(election.date);
  const preset = PRESETS.find((p) => sameScenario(p.scenario, state.scenario));
  $("#eyebrow").textContent = `Elecciones generales · ${d.toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })}` +
    ` · ${preset ? preset.title : "Reglas a medida"}` +
    (totalSeats !== 350 || nat > 0 ? ` · ${totalSeats} escaños` : "") +
    (nat > 0 && nat < totalSeats ? ` (${totalSeats - nat} provinciales + ${nat} nacionales)` : "");
  const { gainer, loser } = biggestSwings(rows);
  const h = $("#headline");
  if (!gainer && !loser) {
    h.textContent = sameScenario(CURRENT_SYSTEM, state.scenario) ? "Así quedó el Congreso." : "Con estas reglas, nada cambiaría.";
    return;
  }
  const parts: string[] = [];
  if (gainer) parts.push(`<mark>${label(gainer.id)}</mark> ganaría ${gainer.delta} ${gainer.delta === 1 ? "escaño" : "escaños"}`);
  if (loser) parts.push(`<mark>${label(loser.id)}</mark> perdería ${-loser.delta}`);
  h.innerHTML = parts.join("; ") + ".";
}

function renderHemicycle(seats: Record<string, number>, nationalSeats: Record<string, number>, election: Election,
                         label: (id: string) => string, color: (id: string) => string, quota: number) {
  const svg = $<SVGSVGElement>("#hemicycle");
  const lr = Object.fromEntries(Object.keys(seats).map((id) => [id, seatLr(id, state.scenario.grouping, families, election.parties)]));
  const slots = seatSlots(seats, nationalSeats, lr);
  const order = slots.map((s) => s.id);
  const layout = hemicycleLayout(order.length);
  const pad = layout.seatRadius * 1.6;
  svg.setAttribute("viewBox", `${-1 - pad} ${-1 - pad} ${2 + 2 * pad} ${1 + 2 * pad}`);
  let circles = [...svg.querySelectorAll<SVGCircleElement>("circle")];
  if (circles.length !== order.length) {
    svg.innerHTML = "";
    circles = layout.seats.map((p, i) => {
      const c = document.createElementNS(SVG, "circle");
      c.setAttribute("cx", String(p.x));
      c.setAttribute("cy", String(p.y));
      c.setAttribute("r", String(layout.seatRadius));
      c.style.setProperty("--i", String(i));
      svg.append(c);
      return c;
    });
    prevSeatColors = [];
  }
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
    c.classList.toggle("changed", prevSeatColors.length > 0 && prevSeatColors[i] !== col + (national ? "/n" : ""));
    c.onpointerenter = (ev) => {
      tip.hidden = false;
      const nat = nationalSeats[id] ?? 0;
      tip.textContent = `${label(id)} · ${seats[id]} escaños` + (nat ? ` (${nat} nacionales)` : "");
      const box = svg.getBoundingClientRect();
      tip.style.left = `${ev.clientX - box.left}px`;
      tip.style.top = `${ev.clientY - box.top}px`;
      svg.classList.add("focus");
      for (const o of circles) o.classList.toggle("dim", o.dataset.id !== id);
    };
    c.onpointerleave = () => {
      tip.hidden = true;
      svg.classList.remove("focus");
      for (const o of circles) o.classList.remove("dim");
    };
  });
  prevSeatColors = slots.map((s) => color(s.id) + (s.national ? "/n" : ""));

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

function renderTable(rows: SeatRow[], votes: Record<string, number>, nationalSeats: Record<string, number>,
                     label: (id: string) => string, color: (id: string) => string) {
  const tbody = $("#seat-table tbody");
  const max = Math.max(1, ...rows.map((r) => Math.max(r.seats, r.official)));
  const totalVotes = Object.values(votes).reduce((a, b) => a + b, 0);
  tbody.innerHTML = rows.filter((r) => r.seats || r.official).map((r) => {
    const pct = totalVotes ? (100 * (votes[r.id] ?? 0)) / totalVotes : 0;
    const delta = r.delta === 0 ? `<span class="delta zero">=</span>`
      : `<span class="delta ${r.delta > 0 ? "up" : "down"}">${r.delta > 0 ? "▲ +" : "▼ −"}${Math.abs(r.delta)}</span>`;
    return `<tr>
      <th scope="row"><span class="swatch" style="background:${color(r.id)}"></span>${label(r.id)}<span class="vote-pct">${nf1.format(pct)} % votos</span></th>
      <td class="num"><span class="bar" style="--w:${(100 * r.seats) / max}%;--c:${color(r.id)}"></span><b>${r.seats}</b>${nationalSeats[r.id] ? `<span class="nat-count">${nationalSeats[r.id]} nac.</span>` : ""}</td>
      <td class="num muted">${r.official}</td>
      <td class="num">${delta}</td>
    </tr>`;
  }).join("");
}

function renderCoalitions(seats: Record<string, number>, quota: number, label: (id: string) => string, color: (id: string) => string) {
  const all = minimalWinningCoalitions(seats, quota, 4);
  const list = $("#coalitions");
  const note = $("#govern-note");
  if (all.length === 0) {
    note.textContent = `Ninguna combinación de hasta cuatro partidos llega a ${quota}.`;
    list.innerHTML = "";
    return;
  }
  note.textContent = all[0]!.members.length === 1
    ? `${label(all[0]!.members[0]!)} tendría mayoría absoluta (${quota}).`
    : `Nadie llega solo a ${quota}. Las sumas más pequeñas que lo consiguen (pura aritmética: no mira afinidades):`;
  const total = Object.values(seats).reduce((a, b) => a + b, 0);
  list.innerHTML = all.slice(0, 6).map((c) => `<li class="coalition">
      <div class="coal-bar" aria-hidden="true">
        ${c.members.map((m) => `<span style="flex:${seats[m]};background:${color(m)}"></span>`).join("")}
        <span class="coal-rest" style="flex:${total - c.seats}"></span>
        <i class="coal-line" style="left:${(100 * quota) / total}%"></i>
      </div>
      <span class="coal-names">${c.members.map(label).join(" + ")}</span>
      <span class="coal-seats">${c.seats}</span>
    </li>`).join("");
}

function renderFairness(votes: Record<string, number>, seats: Record<string, number>, official: Record<string, number>) {
  const scenario = gallagher(votes, seats);
  const real = gallagher(votes, official);
  $("#fair").innerHTML = `
    <div class="stat"><span class="stat-num">${nf1.format(scenario)}</span><span class="stat-label">con estas reglas</span></div>
    <div class="stat muted"><span class="stat-num">${nf1.format(real)}</span><span class="stat-label">con las reglas reales</span></div>`;
}

// ---------- boot ----------

async function boot() {
  [index, families] = await Promise.all([
    getJSON<IndexEntry[]>("congreso/index.json"),
    getJSON<Record<string, Family>>("congreso/families.json"),
  ]);
  [populationDoc, apportionmentDoc] = await Promise.all([
    getJSON<PopulationDoc>("population.json"),
    getJSON<ApportionmentDoc>("congreso/apportionment.json"),
  ]);
  if (!index.some((e) => e.id === state.election)) state = { ...state, election: index[index.length - 1]!.id };
  buildChips();
  buildPresets();
  bindControls();
  window.addEventListener("hashchange", () => { state = decodeState(location.hash); void render(); });
  history.replaceState(null, "", `#${encodeState(state)}`);
  await render();
  $(".chip[aria-checked=true]")?.scrollIntoView({ inline: "center", block: "nearest" });
}

void boot();
