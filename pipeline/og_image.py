"""Render the link-preview image (data/og.png, 1200x630) from the running app.

Takes the real 2023 hemicycle from the app and lays it out as a social card. The card is
deliberately generic (no scenario claims): every shared link, whatever its hash, gets this image.

    npm run dev -- --port 5199 &
    uv run --with playwright python pipeline/og_image.py [--url http://localhost:5199/] [--chromium PATH]
"""

import argparse
from pathlib import Path

from playwright.sync_api import sync_playwright

OUT = Path(__file__).resolve().parent.parent / "data" / "og.png"

CARD = """
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,700;12..96,800&family=Figtree:wght@500;600&display=block" rel="stylesheet">
<style>
  body { margin: 0; }
  .card {
    width: 1200px; height: 630px; box-sizing: border-box; padding: 64px 72px;
    background: var(--paper); color: var(--ink); display: grid;
    grid-template-columns: 500px 1fr; gap: 36px; align-items: center; overflow: hidden;
  }
  .brand { font: 800 132px/0.9 "Bricolage Grotesque", sans-serif; letter-spacing: -0.04em; margin: 0; }
  .brand span { color: var(--accent); }
  .tag { font: 700 38px/1.1 "Bricolage Grotesque", sans-serif; letter-spacing: -0.02em; margin: 28px 0 0; }
  .sub { font: 500 25px/1.35 Figtree, sans-serif; color: var(--ink-2); margin: 20px 0 0; max-width: 21ch; }
  .hemi svg { width: 100%; height: auto; display: block; overflow: visible; }
  .hemi circle { stroke: var(--paper); stroke-width: 0.004; }
  .hemi .veil, .hemi .hi { display: none; }
</style>
<div class="card">
  <div>
    <h1 class="brand">¿Y si<span>…</span>?</h1>
    <p class="tag">Mismos votos, otras reglas.</p>
    <p class="sub">Cambia el sistema electoral y mira cómo habría quedado el Congreso desde 1977.</p>
  </div>
  <div class="hemi">__SVG__</div>
</div>
"""


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://localhost:5199/")
    ap.add_argument("--chromium", help="path to a Chromium binary, if Playwright's own is not installed")
    args = ap.parse_args()

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=args.chromium)
        page = browser.new_page(viewport={"width": 1200, "height": 630}, color_scheme="light")
        page.goto(args.url)
        page.wait_for_selector("#hemicycle circle")
        page.wait_for_timeout(500)
        svg = page.eval_on_selector("#hemicycle", "el => el.outerHTML")
        # Keep the app's stylesheet (for the colour tokens), replace the body with the card
        page.evaluate("html => { document.body.innerHTML = html; }", CARD.replace("__SVG__", svg))
        page.evaluate("document.fonts.ready")
        page.wait_for_timeout(1500)
        page.screenshot(path=str(OUT), clip={"x": 0, "y": 0, "width": 1200, "height": 630})
        browser.close()
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
