# DesignFlow Overview: user flow and wireframes

Audit of the current Overview (screenshot, 9 Dec 2026) and the flow a design manager follows from it.

## 1. Flow goal and assumptions

| | |
|---|---|
| **User** | UX design manager. Knows the team and Azure DevOps well, uses a laptop, checks in a few times a day between meetings. |
| **Goal** | In about 10 seconds, see what is late or about to slip, and act on it (nudge the person, unblock, or move work). |
| **Success** | The manager opens a delayed or at-risk task, or a person's work, and leaves knowing who to talk to. |

**Entry points**
- Direct link or bookmark → Overview
- Sidebar → CORE 2.0 → Overview
- Microsoft sign-in → returns to Overview
- Floating "Delayed work needs your attention" strip (on Overview while Delayed tasks is off-screen)

**Assumptions (flagged)**
- A1. The manager acts outside the app (Teams chat, stand-up). The app's job ends at "knows who and what".
- A2. Data is fresh enough: the sync runs every ~10 s, and "Sync now" (admins) forces it.
- A3. "Delayed" = no update in 4+ working days; "May slip soon" = rule-based score ≥ 30%.

## 2. Flow

```mermaid
flowchart TD
  Entry([Bookmark / sidebar / sign-in]) --> Auth{Signed in?}
  Auth -- No --> SignIn[Sign in]
  SignIn -- Continue with Microsoft --> Overview
  Auth -- Yes --> Overview[Overview]

  Overview --> Fresh{Data looks current?}
  Fresh -- "No: click Sync now" --> Syncing[Overview · syncing]
  Syncing -- sync finishes --> Overview
  Syncing -- fails / 2 min timeout --> Overview

  Overview --> Scan{Anything delayed or at risk?}
  Scan -- "Yes: click a delayed task" --> Task[Task detail]
  Scan -- "Yes: click a person" --> Person[Person sheet]
  Scan -- "Click a summary number" --> List[Task list sheet]
  Scan -- "No: all clear" --> Done([Leave: team on track])

  List -- click a task --> Task
  Person -- click a task --> Task
  Task -- "Open in Azure DevOps" --> ADO([Act in ADO / Teams])
  Task -- back --> Overview
  Person -- close --> Overview
  List -- close --> Overview

  Overview -- "Board tab" --> Board[Board]
  Board -- click a card --> Task
  Overview -- Summarize --> Summary[AI summary sheet]
  Summary -- close --> Overview
```

## 3. Steps

| # | Screen | User intent | Primary action | Error / edge cases |
|---|---|---|---|---|
| 1 | Sign in | Get in quickly | **Continue with Microsoft** | Non-@cspl.com account → refused with reason; back to Sign in |
| 2 | Overview | "Is anything on fire?" | **Open the oldest delayed task** | Loading skeleton; API error → "Something went wrong · Try again"; nothing delayed → "Nothing is delayed" |
| 3 | Overview · syncing | Make sure numbers are current | **Sync now** | Sync fails or runs > 2 min → button frees itself, label returns to "Synced … ago" |
| 4 | Task list sheet | See every task behind a number | **Open task** | Empty list → "No tasks here"; close returns to Overview |
| 5 | Person sheet | "What is X working on?" | **Open task** | Person has no open work → empty note; close returns |
| 6 | Task detail | Understand why it is stuck | **Open in Azure DevOps** | Item moved team / deleted → not found page with link back to Overview |
| 7 | Board | Browse by stage | **Open card** | Empty stage → empty note; search with no match → "No stories match" |
| 8 | AI summary sheet | One-paragraph status to forward | **Copy summary** | AI disabled / error → message + Retry |

Steps to goal on the happy path: **2** (Overview → task). Good.

## 4. Wireframes

