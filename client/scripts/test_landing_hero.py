"""Local-only browser checks for the public landing hero.

Start Vite with dummy configuration (never production credentials):
  VITE_SUPABASE_URL=https://example.supabase.co \
  VITE_SUPABASE_ANON_KEY=local-preview-only \
  VITE_STRIPE_PK=pk_test_local_preview npm run dev -- --port 5174

In another terminal:
  uv run --with playwright python scripts/test_landing_hero.py --url http://localhost:5174
First use: uv run --with playwright python -m playwright install chromium

No live data is read or submitted. Non-local requests are blocked and the
existing public-stats endpoint is stubbed (with a total, so the results
footnote renders). Optional --screenshots DIR writes
review images; these are not committed by this script.
"""

import argparse
import json
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

WIDTHS = (320, 360, 390, 430, 450, 599, 600, 768, 899, 900, 1024, 1200, 1280, 1440)
CRITICAL = (
    ".fex-convo__name",
    ".fex-convo__meta",
    ".fex-convo__bubble--out",
    ".fex-convo__bubble--in",
    ".fex-convo__pill",
    ".fex-convo__chip",
)
STATS = {"totalClosed": 7012345, "closedSales": 4349}


def intercept(route, origin):
    request = route.request
    if "/public-stats" in request.url and request.method == "GET":
        route.fulfill(json={"data": STATS})
    elif request.url.startswith(origin + "/") and request.method in ("GET", "HEAD"):
        route.continue_()
    else:
        route.abort()


def assert_unobscured(page, selector):
    # Test points on the actual text, not the empty width of block elements.
    obscured = page.locator(selector).evaluate("""el => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const r = range.getBoundingClientRect();
      return [.2, .5, .8].some(t => {
        const hit = document.elementFromPoint(r.left + r.width*t, r.top+r.height/2);
        return !hit || !(el === hit || el.contains(hit));
      });
    }""")
    assert not obscured, f"Critical text obscured: {selector}"


