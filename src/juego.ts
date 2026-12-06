/**
 * juego.html: share out a province's seats one by one, with D'Hondt, Sainte-Laguë or winner-takes-all.
 * Logic in app/game.ts.
 */
import {
  divisor,
  GAME_METHODS,
  makePuzzle,
  mulberry32,
  proportional,
  rounds,
  seatsAfter,
  type GameMethod,
  type Puzzle,
  type Round,
} from "./app/game";
import type { Seats } from "./engine/methods";

const PARTIES: Record<string, { name: string; color: string }> = {
  cafe: { name: "Café", color: "oklch(48% 0.08 50)" },
  te: { name: "Té", color: "oklch(58% 0.11 145)" },
  cacao: { name: "Cacao", color: "oklch(52% 0.15 10)" },
  mate: { name: "Mate", color: "oklch(70% 0.13 85)" },
};
/** Short names, for buttons and table headers. */
const METHOD_NAME: Record<GameMethod, string> = {
  dhondt: "D'Hondt",
  "sainte-lague": "Sainte-Laguë",
  "winner-takes-all": "Todo al ganador",
};
/** The name inside a sentence ("con …", "usara …"). */
const METHOD_PHRASE: Record<GameMethod, string> = {
  dhondt: "D'Hondt",
  "sainte-lague": "Sainte-Laguë",
  "winner-takes-all": "«el ganador se lo lleva todo»",
};
const DIVISORS: Record<GameMethod, string> = {
  dhondt: "÷ 1, 2, 3…",
  "sainte-lague": "÷ 1, 3, 5…",
  "winner-takes-all": "÷ 1 siempre",
};
/** The next method to suggest: the first not played yet, other than the one on the board. */
const nextMethod = (): GameMethod | undefined => GAME_METHODS.find((m) => !game.done[m] && m !== game.method);
const pct = new Intl.NumberFormat("es-ES", { style: "percent", maximumFractionDigits: 0 });

const nf = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 });
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const name = (id: string) => PARTIES[id]!.name;
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

interface Game {
  puzzle: Puzzle;
  method: GameMethod;
  rs: Round[];
  /** Seats handed out so far. */
  n: number;
  /** Seats guessed right on the first try, this method. */
  hits: number;
  /** A wrong tap was made on the current seat. */
  missed: boolean;
  /** Final seats per method played to the end, for the comparison. */
  done: Partial<Record<GameMethod, Seats>>;
}

let game: Game;

function newGame(seed: number) {
  const puzzle = makePuzzle(mulberry32(seed));
  game = { puzzle, method: game?.method ?? "dhondt", rs: [], n: 0, hits: 0, missed: false, done: {} };
  startMethod(game.method);
  build();
  render();
  status("Escaño 1: ¿quién tiene el número más alto?");
}

function startMethod(m: GameMethod) {
  game.method = m;
  game.rs = rounds(m, game.puzzle.votes, game.puzzle.seats);
  game.n = 0;
  game.hits = 0;
  game.missed = false;
  for (const b of document.querySelectorAll<HTMLElement>("#g-method button"))
    b.setAttribute("aria-checked", String(b.dataset.method === m));
}

/** Rows and seat slots for the current puzzle (redrawn only for a new one, so bars can animate). */
function build() {
  const { puzzle } = game;
  $("#g-seats-n").textContent = String(puzzle.seats);
  const ids = Object.keys(puzzle.votes).sort((a, b) => puzzle.votes[b]! - puzzle.votes[a]!);
  $("#g-parties").innerHTML = ids
    .map(
      (id) => `<li><button type="button" class="g-party" data-id="${id}" style="--c:${PARTIES[id]!.color}">
        <span class="g-name"><i></i>${name(id)}</span>
        <span class="g-math"><span class="g-votes">${nf.format(puzzle.votes[id]!)}</span> ÷ <b class="g-div">1</b> =</span>
        <span class="g-q"></span>
        <span class="g-bar" aria-hidden="true"><span class="g-fill"></span></span>
        <span class="g-won" aria-hidden="true"></span>
      </button></li>`,
    )
    .join("");
  $("#g-track").innerHTML = Array.from({ length: puzzle.seats }, () => `<span class="g-seat"></span>`).join("");
  for (const b of document.querySelectorAll<HTMLButtonElement>(".g-party"))
    b.addEventListener("click", () => pick(b.dataset.id!));
}

