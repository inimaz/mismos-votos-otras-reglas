/**
 * juego.html: share out a province's seats one by one, with any of the simulator's methods.
 * Logic in app/game.ts.
 */
import {
  divisor,
  GAME_METHODS,
  makePuzzle,
  mulberry32,
  proportional,
  quota,
  rounds,
  scorer,
  seatsAfter,
  usesQuota,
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
  hare: "Hare",
  droop: "Droop",
  "winner-takes-all": "Todo al ganador",
};
/** The name inside a sentence ("con …", "usara …"). */
const METHOD_PHRASE: Record<GameMethod, string> = {
  dhondt: "D'Hondt",
  "sainte-lague": "Sainte-Laguë",
  hare: "resto mayor (Hare)",
  droop: "resto mayor (Droop)",
  "winner-takes-all": "«el ganador se lo lleva todo»",
};
/** What winning a seat does to the winner's number (also on the method buttons). */
const RULE_HINT: Record<GameMethod, string> = {
  dhondt: "÷ 1, 2, 3…",
  "sainte-lague": "÷ 1, 3, 5…",
  hare: "− cuota",
  droop: "− cuota",
  "winner-takes-all": "÷ 1 siempre",
};
/** The next method to suggest: the first not played yet, other than the one on the board. */
const nextMethod = (): GameMethod | undefined => GAME_METHODS.find((m) => !game.done[m] && m !== game.method);
const pct = new Intl.NumberFormat("es-ES", { style: "percent", maximumFractionDigits: 0 });

const nf = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 });
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const name = (id: string) => PARTIES[id]!.name;
const total = (p: Puzzle) => Object.values(p.votes).reduce((a, b) => a + b, 0);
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
  /** A party's number after winning some seats, under the current method. */
  score: (v: number, won: number) => number;
}

/** "÷ 2" or "− 35.143": the operation that turned a party's votes into its number, after `won` seats. */
function operation(won: number): [op: string, amount: string] {
  const { method, puzzle } = game;
  if (usesQuota(method)) return ["−", nf.format(won * quota(method, puzzle.votes, puzzle.seats))];
  return ["÷", String(divisor(method, won))];
}

let game: Game;

function newGame(seed: number, method?: GameMethod) {
  const puzzle = makePuzzle(mulberry32(seed));
  game = {
    puzzle,
    method: method ?? game?.method ?? "dhondt",
    rs: [],
    n: 0,
    hits: 0,
    missed: false,
    done: {},
    score: (v) => v,
  };
  startMethod(game.method);
  build();
  render();
  status(
    game.method === "dhondt"
      ? "Escaño 1: ¿quién tiene el número más alto?"
      : `${ruleIntro(game.method)} ¿Quién se lleva el escaño 1?`,
  );
}

