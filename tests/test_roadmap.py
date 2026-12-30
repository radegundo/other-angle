"""Regression for a host with white text, white paper, and mismatched theme variables."""

import os
import shutil
from pathlib import Path

from playwright.sync_api import sync_playwright


def test_readable_roadmap():
    plan = Path(__file__).resolve().parents[1] / "planning"
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM") or shutil.which("chromium"))
        try:
            for width, theme in [(320, "light"), (728, "dark"), (320, "dark"), (1024, "light")]:
                page = browser.new_page(viewport={"width": width, "height": 920}, color_scheme=theme)
                page.goto((plan / "roadmap.html").as_uri())
                page.add_style_tag(
                    content=":root {--foreground:#fff;--background:#fff;--muted-foreground:#fff} body {color:white;background:white}"
                )
                result = page.evaluate("""() => {
                  const value = (rgb) => {
                    const [r,g,b] = rgb.match(/[0-9.]+/g).map(Number).map(x=>x/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
                    return r*.2126+g*.7152+b*.0722+.05;
                  };
                  let worst=100,count=0;
                  for (let i=0;i<2;i++){
                    document.querySelector('#mode').click();
                    for(let j=0;j<2;j++) {
                      document.querySelector('#level').click();
                      for (const b of document.querySelectorAll('.task')) {
                        b.click(); count++;
                        if (!document.querySelector('#detail').innerText.trim()) throw Error('Empty detail');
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
                  return {worst,count};
                }""")
                assert result["count"] == 56 and result["worst"] >= 4.5, (width, theme, result)
                print(width, theme, round(result["worst"], 2))
                page.goto((plan / "schedule.svg").as_uri())
                assert page.evaluate(
                    """() => [...document.querySelectorAll('text')].every(e=>e.getBBox().x+e.getBBox().width<=950 && getComputedStyle(e).fill==='rgb(23, 33, 53)')"""
                )
                page.close()
        finally:
            browser.close()
