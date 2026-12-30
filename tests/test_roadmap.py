"""Regression for a host with white text, white paper, and mismatched theme variables."""

import json
from pathlib import Path


def test_readable_roadmap(chromium):
    plan = Path(__file__).resolve().parents[1] / "planning"
    tasks = json.loads((plan / "plan.json").read_text())["tasks"]
    selections = 2 * (len(tasks) + len({group for _, group, *_ in tasks}))
    for width, theme in [(320, "light"), (728, "dark"), (320, "dark"), (1024, "light")]:
        page = chromium.new_page(viewport={"width": width, "height": 920}, color_scheme=theme)
        page.goto((plan / "roadmap.html").as_uri())
        page.add_style_tag(
            content=":root {--foreground:#fff;--background:#fff;--muted-foreground:#fff} body {color:white;background:white}"
        )
        result = page.evaluate("""() => {
          const value = (rgb) => {
            const [r,g,b] = rgb.match(/[0-9.]+/g).map(Number).map(x=>x/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
            return r*.2126+g*.7152+b*.0722+.05;
          };
          let worst=100,count=0,history=0;
          for (let i=0;i<2;i++){
            document.querySelector('#mode').click();
            for(let j=0;j<2;j++) {
              document.querySelector('#level').click();
              for (const b of document.querySelectorAll('.task')) {
                b.click(); count++;
                if (!document.querySelector('#detail').innerText.trim()) throw Error('Empty detail');
                const prior=document.querySelector('#detail summary')
                if(prior) {
                  prior.click(); history++;
                  if (!document.querySelector('#detail li')?.innerText.trim()) throw Error('Empty history');
                  if(document.documentElement.scrollWidth>innerWidth) throw Error('History overflow');
                }
              }
              if(document.documentElement.scrollWidth>innerWidth) throw Error('Overflow');
              for(const el of document.querySelectorAll('main *')) {
                if(!el.getClientRects().length || ![...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())) continue;
                let parent=el;
                while (parent && getComputedStyle(parent).backgroundColor==='rgba(0, 0, 0, 0)')parent=parent.parentElement;
                const a=value(getComputedStyle(el).color),b=value(getComputedStyle(parent).backgroundColor);
                worst=Math.min(worst,Math.max(a,b)/Math.min(a,b));
              }
            }
          }
          return {worst,count,history};
        }""")
        assert result["count"] == selections and result["worst"] >= 4.5, (width, theme, result)
        assert result["history"] >= 36, result
        print(width, theme, round(result["worst"], 2), result["history"])
        page.goto((plan / "schedule.svg").as_uri())
        assert page.evaluate(
            """() => [...document.querySelectorAll('text')].every(e=>e.getBBox().x+e.getBBox().width<=950 && getComputedStyle(e).fill==='rgb(23, 33, 53)')"""
        )
        page.close()


def test_task_selection_survives_reload(chromium):
    plan = Path(__file__).resolve().parents[1] / "planning"
    tasks = json.loads((plan / "plan.json").read_text())["tasks"]
    page = chromium.new_page(viewport={"width": 390, "height": 844}, has_touch=True)
    page.goto((plan / "roadmap.html").as_uri())
    assert page.locator(".bar").count() == len(tasks)
    page.locator("#mode").click()
    page.locator("#level").click()
    chosen = page.locator(".task").filter(has_text="R3")
    chosen.click()
    assert "task=R3" in page.url
    page.reload()
    assert chosen.get_attribute("aria-pressed") == "true"
    assert page.locator("#mode").get_attribute("aria-pressed") == "true"
    assert "3f61e8b" in page.locator("#detail").inner_text()
    assert chosen.evaluate("e => e.nextElementSibling.id==='detail'")
    page.close()
