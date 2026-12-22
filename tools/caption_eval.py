"""How often do captions mention the people standing on the corner in every checked sidewalk frame?

Compares the first caption set (git revision 09a7d56) with the current one.
"""
import json, re, subprocess
old = json.loads(subprocess.check_output(["git", "show", "09a7d56:public/sidewalk.notes.json"]).decode("utf8"))
new = json.load(open("tests/fixtures/sidewalk.notes.json", encoding="utf8"))
last = str(len(old))
single = {k: v for k, v in old.items() if (int(k) - 1) % 8 == 0 or k == last}
sheet = {k: v for k, v in old.items() if k not in single}
people = re.compile(r"\b(people|persons?|m[ae]n|wom[ae]n|pedestrians?)\b", re.I)
negative = re.compile(r"\bno (?:visible )?(?:people|persons?|pedestrians?)\b", re.I)
colors = re.compile(r"\b(red|white|black|blue|silver|gray|grey|dark)\b", re.I)
for name, rows in [("2B, contact sheet", sheet), ("2B, single image", single), ("4B, single image", new)]:
    n = len(rows)
    hit = sum(bool(people.search(negative.sub("", t))) for t in rows.values())
    col = sum(bool(colors.search(t)) for t in rows.values())
    print(f"{name:18} n={n:3}  mentions people {100*hit/n:.0f}%  names a color {100*col/n:.0f}%  mean words {sum(len(t.split()) for t in rows.values())/n:.1f}")