### Overview (default)
```
┌───────────────────────────────────────────────────────────────────────────┐
│ CORE 2.0                    ● Synced just now [⟳ Sync now] [All people ▾] [Summarize] │
│ ◆ Overview   ◇ Board                                                      │
├───────────────────────────────────────────────────────────────────────────┤
│ Performance summary                                                       │
│ How the team is doing this month.                                         │
│ ● Delayed          │ In progress        │ Completed this month            │
│ 1 task      ╱‾     │ 6 tasks    ⌒~~     │ 2 tasks     ∧_~                 │
│ no update in 4+ days│ not delayed       │ ↗ 29% of last month             │
├───────────────────────────────────────────────────────────────────────────┤
│ Delayed tasks                                              [View all ↗]   │
│  Task                                Person          Delayed for          │
│  Core 3.0 - PPT                      (VS) Vairoshini  ◷ 11 days   ← click │
├───────────────────────────────────────────────────────────────────────────┤
│ May slip soon                                                             │
│  Task              Person        Risk           Why                       │
│  Demo_Prototype-fix (KS) Karpagam Medium · 30%  Open 48 days; similar took 15 │
├───────────────────────────────────────────────────────────────────────────┤
│ Team  4 people · 22% done this month  ● Done ● In progress ● Delayed [Find a person…] │
│  (VS) Vairoshini S   ▮▮▮▮▮▮▮▮▮▮ (red)    0/1 done                         │
│  (SS) Subash S       ▮▮▮▮▮▮▮▮▮▮ (blue)   0/4 done                         │
│  (AS) Arunvijayan S  ▮▮▮▮▮▮▮▮ (teal/blue) 2/3 done                        │
│  (KS) Karpagam S.    ▮▮▮▮▮▮▮▮▮▮ (blue)   0/1 done                         │
└───────────────────────────────────────────────────────────────────────────┘
   ( ● Delayed work needs your attention · No update in 4+ days  View tasks  × )
```
Primary action: open the oldest delayed task (first row).
- **Empty:** "Nothing is delayed." / "Nothing at risk right now." / "No one has tasks yet."
- **Loading:** grey skeleton blocks in the same three positions.
- **Error:** "Something went wrong · Bad Gateway · Try again".
- **Success:** the manager clicked into a task or person.

### Person sheet
```
┌──────────────────────────── Karpagam S. ───────── × ┐
│ 1 open · 0 delayed · 0 done this month             │
│ Task                     State        Last update   │
│ Demo_Prototype-fix       Committed    3 days ago  › │
│                                  [Open task]        │
└─────────────────────────────────────────────────────┘
```
- **Empty:** "Karpagam has no open work."

### Task detail
```
┌───────────────────────────────────────────────────────────┐
│ ← Overview    PBI 300784 · Core 3.0 - PPT                 │
│ Committed · Working Progress · Vairoshini S · Sprint 118  │
│ ⚠ No update for 11 working days                           │
│ Likely cause: waiting on review (from comments)           │
│ Story · Comments · History                                │
│                                   [Open in Azure DevOps ↗]│
└───────────────────────────────────────────────────────────┘
```
- **Error:** item moved to another team → "This item is no longer in UX Team" + back link.

## 5. Audit findings (from the screenshot)

| # | Finding | Fix |
|---|---|---|
| F1 | **"1 tasks"**: plural is wrong when the count is 1. | Use "1 task" / "N tasks". |
| F2 | Karpagam's **Demo_Prototype-fix is "May slip soon"** but her Team bar is all blue, so the risk is invisible in the Team view. | Show at-risk work as an amber segment, or an amber dot next to the name. |
| F3 | Floating strip and the Delayed tasks card say the same thing on a short page. | Show the strip only when Delayed tasks is far off-screen, or drop it. |
| F4 | "Why" column truncates the key reason ("similar tasks took abou…"). | Shorten copy: "Open 48 d · usual 15 d". |
| F5 | Team sort puts Vairoshini (1 delayed) first, but Subash has the most open work (4). Unclear what order means. | Label the default sort ("Most delayed first") in the header. |
| F6 | No direct "Open in Azure DevOps" from the Overview rows; the real action happens in ADO. | Add an ↗ icon on row hover. |

## 6. Open questions

1. Should "May slip soon" count toward the person's bar (F2), or stay separate?
2. Should the floating strip remain at all now that Delayed tasks is near the top?
3. Is opening ADO the real end of the flow, or should the manager be able to nudge from inside DesignFlow (Teams message)?
4. Should non-admins get "Sync now", or keep it admin-only?
