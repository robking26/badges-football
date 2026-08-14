# Club categorisation audit — 2026/27 season

**Date:** 2026-08-14
**Dataset audited:** `library.html` → `window.DATA` (2,745 clubs)
**Scope:** Top flights of the seven biggest leagues we tag (England, Italy,
Spain, Germany, France, Scotland). These are where 26/27 membership is
confirmed and categorisation matters most.

> **Status: applied.** All top-flight re-categorisations below have been made
> in the dataset, and placeholder entries (recoloured shields in each club's
> real colours) were created for the missing clubs — RB Leipzig, SV Elversberg,
> RCD Espanyol, CA Osasuna, Deportivo La Coruña, OGC Nice, Stade Brestois,
> RC Strasbourg, AJ Auxerre, FC Lorient, Paris FC, ES Troyes AC, Le Mans FC,
> Bolton Wanderers (Stade Rennais already existed and was re-tagged). Dataset is
> now 2,759 clubs. The wider gaps in §"Systemic findings" (full lower divisions,
> other countries, reserve/youth entries) are **not** yet addressed.

> **England pyramid (added later): built out to 24 clubs per tier, down to Step 5.**
> Championship, League One, League Two, National League, National League North,
> National League South and Non-League Steps 3–5 are now 24 clubs each (existing
> clubs recategorised where present; the rest added as placeholders). Dataset is
> now 2,900 clubs. Upper tiers (to National League) use real 2025/26–26/27
> membership; Steps 3–5 are best-effort real club names with approximate colours
> — flagged with the amber "heuristic" confidence dot — since authoritative
> rosters/colours for those tiers can't be sourced in this environment.

> **Data source found — openfootball.** The public-domain
> [openfootball](https://github.com/openfootball) project is reachable through
> the session's git proxy (direct web fetch is blocked, but `git clone` of
> public repos works). Its 2025/26 datasets now back the top-5 league
> countries' tiers: **Spain 1–2, Germany 1–3, Italy 1–2, France 1–2**
> (England 1–4 already built). Rosters are authoritative for 2025/26;
> openfootball has no tier-3 file for Spain (Primera Federación), Italy (Serie C)
> or France (National), and 2026/27 lower tiers aren't published yet, so those
> stop at tier 2. Club colours for newly-added clubs are real where known, else
> approximate. Dataset is now ~2,925 clubs.

## Method & confidence

Direct access to football websites is blocked by this environment's egress
proxy, so league membership was established from **web search of football
sources** (Premier League, Serie A, Lega Serie A, ESPN, Yahoo Sport,
football-italia, football-espana, bet365, Groundhopper) for the confirmed
2026/27 promotions and relegations, combined with the known 2025/26 rosters.
Promotion/relegation facts are **high confidence**; two items are flagged as
*unconfirmed* below.

**Headline:** our data is roughly a season or two stale and the top flights are
incomplete — several current top-flight clubs sit under *"Other / Non-League"*,
under a lower division, or are missing entirely. Below, **→** means
"re-categorise to", **OUT** means "no longer in this division for 26/27".

---

## England — Premier League (20 for 26/27)

**Re-categorise INTO Premier League**
| Club | Currently | Reason |
|---|---|---|
| AFC Bournemouth | England / Other / Non-League | **Mis-categorised** — has been PL throughout (not a promotion) |
| Coventry City | England / Championship | Promoted (2nd, automatic) |
| Ipswich Town | England / Championship | Promoted (automatic) |
| Hull City | England / Championship | Promoted (play-off winner) |

**Move OUT of Premier League** (relegated → Championship)
- Burnley FC · West Ham United · Wolverhampton Wanderers

## England — Championship (24 for 26/27)

- **In** (relegated from PL): Burnley, West Ham, Wolves
- **In** (promoted from League One): **Lincoln City** (currently *Other/Non-League* → Championship), **Bolton Wanderers** (**missing — add**), Cardiff City (already Championship ✓)
- **Out** (promoted to PL): Coventry, Ipswich, Hull
- *Note:* we tag only 17 of 24 Championship clubs — the division is incomplete and the three 25/26 relegations to League One were not audited here.

## Italy — Serie A (20 for 26/27)

**Re-categorise INTO Serie A**
| Club | Currently | Reason |
|---|---|---|
| US Sassuolo | Italy / Other / Non-League | Serie B champions 25/26, in Serie A |
| Frosinone Calcio | Italy / Other / Non-League | Promoted 26/27 |

**Move OUT of Serie A**
- Hellas Verona (relegated 26/27) · US Salernitana 1919 (already relegated 2023/24 — stale)

*Venezia FC and AC Monza are already tagged Serie A and are both promoted for 26/27 — correct.*

## Spain — La Liga (20 for 26/27) — 2 seasons stale

**Re-categorise INTO La Liga**
| Club | Currently | Reason |
|---|---|---|
| Elche CF | Spain / Segunda División | Promoted 25/26, stayed up |
| Levante UD | Spain / Segunda División | Promoted 25/26, stayed up |
| Racing Santander | Spain / Segunda División | Promoted 26/27 |

**Missing — add as La Liga**
- RCD Espanyol · CA Osasuna · RC Deportivo La Coruña (promoted 26/27)
- *(Third 26/27 promotion via play-off — winner **unconfirmed** in search.)*

**Move OUT of La Liga**
- Girona FC, RCD Mallorca (relegated 26/27) · CD Leganés, UD Las Palmas (relegated 2024/25 — stale)

