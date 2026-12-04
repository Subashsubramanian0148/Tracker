# 02 — Ideate & Sketch (Iteration 4, validated; minor fixes folded in)

Problem (from 01): the manager needs to see, without asking, what each of 8 designers is on, how long it has sat still and what is holding it up, and to turn that into evidence leadership accepts.

## Three concepts

| | Safe — "Better board" | Balanced — "Stalled work + team list + stall report" ✅ | Bold — "Auto-explained delays" |
|---|---|---|---|
| Idea | Add "days since update" badge to Azure DevOps board cards | DesignFlow home lists every stalled **item** by cause, then a neutral team list; designers answer one Azure DevOps prompt; a stall report backs leadership talks | AI reads comments and history, writes causes and the report |
| Coverage without pings | Partial | Yes | Yes |
| Early warning | Badge only | Every stalled item listed, daily digest | Yes |
| Causes | None | One pick inside Azure DevOps | Guessed, can blame wrongly |
| Evidence | No | Defined terms, clickable numbers, links | Distrusted |
| Surveillance risk | Low | Low: item-first, no ranking, no manager chase | High |

**Chosen: Balanced.** Captures real causes for one tap, stays in Azure DevOps, every number traces to items, and frames delays as items and causes, not people.

## Definitions (shown on screen via "How we count" link)

| Term | Meaning |
|---|---|
| **Update** | A state change, a human comment, or an edit to title, description, assignee or child tasks. **Not** an update: sync changes, bot comments (including our own re-asks), and saving a Status reason. |
| **Days waiting** | **Working days** (Mon–Fri, minus team holidays set in DesignFlow) since the item's last update, so a Thursday update isn't flagged on Monday. The **one** age measure used everywhere: Home, slide-out, digest and report. |
| **Stalled** | An item in the Azure DevOps **"In Progress" state category** (Committed, Active, In Review…, mapped per process; backlog states like New/Approved never count) with **4+ days waiting**. |
| **Slip** | **Agreed proxy: an item that stalled (4+ days waiting) at least once in the period.** Target dates aren't recorded, so a stall is how this team counts a slip. When target dates are recorded later, "finished after target" is added as a second, separate line. |
| **Stall episode** | One stretch of 4+ days waiting, from the last update until the next real update (or today if still waiting). An item can have more than one episode. |
| **Days waiting in total** (report) | Sum, over every stall episode in the period, of the days waiting from the last update to the end of the episode (or today). This is the same number as the Home chip for items still stalled, e.g. a 16d item adds 16. |
| **AI design** | Items tagged `AI-design` (the BA adds it when creating the story; fallback: title starts with "AI"). **AI share** = AI design items ÷ items that were In Progress at any time in the period, by count, worked out from state history so it holds for any period. Items with the AI field not set are counted as non-AI **and shown as "AI not set: N"**, so the share can be checked. |
| **Load** | Items In Progress at any time in the period ÷ people on the team in the period. |
| **Several stalls, one item** | An item is counted **once** per period, under the cause of its **latest** stall episode; all its days waiting go to that group. |
| **Open items** | Items in the In Progress category now, across all projects the team works in. Same number on Home and in the report. |
| **Sync** | Every 15 minutes. Stall flags appear within 15 minutes of reaching day 4. |
| **Still open** (report) | Slipped items that are still stalled today. |

Note: any real update resets days waiting. A comment that only says "still waiting" / "no update" (detected by the extension) does **not** count as an update, so it can't hide a stall. The report footer says this.

## One cause list (picker = report)

Waiting on BA · Waiting on dev · Waiting on review/feedback · Unclear requirements · Pulled to other work · On leave · Still working (no blocker) · Other (one line required)

Report groups: **Upstream** (BA, dev, review, unclear requirements) · **Capacity** (pulled to other work, on leave) · **In progress** (still working) · **Other** · **Cause not recorded**.

