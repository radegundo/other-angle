"""Generate both progress views from one baseline and an atomic event history."""
import argparse
import datetime as dt
import fcntl
import json
import os
from pathlib import Path
import tempfile

ROOT = Path(__file__).resolve().parents[1]
P = ROOT / "planning"
STATES = ("queued", "working", "done", "waiting")
KEYS = ("id", "group", "title", "from", "to", "needs", "acceptance")


def clock():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def atomic(path, text):
    fd, temp = tempfile.mkstemp(dir=path.parent)
    try:
        with os.fdopen(fd, "w") as out:
            out.write(text)
            out.flush()
            os.fsync(out.fileno())
        os.chmod(temp, 0o644)
        os.replace(temp, path)
    finally:
        Path(temp).unlink(missing_ok=True)


def state(log):
    plan = json.loads((P / "plan.json").read_text())
    tasks = {}
    for fields in plan["tasks"]:
        t = dict(zip(KEYS, fields, strict=True))
        if t["id"] in tasks or not 0 <= t["from"] < t["to"] or not set(t["needs"]) <= tasks.keys():
            raise ValueError(f"Bad task ID, interval or dependency: {fields}")
        tasks[t["id"]] = dict(t, state="queued", detail="", start=None, end=None)
    last = plan["baseline"]
    for entry in log:
        task = tasks[entry["id"]]
        st, at = entry["state"], entry["at"]
        if st not in STATES or not entry["detail"].strip() or at < last:
            raise ValueError(entry)
        last = at
        if st == "done" and any(tasks[i]["state"] != "done" for i in task["needs"]):
            raise ValueError(f"Unverified prerequisites for {task['id']}")
        if st == "working" and task["start"] is None:
            task["start"] = at
        if st == "done" and not task["start"]:
            raise ValueError(f"Start {task['id']} before recording a result")
        task.update(state=st, detail=entry["detail"], end=at if st == "done" else None)
    for t in tasks.values():
        if t["state"] == "done" and any(tasks[n]["state"] != "done" for n in t["needs"]):
            raise ValueError("Reopen dependent tasks first")
    return dict(plan, updated=last, tasks=list(tasks.values()), history=log)


def report(plan):
    tasks = plan["tasks"]
    start = dt.datetime.fromisoformat(plan["baseline"])
    built = [t for t in tasks if t["group"] != "Field checks"]
    done = sum(t["state"] == "done" for t in built)
    summary = f"{done} of {len(built)} build tasks verified"
    lines = ["# Other Angle roadmap", "", plan["description"], "", f"**{summary}** · {plan['updated']} · [Interactive Gantt](planning/roadmap.html)", "",
             "The baseline estimates elapsed time from kickoff in UTC. The history records actual milestones. Field checks require people or devices and are tracked separately.", "",
             "```mermaid", "gantt", "    title Other Angle · planned work in UTC", "    dateFormat YYYY-MM-DD HH:mm", "    axisFormat %H:%M"]
    group = None
    for t in tasks:
        if group != t["group"]:
            group = t["group"]
            lines.append(f"    section {group}")
        label = {"working":"active, ", "done":"done, ", "queued":"", "waiting":"crit, "}[t["state"]]
        begin = start + dt.timedelta(minutes=t["from"])
        lines.append(f'    {t["title"]} :{label}{t["id"]}, {begin:%Y-%m-%d %H:%M}, {t["to"]-t["from"]}m')
    lines.extend(["```", "", "## Acceptance and evidence", ""])
    for t in tasks:
        lines.extend([f"### {t['id']} · {t['title']} · {t['state']}", "", t["acceptance"], ""])
        if t["needs"]:
            lines.extend(["Depends on " + ", ".join(t["needs"]) + ".", ""])
        if t["detail"]:
            lines.extend([t["detail"], ""])
    lines.extend(["## Resume work", "", "Run `python3 tools/plan.py status` for current work, `python3 tools/plan.py set ID working 'scope'` to begin, and `python3 tools/plan.py set ID done 'evidence'` after checking the acceptance criteria. Use `waiting` and name the dependency for a blocked item. Regenerate views with `python3 tools/plan.py build`. The two JSON files in planning are the authoritative schedule and event log.", ""])
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["build", "check", "status", "set"], nargs="?", default="status")
    parser.add_argument("id", nargs="?")
    parser.add_argument("state", choices=STATES, nargs="?")
    parser.add_argument("detail", nargs="?")
    args = parser.parse_args()
    with (P / "plan.json").open() as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        log = json.loads((P / "history.json").read_text())
        if args.command == "set":
            if not (args.id and args.state and args.detail):
                parser.error("set requires ID, state, detail")
            log.append(dict(id=args.id, at=clock(), state=args.state, detail=args.detail))
        model = state(log)
        if args.command == "status":
            for t in model["tasks"]:
                print(f"{t['id']} {t['state']:8s} {t['title']}  {t['detail']}")
            return
        data = json.dumps(model, ensure_ascii=False, separators=(",",":")).replace("<","\\u003c")
        html = (P/"gantt.template").read_text().replace("__PLAN_DATA__",data)
        outputs = {ROOT/"ROADMAP.md":report(model),P/"roadmap.html":html}
        if args.command == "check":
            for path, content in outputs.items():
                if path.read_text()!=content:
                    raise SystemExit(f"Out of date: {path.name}")
            print(f"Roadmap matches {len(log)} recorded events.")
            return
        if args.command == "set":
            atomic(P/"history.json",json.dumps(log,indent=2,ensure_ascii=False)+"\n")
        for path, content in outputs.items():
            atomic(path, content)


if __name__ == "__main__":
    main()