function render() {
  const { puzzle, method, rs, n } = game;
  const won = seatsAfter(rs, n);
  const top = Math.max(...Object.values(puzzle.votes));
  for (const b of document.querySelectorAll<HTMLElement>(".g-party")) {
    const id = b.dataset.id!;
    const w = won[id] ?? 0;
    const q = puzzle.votes[id]! / divisor(method, w);
    b.querySelector(".g-div")!.textContent = String(divisor(method, w));
    b.querySelector(".g-q")!.textContent = nf.format(q);
    b.querySelector<HTMLElement>(".g-fill")!.style.transform = `scaleX(${q / top})`;
    b.querySelector(".g-won")!.innerHTML = "<i></i>".repeat(w);
    b.setAttribute(
      "aria-label",
      `${name(id)}: ${nf.format(puzzle.votes[id]!)} votos entre ${divisor(method, w)}, igual a ${nf.format(q)}. ${w} ${w === 1 ? "escaño" : "escaños"}.`,
    );
    (b as HTMLButtonElement).disabled = n >= puzzle.seats;
  }
  const seats = [...document.querySelectorAll<HTMLElement>(".g-seat")];
  seats.forEach((s, i) => {
    const r = rs[i];
    s.style.background = i < n && r ? PARTIES[r.winner]!.color : "";
    s.classList.toggle("on", i < n);
    s.classList.toggle("next", i === n);
  });
  $("#g-track").setAttribute(
    "aria-label",
    `${n} de ${puzzle.seats} escaños repartidos` +
      (n
        ? `: ${Object.entries(won)
            .map(([id, k]) => `${name(id)} ${k}`)
            .join(", ")}`
        : ""),
  );
}

function status(text: string, tone: "" | "ok" | "no" = "") {
  const el = $("#g-status");
  el.textContent = text;
  el.dataset.tone = tone;
}

function pick(id: string) {
  const { rs, n, puzzle, method } = game;
  if (n >= puzzle.seats) return;
  const r = rs[n]!;
  const btn = document.querySelector<HTMLElement>(`.g-party[data-id="${id}"]`)!;
  if (id !== r.winner) {
    game.missed = true;
    flash(btn, "wrong");
    flash(document.querySelector<HTMLElement>(`.g-party[data-id="${r.winner}"]`)!, "hint");
    status(
      `Casi: ${name(r.winner)} tiene ${nf.format(r.quotients[r.winner]!)}; ${name(id)}, ${nf.format(r.quotients[id]!)}.`,
      "no",
    );
    return;
  }
  keepBoardInView();
  if (!game.missed) game.hits++;
  game.missed = false;
  game.n++;
  const wonNow = seatsAfter(rs, game.n)[id]!;
  render();
  flash(btn, "win");
  if (game.n < puzzle.seats) {
    status(
      method === "winner-takes-all"
        ? `¡Bien! Escaño ${n + 1} para ${name(id)}. Su número no se divide: sigue siendo el más alto.`
        : `¡Bien! Escaño ${n + 1} para ${name(id)}. Ahora: ${nf.format(puzzle.votes[id]!)} ÷ ${divisor(method, wonNow)} = ${nf.format(puzzle.votes[id]! / divisor(method, wonNow))}.` +
            (r.tie ? " Había empate: gana quien tiene más votos." : ""),
      "ok",
    );
  } else finish();
}

/** Once per page: if the last party is off-screen, bring the board (seats, feedback, parties) into view. */
let scrolled = false;
function keepBoardInView() {
  if (scrolled) return;
  scrolled = true;
  const last = document.querySelector(".g-parties li:last-child");
  if (last && last.getBoundingClientRect().bottom > innerHeight)
    $("#g-track").scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "start" });
}

/** Restart a CSS animation on an element. */
function flash(el: HTMLElement, cls: string) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  el.addEventListener("animationend", () => el.classList.remove(cls), { once: true });
}

function finish() {
  const { method, puzzle, hits, rs } = game;
  game.done[method] = seatsAfter(rs, puzzle.seats);
  status(`¡Hecho con ${METHOD_PHRASE[method]}! ${hits} de ${puzzle.seats} a la primera.`, "ok");
  renderEnd();
}