## Germany — Bundesliga (18 for 26/27) — 2 seasons stale

**Re-categorise INTO Bundesliga**
| Club | Currently | Reason |
|---|---|---|
| 1. FC Köln | Germany / 2. Bundesliga | Promoted 25/26 |
| Hamburger SV | Germany / 2. Bundesliga | Promoted 25/26 |
| SV Werder Bremen | Germany / Other / Non-League | Established Bundesliga side (mis-categorised) |
| 1. FC Union Berlin | Germany / Other / Non-League | Established Bundesliga side (mis-categorised) |
| FC Schalke 04 | Germany / 2. Bundesliga | Promoted 26/27 (2.BL champions) |
| SC Paderborn 07 | Germany / 2. Bundesliga | Promoted 26/27 (play-off) |

**Missing — add as Bundesliga**
- **RB Leipzig** (not in dataset at all — only Lokomotive / Blau-Weiß / Chemie Leipzig exist) · **SV Elversberg** (promoted 26/27, first ever)

**Move OUT of Bundesliga**
- FC St. Pauli, VfL Wolfsburg (relegated 26/27) · Holstein Kiel, VfL Bochum (relegated 2024/25 — stale)

*VfB Stuttgart correctly stays Bundesliga.*

## France — Ligue 1 (18 for 26/27) — badly incomplete (only 6 of 18 tagged)

Correctly tagged already: PSG, AS Monaco, LOSC Lille, RC Lens, FC Toulouse, Le Havre.

**Re-categorise INTO Ligue 1**
| Club | Currently | Reason |
|---|---|---|
| Olympique Marseille | France / Other / Non-League | Top-4 Ligue 1 side (mis-categorised) |
| Olympique Lyon | France / Other / Non-League | Ligue 1 side (mis-categorised) |
| SCO Angers | Unclassified / Other / Non-League | Ligue 1 side (mis-categorised + wrong country) |

**Missing — add as Ligue 1**
- OGC Nice · Stade Brestois (Brest) · RC Strasbourg · AJ Auxerre · FC Lorient · Paris FC · ES Troyes AC (promoted) · Le Mans FC (promoted) · **Stade Rennais** (only the reserve side *"FC Stade Rennes B"* is present — senior club missing)

**Move OUT of Ligue 1**
- AS Saint-Étienne (relegated 2024/25) · FC Girondins Bordeaux (administratively demoted to amateur football — not in Ligue 1)

## Scotland — Scottish Premiership (12 for 26/27)

**Re-categorise INTO Scottish Premiership**
| Club | Currently | Reason |
|---|---|---|
| Falkirk FC | Scotland / Scottish Championship / League One / Two | Promoted 25/26 |
| St. Johnstone FC | Scotland / Other / Non-League | Promoted 26/27 (Championship winners) |
| St. Mirren FC | Scotland / Other / Non-League | Established top-flight side (mis-categorised) |

**Move OUT of Scottish Premiership**
- Livingston FC (relegated 26/27) · Ross County FC (relegated 2025/26)

---

## Systemic findings (beyond individual clubs)

1. **Inconsistent vintage.** PL and Serie A look ~2025/26; La Liga, Bundesliga
   and Ligue 1 look ~2024/25. A single "as of 26/27" pass is needed to align
   everything to one season.
2. **Incomplete top flights.** Clubs currently tagged per division: Ligue 1 **8/18**,
   Bundesliga **14/18**, La Liga **17/20**, Championship **17/24**. Many real
   top-flight clubs are parked in *"Other / Non-League"* or missing.
3. **Outright missing senior clubs** found so far: RB Leipzig, SV Elversberg,
   RCD Espanyol, CA Osasuna, RC Deportivo La Coruña, OGC Nice, Stade Brestois,
   RC Strasbourg, AJ Auxerre, FC Lorient, Paris FC, ES Troyes AC, Le Mans FC,
   Stade Rennais (senior), Bolton Wanderers.
4. **Reserve / youth teams as clubs.** Entries like *"Olympique Lyon B"*,
   *"LOSC Lille B"*, *"FC Stade Rennes B"*, *"…Primavera"*, *"…Youth"* inflate
   counts and get mistaken for senior sides (e.g. Rennes is present only as a B team).
5. **Lumped lower-league labels.** e.g. *"Scottish Championship / League One / Two"*
   collapses three divisions, so lower-tier categorisation can't be audited precisely.
6. **Wrong country tags.** e.g. SCO Angers is under *"Unclassified"* rather than France.

## Suggested next step

I can apply the top-flight re-categorisations above directly to the dataset
(moving the ~40 clubs listed and flagging the missing ones), rebuild the
library, and re-run this audit to confirm each division reconciles to its 26/27
count. The genuinely missing clubs need artwork/colour records created before
they can be added.

## Sources

- premierleague.com — 2026/27 season start; 2025/26 relegation
- Yahoo Sport — PL promotions/relegations 2026; Serie A (Frosinone/Monza); La Liga (Racing Santander); Bundesliga relegations
- football-italia.net — Serie A 2026/27 line-up
- football-espana.net — La Liga promotions 2026
- ESPN — EFL promotions/relegations
- bet365 News — Scottish Premiership/SPFL promotions & relegations
- Groundhopper Soccer Guides — England / Italy / Spain / Germany / France / Scotland 2025-26 ups & downs