def check_viewport(browser, origin, width, reduced, screenshots):
    context = browser.new_context(
        viewport={"width": width, "height": 900},
        reduced_motion="reduce" if reduced else "no-preference",
    )
    context.route("**/*", lambda route: intercept(route, origin))
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(origin + "/")
    expect(page.locator("h1")).to_have_text("Know more. Before you call.")
    page.evaluate("document.fonts.ready")

    # Hero metric: one producer-sized number, linking to the results.
    main = page.locator("main")
    expect(main).to_contain_text("1 in 9 Website leads becomes a sale.")
    # The sub-line is the agent's own math, not seller metrics.
    expect(main).to_contain_text(
        "$39 a lead · about 9 leads per sale · each sale averages $2,023 a year"
    )
    expect(main).not_to_contain_text("lead cost per sale")
    expect(main.get_by_role("link", name="See results →")).to_have_attribute("href", "#results")
    # The all-time total moved out of the hero, into the results footnote.
    expect(main).not_to_contain_text("$7.0M")
    expect(page.locator("#results")).to_contain_text(
        "Since launch, agents have written $7.0M in annual premium across 4,349 sales"
    )
    for anchor in ("#results", "#fresh-leads", "#aged-leads", "#rules", "#how-it-works"):
        assert page.locator(anchor).count() == 1, f"Missing or duplicate anchor {anchor}"
    body_text = page.locator("body").inner_text()
    assert "\u2014" not in body_text, "Em dash in page copy"
    assert "funnel" not in body_text.lower(), "Never write Funnel"
    assert "Quote details in your CRM" not in body_text

    figure = page.locator("figure.fex-convo")
    expect(figure).to_be_visible()
    expect(figure.locator("figcaption")).to_contain_text("Illustrative Website lead.")
    # Lead card: name alone, then label/value pairs (no "· Ohio" divider).
    expect(figure.locator(".fex-convo__name")).to_have_text("Margaret H.")
    expect(figure.locator(".fex-convo__meta dt")).to_have_text(["State", "Age", "Plan"])
    expect(figure.locator(".fex-convo__meta dd")).to_have_text(["OH", "67", "Picked"])
    # Chip: the muted Sendblue mark from the integrations row.
    chip = figure.locator(".fex-convo__chip")
    expect(chip).to_have_text("Texts from your Sendblue line")
    mark = chip.locator("img")
    assert mark.get_attribute("src") == "/integrations/sendblue.svg"
    assert mark.evaluate("el => el.complete && el.naturalWidth > 0"), "Sendblue mark failed to load"
    assert "grayscale(1)" in mark.evaluate("el => getComputedStyle(el).filter")
    assert figure.get_attribute("aria-labelledby"), "Figure needs a text alternative"
    assert figure.locator("button, a, input, [tabindex]").count() == 0
    assert page.locator("body").evaluate("el => el.scrollWidth") <= width + 1
    assert page.locator("main").evaluate("el => el.scrollWidth <= el.clientWidth + 1")

    # Nothing in the art spills outside the figure (the calendar pill
    # overhangs the phone, never the column).
    spill = figure.evaluate("""fig => {
      const box = fig.getBoundingClientRect();
      return [...fig.querySelectorAll('.fex-convo__scene *')]
        .map(el => [el.className.baseVal ?? el.className, el.getBoundingClientRect()])
        .filter(([, r]) => r.width && (r.left < box.left - 1 || r.right > box.right + 1))
        .map(([c]) => c);
    }""")
    assert not spill, f"Art overflows its column: {spill}"

    figure.scroll_into_view_if_needed()
    for selector in CRITICAL:
        expect(page.locator(selector)).to_be_visible()
        assert_unobscured(page, selector)
        size = page.locator(selector).evaluate("el => parseFloat(getComputedStyle(el).fontSize)")
        # The chip is a label; the meta row's floor is its values (dd).
        if selector == ".fex-convo__meta":
            size = page.locator(".fex-convo__meta dd").first.evaluate(
                "el => parseFloat(getComputedStyle(el).fontSize)"
            )
        floor = 8 if selector == ".fex-convo__chip" else 9
        assert size >= floor, f"{selector} text too small: {size}px"

    # One blue accent: the outgoing bubble uses the logo blue from the theme.
    blue = page.locator(".fex-convo__bubble--out").evaluate(
        "el => getComputedStyle(el).backgroundColor"
    )
    assert blue == "rgb(35, 61, 255)", blue

    scene_height = page.locator(".fex-convo__scene").bounding_box()["height"]
    if width <= 450:
        assert scene_height <= 360, f"Mobile artwork too tall: {scene_height}"

    # Static art: nothing animates, with or without reduced motion.
    animated = figure.evaluate("el => el.getAnimations({subtree: true}).length")
    assert animated == 0, f"Nothing in the art may move: {animated}"

    # Desktop: the whole hero (copy, form, logos, metric, art) sits above a
    # 900px fold.
    if width >= 1024:
        page.evaluate("window.scrollTo(0, 0)")
        for selector in ("h1", "form#get-started", "figure.fex-convo"):
            bottom = page.locator(selector).bounding_box()
            assert bottom["y"] + bottom["height"] <= 900, f"{selector} below the fold at {width}"
        link = main.get_by_role("link", name="See results →").bounding_box()
        assert link["y"] + link["height"] <= 900, f"Hero metric below the fold at {width}"

    if screenshots and width in (320, 390, 1024, 1280, 1440) and not reduced:
        page.evaluate("window.scrollTo(0, 0)")
        page.screenshot(path=str(screenshots / f"hero-{width}.png"))
        figure.screenshot(path=str(screenshots / f"art-{width}.png"))

    # The primary signup path is unchanged and there are no fake CTA controls.
    form = page.locator("form#get-started")
    form.get_by_role("textbox", name="Your email").fill("agent@example.test")
    form.get_by_role("button", name="Get access").click()
    dialog = page.get_by_role("dialog")
    expect(dialog).to_be_visible()
    expect(dialog.get_by_role("textbox", name="Email", exact=True)).to_have_value(
        "agent@example.test"
    )
    page.keyboard.press("Escape")
    expect(dialog).not_to_be_visible()
    assert not errors, errors
    context.close()
    return {"width": width, "reduced_motion": reduced, "scene_height": scene_height}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://localhost:5174")
    parser.add_argument("--screenshots", type=Path)
    parser.add_argument("--browser", choices=("chromium", "firefox", "webkit"), default="chromium")
    args = parser.parse_args()
    parsed = urlparse(args.url)
    if parsed.hostname not in ("localhost", "127.0.0.1") or parsed.scheme != "http":
        parser.error("--url must be an HTTP localhost preview, never a live site")
    origin = f"{parsed.scheme}://{parsed.netloc}"
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
    results = []
    with sync_playwright() as playwright:
        browser = getattr(playwright, args.browser).launch(headless=True, **({"executable_path": __import__("os").environ["PW_CHROME"]} if __import__("os").environ.get("PW_CHROME") else {}))
        for width in WIDTHS:
            results.append(check_viewport(browser, origin, width, False, args.screenshots))
        for width in (390, 1440):
            results.append(check_viewport(browser, origin, width, True, args.screenshots))
        browser.close()
    print(json.dumps({"browser": args.browser, "passed": len(results), "cases": results}, indent=2))


if __name__ == "__main__":
    main()