function startMethod(m: GameMethod) {
  game.method = m;
  game.rs = rounds(m, game.puzzle.votes, game.puzzle.seats);
  game.score = scorer(m, game.puzzle.votes, game.puzzle.seats);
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
        <span class="g-math"><span class="g-votes">${nf.format(puzzle.votes[id]!)}</span> <span class="g-op">÷</span> <b class="g-div">1</b> =</span>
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
  const { puzzle, rs, n } = game;
  const won = seatsAfter(rs, n);
  const top = Math.max(...Object.values(puzzle.votes));
  for (const b of document.querySelectorAll<HTMLElement>(".g-party")) {
    const id = b.dataset.id!;
    const w = won[id] ?? 0;
    const q = game.score(puzzle.votes[id]!, w);
    const [op, amount] = operation(w);
    b.querySelector(".g-op")!.textContent = op;
    b.querySelector(".g-div")!.textContent = amount;
    b.querySelector(".g-q")!.textContent = nf.format(q);
    // a remainder can go below zero once its seat is paid for: an empty bar
    b.querySelector<HTMLElement>(".g-fill")!.style.transform = `scaleX(${Math.max(0, q) / top})`;
    b.querySelector(".g-won")!.innerHTML = "<i></i>".repeat(w);
    b.setAttribute(
      "aria-label",
      `${name(id)}: ${nf.format(puzzle.votes[id]!)} votos ${op === "÷" ? "entre" : "menos"} ${amount}, igual a ${nf.format(q)}. ${w} ${w === 1 ? "escaño" : "escaños"}.`,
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
      `Casi: ${name(r.winner)} tiene ${nf.format(r.scores[r.winner]!)}; ${name(id)}, ${nf.format(r.scores[id]!)}.`,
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
    const [op, amount] = operation(wonNow);
    const now = `${nf.format(puzzle.votes[id]!)} ${op} ${amount} = ${nf.format(game.score(puzzle.votes[id]!, wonNow))}`;
    status(
      (method === "winner-takes-all"
        ? `¡Bien! Escaño ${n + 1} para ${name(id)}. Su número no se divide: sigue siendo el más alto.`
        : usesQuota(method)
          ? `¡Bien! Escaño ${n + 1} para ${name(id)}, que paga una cuota. Ahora: ${now}.`
          : `¡Bien! Escaño ${n + 1} para ${name(id)}. Ahora: ${now}.`) +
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
    // Highlighted: what changes against today's rule (or the first method played, without it).
    const base: GameMethod = done.dhondt ? "dhondt" : played[0]!;
    const differs = (m: GameMethod) => ids.filter((id) => seatsOf(m, id) !== seatsOf(base, id));
    const verdicts: string[] = [];
    if (done.dhondt && done["sainte-lague"]) {
      const gain = seatsOf("dhondt", big) - seatsOf("sainte-lague", big);
      verdicts.push(
        gain > 0
          ? `Con D'Hondt, ${name(big)}, el más votado, se lleva ${gain} ${gain === 1 ? "escaño más" : "escaños más"} que con Sainte-Laguë. Por eso se dice que D'Hondt favorece a los partidos grandes.`
          : `D'Hondt y Sainte-Laguë reparten distinto: cambian ${differs("sainte-lague").map(name).join(" y ")}.`,
      );
    }
    if (done.dhondt)
      for (const m of ["hare", "droop"] as const) {
        if (!done[m]) continue;
        const changed = differs(m);
        verdicts.push(
          changed.length
            ? `Con ${METHOD_PHRASE[m]}, frente a D'Hondt: ${changed.map((id) => `${name(id)} ${seatsOf(m, id)} (${seatsOf("dhondt", id)} con D'Hondt)`).join(", ")}.`
            : `Con ${METHOD_PHRASE[m]} sale lo mismo que con D'Hondt.`,
        );
      }
    if (done["winner-takes-all"]) {
      const share = puzzle.votes[big]! / total(puzzle);
      verdicts.push(
        `Con «el ganador se lo lleva todo», ${name(big)} se queda los ${puzzle.seats} escaños con el ${pct.format(share)} de los votos: el otro ${pct.format(1 - share)} no elige a nadie.`,
      );
    }
    // Closest to the exact share: the fewest seats out of place (sum of |seats − exact|).
    const off = (m: GameMethod) => ids.reduce((a, id) => a + Math.abs(seatsOf(m, id) - exact[id]!), 0);
    const best = Math.min(...played.map(off));
    const closest = played.filter((m) => off(m) - best < 1e-9);
    if (closest.length < played.length)
      verdicts.push(`Lo más parecido al reparto exacto: ${closest.map((m) => METHOD_PHRASE[m]).join(" y ")}.`);
    end.innerHTML = `<h2>Mismos votos, otro reparto</h2>
    ${verdicts.map((v) => `<p class="g-verdict">${v}</p>`).join("")}
    <div class="g-table-wrap"><table class="g-table">
      <thead><tr><td></td>${ids
        .map((id) => `<th scope="col"><i style="background:${PARTIES[id]!.color}"></i>${name(id)}</th>`)
        .join("")}</tr></thead>
      <tbody>
        <tr class="g-votes-row"><th scope="row">Votos</th>${ids.map((id) => `<td>${nf.format(puzzle.votes[id]!)}</td>`).join("")}</tr>
        ${played
          .map(
            (m) =>
              `<tr><th scope="row">${METHOD_NAME[m]}</th>${ids
                .map((id) => `<td class="${seatsOf(m, id) !== seatsOf(base, id) ? "diff" : ""}">${seatsOf(m, id)}</td>`)
                .join("")}</tr>`,
          )
          .join("")}
        <tr class="g-exact-row"><th scope="row">Exacto</th>${ids.map((id) => `<td>${nf1.format(exact[id]!)}</td>`).join("")}</tr>
      </tbody>
    </table></div>
    <p class="muted">En amarillo, lo que cambia frente a ${METHOD_PHRASE[base]}${base === "dhondt" ? ", el método de hoy" : ""}. «Exacto» es el reparto idéntico a los votos. Nadie puede tener medio escaño: cada método decide cómo redondear.</p>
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
  status(`${ruleIntro(m)} ¿Quién se lleva el escaño 1?`);
}

/** One sentence on what winning a seat does under `m`. */
function ruleIntro(m: GameMethod): string {
  const { puzzle } = game;
  switch (m) {
    case "hare":
      return `Con ${METHOD_PHRASE[m]}, un escaño cuesta una cuota: ${nf.format(total(puzzle))} votos ÷ ${puzzle.seats} escaños = ${nf.format(quota(m, puzzle.votes, puzzle.seats))}. Quien gana uno, la paga.`;
    case "droop":
      return `Con ${METHOD_PHRASE[m]}, la cuota es más pequeña: ${nf.format(total(puzzle))} votos ÷ ${puzzle.seats + 1}, sin decimales, + 1 = ${nf.format(quota(m, puzzle.votes, puzzle.seats))}. Quien gana un escaño, la paga.`;
    case "winner-takes-all":
      return `Con ${METHOD_PHRASE[m]} nadie divide (${RULE_HINT[m]}).`;
    default:
      return `Con ${METHOD_PHRASE[m]} (${RULE_HINT[m]}).`;
  }
}

const randomSeed = () => Math.floor(Math.random() * 2 ** 31);

for (const b of document.querySelectorAll<HTMLButtonElement>("#g-method button"))
  b.addEventListener("click", () => {
    const m = b.dataset.method as GameMethod;
    if (m !== game.method) switchMethod(m);
  });
$("#g-new").addEventListener("click", () => newGame(randomSeed()));

// A fixed first province, so everyone starts with the same example. The simulator's "¿Cómo funciona?"
// link names its method in the hash (juego.html#hare).
const linked = location.hash.slice(1) as GameMethod;
newGame(3, GAME_METHODS.includes(linked) ? linked : undefined);