/** After a method is played to the end: suggest the next one and, once two are done, compare them. */
function renderEnd() {
  const end = $("#g-end");
  const { done, puzzle } = game;
  const next = nextMethod();
  const cta = next
    ? `<p>¿Y si la misma provincia usara <b>${METHOD_PHRASE[next]}</b>? Mismos votos, otra regla.</p>
      <button type="button" class="about-cta g-cta" id="g-switch">Probar con ${METHOD_NAME[next]} →</button>`
    : `<button type="button" class="about-cta g-cta" id="g-again">Otra provincia ↻</button>`;
  const played = GAME_METHODS.filter((m) => done[m]);
  end.hidden = false;
  if (played.length < 2) end.innerHTML = cta;
  else {
    const seatsOf = (m: GameMethod, id: string) => done[m]![id] ?? 0;
    const exact = proportional(puzzle.votes, puzzle.seats);
    const ids = Object.keys(puzzle.votes).sort((a, b) => puzzle.votes[b]! - puzzle.votes[a]!);
    const big = ids[0]!;
    const verdicts: string[] = [];
    if (done.dhondt && done["sainte-lague"]) {
      const gain = seatsOf("dhondt", big) - seatsOf("sainte-lague", big);
      const changed = ids.filter((id) => seatsOf("dhondt", id) !== seatsOf("sainte-lague", id));
      verdicts.push(
        gain > 0
          ? `Con D'Hondt, ${name(big)}, el más votado, se lleva ${gain} ${gain === 1 ? "escaño más" : "escaños más"} que con Sainte-Laguë. Por eso se dice que D'Hondt favorece a los partidos grandes.`
          : `D'Hondt y Sainte-Laguë reparten distinto: cambian ${changed.map(name).join(" y ")}.`,
      );
    }
    if (done["winner-takes-all"]) {
      const total = Object.values(puzzle.votes).reduce((a, b) => a + b, 0);
      const share = puzzle.votes[big]! / total;
      verdicts.push(
        `Con «el ganador se lo lleva todo», ${name(big)} se queda los ${puzzle.seats} escaños con el ${pct.format(share)} de los votos: el otro ${pct.format(1 - share)} no elige a nadie.`,
      );
    }
    end.innerHTML = `<h2>Mismos votos, otro reparto</h2>
    ${verdicts.map((v) => `<p class="g-verdict">${v}</p>`).join("")}
    <div class="g-table-wrap"><table class="g-table">
      <thead><tr><th>Partido</th><th class="g-votes-col">Votos</th>${played.map((m) => `<th>${METHOD_NAME[m]}</th>`).join("")}<th>Exacto</th></tr></thead>
      <tbody>${ids
        .map((id) => {
          const diff = new Set(played.map((m) => seatsOf(m, id))).size > 1 ? "diff" : "";
          return `<tr><td><i style="background:${PARTIES[id]!.color}"></i>${name(id)}</td>
          <td class="g-votes-col">${nf.format(puzzle.votes[id]!)}</td>
          ${played.map((m) => `<td class="${diff}">${seatsOf(m, id)}</td>`).join("")}
          <td class="muted">${nf1.format(exact[id]!)}</td></tr>`;
        })
        .join("")}</tbody>
    </table></div>
    <p class="muted">«Exacto» es el reparto idéntico a los votos. Nadie puede tener medio escaño: cada método decide cómo redondear.</p>
    ${cta}`;
  }
  if (next) $("#g-switch").addEventListener("click", () => switchMethod(next));
  else
    $("#g-again").addEventListener("click", () => {
      newGame(randomSeed());
      window.scrollTo({ top: 0, behavior: reduced() ? "auto" : "smooth" });
    });
}

function switchMethod(m: GameMethod) {
  startMethod(m);
  // Keep the comparison on screen once there is one; otherwise clear the "try the next method" prompt.
  if (GAME_METHODS.filter((x) => game.done[x]).length >= 2) renderEnd();
  else {
    $("#g-end").hidden = true;
    $("#g-end").innerHTML = "";
  }
  render();
  status(
    m === "winner-takes-all"
      ? `Con ${METHOD_PHRASE[m]} nadie divide (${DIVISORS[m]}): ¿quién se lleva el escaño 1?`
      : `Con ${METHOD_PHRASE[m]} (${DIVISORS[m]}): ¿quién se lleva el escaño 1?`,
  );
}

const randomSeed = () => Math.floor(Math.random() * 2 ** 31);

for (const b of document.querySelectorAll<HTMLButtonElement>("#g-method button"))
  b.addEventListener("click", () => {
    const m = b.dataset.method as GameMethod;
    if (m !== game.method) switchMethod(m);
  });
$("#g-new").addEventListener("click", () => newGame(randomSeed()));

newGame(3); // a fixed first province, so everyone starts with the same example