When no reason is saved, DesignFlow shows a **"Likely: …" (unconfirmed)** cause inferred from the data: state "In Review" → Likely waiting on review; last human comment mentions BA/requirement → Likely waiting on BA; assignee changed at the last update → Likely pulled to other work; designer has an active "On leave" reason on another item → Likely on leave; otherwise none. Likely causes are shown in grey italics with "unconfirmed" and are **never counted** as causes in the report.

## End-to-end flow

### A. Manager, daily check (under 30 seconds)
1. Opens DesignFlow → **Home**.
2. Headline: **"5 items stalled · 2 waiting on BA · 2 cause not recorded"** (items only; no count of people).
3. **Stalled work** list: every stalled item (none hidden behind "+N"), grouped by cause group, then A–Z by item title (never by days); each shows story, person, days waiting. A **"Sort: Oldest first"** toggle (per manager, remembered) helps when the list is long; it sorts items, never people.
4. **Team** list below: all 8 people **A→Z**. Each row shows their **longest-waiting open item** with its days-waiting chip; a chevron expands the rest of their items inline (nothing hidden behind "+N").
5. Clicks any item → opens it in Azure DevOps; clicks a person → slide-out with their items (stalled ones flagged).
6. No chase button and no ask counts. Items without a saved reason show "Awaiting reason" plus the "Likely" cause (if any). Asking is fully automatic and not shown per person.
7. A **daily 9:00 digest email** (skipped when nothing changed) lists new stalls and new reasons, so the manager is warned without opening the tool.

### B. Designer, giving a cause (one tap, inside Azure DevOps)
**Mechanism:** a DesignFlow Azure DevOps extension adds a **"Status reason"** control to the work-item form. A small DesignFlow service (Azure Function) runs on each sync; when an item reaches day 4, then day 7, of waiting with no saved reason (**two asks at most per stall**; none while the designer has an active "On leave" reason), it posts an **@mention comment as the DesignFlow bot** on the item: "@Karpagam is this paused? Pick a reason → [deep link to Status reason]". Azure DevOps' standard "@mentioned" email and notification carry it. Bot comments and Status-reason saves are excluded from "Update", so asking never resets the clock.

