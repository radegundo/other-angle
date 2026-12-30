"""Automated checks complement keyboard and small-screen user flows."""

from playwright.sync_api import expect

from tests.browser.ui import ROOT, button, click, play_demo, see


def audit(page):
    issues = page.evaluate("""async() => {
      const result=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})
      return result.violations.map(v=>({rule:v.id,nodes:v.nodes.map(n=>n.target[0]),summary:v.nodes[0].failureSummary}))
    }""")
    return issues


def test_accessible_screens(pages, site):
    p = pages(390, 844, motion="reduce")
    p.add_init_script(path=ROOT / "web/node_modules/axe-core/axe.min.js")
    p.goto(site)
    seen = {}

    def screen(name):
        p.evaluate("document.fonts.ready")
        if issues := audit(p):
            seen[name] = issues

    screen("home")
    click(p, "How it works")
    screen("guide")
    click(p, "Got it")
    play_demo(p)
    expect(p.get_by_label("Replay position")).to_be_enabled()
    screen("comparison")
    click(p, "Change demo moment")
    see(p, ".trimmer")
    screen("picker")
    p.get_by_role("button", name="Edit start time").click()
    screen("time entry")
    click(p, "Cancel time entry")
    click(p, "Create invite")
    expect(button(p, "Show QR and link")).to_be_visible()
    screen("room")
    click(p, "Close room")
    screen("confirmation")
    if seen:
        print(seen)
    assert not seen
