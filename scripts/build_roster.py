"""Build the DLFC player roster (public/data/players.json) from the combined source CSV, which is kept outside the repository."""
import csv
import json
from pathlib import Path

base = Path.home() / "Downloads/INFO/Combined"
out = base / "DreamFC-V2/players.json"  # then copy to public/data/players.json
from collections import Counter, defaultdict
import unicodedata

def normal(name):
    return "".join(x for x in unicodedata.normalize("NFKD",name.casefold()) if x.isalnum())

with (base.parent / "FC27_Men.csv").open(encoding="utf-8-sig",newline="") as stream:
    fc={r["player_id"]:r for r in csv.DictReader(stream)}
with (base / "Players_11_countries.csv").open(encoding="utf-8-sig", newline="") as stream:
    counts=Counter(r["fc_candidate_id"] for r in csv.DictReader(stream))
audit=[]
verified={}

groups = defaultdict(list)
seen = set()
players = []
with (base / "Players_11_countries.csv").open(encoding="utf-8-sig", newline="") as stream:
    reader = csv.DictReader(stream)
    keys = reader.fieldnames
    attributes = keys[2:3] + keys[6:13] + keys[15:54]
    if len(set(attributes)) != 47 or attributes[-1] != "Throwing":
        raise ValueError("Check export columns")
    positions = [key for key in keys if key.startswith("fm_positions_")]
    for row in reader:
        uid = row["fm_uid"].strip()
        info = [row[key].strip() for key in ("Player","Based In","Division","Club")]
        stats = [int(row[key]) for key in attributes]
        if not uid.isdigit() or uid in seen or not all(info) or not all(1 <= x <= 20 for x in stats):
            raise ValueError(f"Invalid or duplicate player at line {reader.line_num}")
        seen.add(uid)
        role = max(positions, key=lambda key: int(row[key] or 0))
        ratings = [int(row[k] or 0) for k in positions]
        if len(ratings)!=15 or not all(0<=x<=20 for x in ratings):
            raise ValueError(f"Bad position at {reader.line_num}")
        team = [row[k] for k in ("fm_team_id","fm_team_slot","fm_team_club_uid","fm_club_uid","fm_on_loan","fm_loan_parent_club_uid","fm_loan_start","fm_loan_end")]
        player = [uid,*info,role[13:].upper() if max(ratings) else "-",stats,ratings,team]
        candidate=row["fc_candidate_id"]
        if candidate:
            ref=fc.get(candidate)
            status="missing"
            if ref:
                names={normal(row[key]) for key in ["Player","fm_full_name","fm_common_name","fm_name","fm_legal_name"]}
                names.add(normal(row["fm_first_name"]+row["fm_last_name"]))
                matches=names & {normal(ref["common_name"]), normal(ref["first_name"]+ref["last_name"])}
                if counts[candidate]>1:
                    status="duplicate"
                elif "-".join(reversed(ref["birthdate"].split("-")))!=row["fm_birth_date"] or not row["fm_birth_date"]:
                    status="birth date"
                elif not any(len(n)>=4 for n in matches):
                    status="name"
                else:
                    fields=["overall_rating","pace","shooting","passing","dribbling","defending","physicality"]
                    values=[ref[k] for k in fields]
                    status="incomplete"
                    if all(x.isdigit() and 1<=int(x)<=99 for x in values):
                        verified[uid]=[int(x) for x in values]
                        status="name and DOB"
            audit.append([uid,candidate,status])
        players.append(player)
        groups[tuple(info[1:])].append(player)
if not players:
    raise ValueError("Empty export")
out.parent.mkdir(exist_ok=True)
tmp = out.with_suffix(".tmp")
tmp.write_text(json.dumps(dict(version=2, fc=verified, positions=[k[13:].upper() for k in positions], attributes=attributes, players=players),
                          ensure_ascii=False, separators=(",",":")),encoding="utf8")
tmp.replace(out)
print(len(players),len({tuple(p[2:5]) for p in players}),len({p[2] for p in players}),out)

with (out.parent/"squad_audit.csv").open("w",encoding="utf-8-sig",newline="") as stream:
    writer=csv.writer(stream)
    writer.writerow(["country","division","club","players","GK 15+","team IDs","team slots","club IDs","loans","missing loan parent"])
    for key,rows in sorted(groups.items()):
        loans=[p for p in rows if p[8][4].lower()=="true"]
        fields=["|".join(sorted(set(p[8][i] for p in rows))) for i in [0,1,2]]
        writer.writerow([*key,len(rows),sum(p[7][0]>=15 for p in rows),*fields,len(loans),sum(not p[8][5] for p in loans)])
print("short",sum(len(g)<18 for g in groups.values()),"no GK",sum(not any(p[7][0]>=15 for p in g) for g in groups.values()),"slots",Counter(p[8][1] for p in players),"loans",Counter(p[8][4] for p in players),"missing IDs",sum(not p[8][0] for p in players))

with (out.parent/"fc_audit.csv").open("w",encoding="utf-8-sig",newline="") as stream:
    writer=csv.writer(stream)
    writer.writerow(["fm_uid","candidate","check"])
    writer.writerows(audit)
print(Counter(a[2] for a in audit))