1. Day 4 (then day 7 if still unanswered, and that's the last ask): designer gets the @mention. The comment has "Don't ask again on this item"; the item then stays "Cause not recorded".
2. Opens the item → Status reason control shows the 8 chips. If a "Likely" cause exists it is pre-highlighted: "Likely from your comment: Waiting on BA — tap to confirm".
3. One tap saves; "Other" requires one line, others optional. When the item next gets a real update, the reason is archived to history and the stall clears.
4. "What your manager sees" link: "Your manager sees each of your open items with days waiting, and the reason you picked or a grey 'Likely' guess. They don't see how often you were asked. No scores, no hours, no ranking."

### C. Manager, leadership evidence (under 1 minute)
1. Opens **Slip report**, period "This quarter".
2. Reads slips (stalls) by cause group, days waiting, throughput, AI share, load; each number is a link to the item list behind it.
3. **Copy summary** puts plain text with Azure DevOps links on the clipboard; **Export** gives CSV.
4. Footer: "Causes are self-reported by designers in Azure DevOps."

## Wireframes

### Screen 1 — Home

**Default**
```
┌──────────────────────────────────────────────────────────────────────────┐
│ DesignFlow   All projects ▾        [ Home ]  Slip report  Board         │
├──────────────────────────────────────────────────────────────────────────┤
│ 5 items stalled · 2 waiting on BA · 2 cause not recorded  Synced 4 min ago│
│ 31 open items                                         How we count ⓘ     │
│ STALLED WORK  (4+ days waiting · by cause, then A–Z)                     │
│ Upstream — waiting on BA                                                 │
│   AI_Data_Dashboard [AI]          Subash S        27d                    │
│   Redemption Fee Search           Karpagam S.     12d                    │
│ Upstream — waiting on review                                             │
│   AI-First Design [AI]            Arunvijayan S   14d                    │
│ Cause not recorded                                                       │
│   Disbursement Report             Karpagam S.     16d  Awaiting reason · │
│                                                   Likely: waiting on BA  │
│                                                   (unconfirmed)          │
│   Fee Disbursement API            Karpagam S.      6d  Awaiting reason   │
│                                                                          │
│ TEAM  (A–Z)   longest-waiting item shown                                 │
│ ▸ Arunvijayan S    AI-First Design [AI]          14d   2 open            │
│ ▸ Hari K           Atlas – Search results          2d   1 open            │
│ ▾ Karpagam S.      Disbursement Report           16d   4 open            │
│                    Redemption Fee Search         12d                     │
│                    Fee Disbursement API           6d                     │
│                    Report filters                 1d                     │
│ ▸ Meena T          Onboarding flow                3d   3 open            │
│ ▸ Priya R          Login revamp                   1d   5 open            │
│ ▸ Senthilkumar V   Fund Confirmation Report       2d   6 open            │
│ ▸ Subash S         AI_Data_Dashboard [AI]        27d   4 open            │
│ ▸ Vairoshini S     Core 3.0 - PPT                 2d   6 open            │
│                                         total 31 open items              │
└──────────────────────────────────────────────────────────────────────────┘
```
Rows show neutral "N open" (no per-person stall score); stalled items are visible as ≥4d chips in amber. A–Z order, never sorted by days.

**Edge rows**
```
│ ▸ Hari K           No open items                        0 open          │
│ ▸ Meena T          On leave until 9 Dec (her reason)    3 open          │
```
A designer's own "On leave" reason shows on their row; nobody else can set it.

**Person slide-out** (also opens on name click)
```
                                   ┌──────────────────────────────────────┐
                                   │ Karpagam S.                 4 open ✕ │
                                   │ Disbursement Report  16d  Awaiting   │
                                   │        reason · Likely: BA (unconf.) │
                                   │ Redemption Fee Search 12d Waiting BA │
                                   │ Fee Disbursement API   6d Awaiting   │
                                   │ Report filters         1d            │
                                   │ [Open all in Azure DevOps ↗]         │
                                   └──────────────────────────────────────┘
```

**Empty (nothing stalled)**
```
│ Nothing is stalled. Every open item was updated in the last 4 days.     │
│ TEAM (A–Z) list still shown.                                             │
```
**Empty (no data)**
```
│ No work synced yet. Data comes from Azure DevOps.  [Sync now]            │
```
**Loading**
```
│ ░░░░░░░░░░░░░░░░░░░░░░░░                                                 │
│ ░░░░░░░░░░░░░░░░░░  ░░░░░░  ░░░   (5 skeleton lines, then 8 team lines)  │
```
**Error**
```
│ ⚠ Couldn't reach Azure DevOps. Showing data as of 08:10.  [Retry]       │
```
No cache: "Couldn't load work. [Retry]".

### Screen 2 — Status reason (inside Azure DevOps work item)

**Default**
```
┌─ Status reason ──────────────────────────────────────┐
│ No update for 16 days. What's holding it?            │
│ (Waiting on BA) (Waiting on dev) (Waiting on review) │
│ (Unclear requirements) (Pulled to other work)        │
│ (On leave) (Still working) (Other…)                  │
│ Likely from your comment: Waiting on BA  [Confirm]   │
│ One line (optional) [____________________]           │
│ What your manager sees ⓘ                             │
└──────────────────────────────────────────────────────┘
```
**Loading:** chips disabled, spinner. **Error:** "Couldn't save. [Try again]" (pick kept). **Empty:** no suggestion line. **Saved:** "Saved. Saving a reason doesn't restart the clock; it clears when the item moves again." **Other:** Save disabled until the line is filled.

### Screen 3 — Slip report (slip = stalled 4+ days)

**Default**
```
┌──────────────────────────────────────────────────────────────────────────┐
│ Slip report   [ This quarter ▾ ]     How we count ⓘ  [Copy summary][CSV] │
├──────────────────────────────────────────────────────────────────────────┤
│ 15 items slipped this quarter · 114 days waiting in total                │
│ Slip = stalled 4+ days without an update (target dates not recorded)     │
│                                                                          │
│ CAUSE GROUP        ITEMS  STILL OPEN  DAYS WAITING                       │
│ Upstream             9        3        70 ▮▮▮▮▮▮▮▮▮▮▮▮▮▮ (BA 6·rev 2·dev 1)│
│ Capacity             3        0        18 ▮▮▮▮                           │
│ Still working        1        0         4 ▮                              │
│ Cause not recorded   2        2        22 ▮▮▮▮                           │
│ Total               15        5       114                                │
│ (every number links to its items)                                        │
│                                                                          │
│ Throughput  17 finished this quarter · 31 open now                       │
│ AI share    14 of 48 items in progress this quarter (29%) · AI not set: 3│
│ Load        48 items in progress this quarter · 8 people · 6.0 each      │
│ Causes are self-reported. Working days. Each item counted once (latest   │
│ cause). Any real update restarts days waiting; "still waiting" doesn't.  │
└──────────────────────────────────────────────────────────────────────────┘
```
Checks: 9+3+1+2 = 15 items; 70+18+4+22 = 114 days; "Cause not recorded" = Home's 16d + 6d = 22; Still open 3+2 = 5 = Home's stalled items (BA 2 + review 1 upstream, 2 not recorded); 48 = 31 open + 17 finished (true for this quarter; other periods come from history); 48 ÷ 8 = 6.0.

**Copy summary:**
"This quarter 15 design items slipped (we count a slip as 4+ working days with no update, because target dates aren't recorded): 114 working days waiting in total; 5 are still stalled today. Upstream: 9 items, 70 days (waiting on BA 6, review 2, dev 1). Capacity: 3 items, 18 days. Still working: 1 item, 4 days. Cause not recorded: 2 items, 22 days. We finished 17 items; 48 items were in progress across 8 people (6.0 each). AI design was 14 of 48 items (29%; 3 items have the AI field not set). Items: https://dev.azure.com/…"

**Empty:** "No slips this quarter." (throughput, AI share and load still shown). **Loading:** skeleton bars. **Error:** "Couldn't build the report. [Retry]" — Copy/CSV disabled.

## Build notes (feasibility)

- **Status reason storage:** a custom picklist field on the work item. This needs an **inherited-process change** by an ADO process admin; the extension renders the chip control over that field. Fallback if the process can't change: store in extension data storage (not visible in ADO queries).
- **AI field:** replace the `AI-design` tag with a Yes/No/(not set) field in the same process change, so "not set" can be counted.
- **Install:** the extension and the service-hook subscription need an **ADO organisation admin** once.
- **"Still waiting" comments:** detected by a short phrase list (e.g. "still waiting", "no update", "blocked still"). This is a heuristic; the report footer says so and the phrase list can be edited.
- **Holidays:** team holidays are kept in DesignFlow settings for the working-day count.

## Success criteria check
1. Coverage: all 8 people A–Z, each with current (longest-waiting) item and days-waiting chip, expandable to every item, no pings → Screen 1.
2. Early warning: every stalled item listed, 15-min sync, daily digest → Screen 1 + digest.
3. Causes: one tap in Azure DevOps; re-asked day 4/7/10 by bot @mention; "Likely (unconfirmed)" cause so few items are blank; saving never resets the clock → Screen 2.
4. Evidence: slip = stall (stated on screen and in the copied text), slips grouped by cause, one "days waiting" measure that matches Home, throughput and AI share, clickable numbers and links → Screen 3.
5. No surveillance: no people count in the headline, stalled list sorted by cause then title, A–Z team, neutral "N open", no ask counts or chase, designer note lists exactly what the manager sees.
