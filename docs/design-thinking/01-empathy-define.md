# 01 — Empathize & Define

Persona: **Design manager**, 8 designers (UI/UX and AI-assisted design), work tracked in Azure DevOps.

## Empathy map

### Says
- "On a normal morning I can account for maybe 5 of my 8 designers from the board."
- "When leadership asks why design is slow, I'm answering from memory."
- "I find out about a problem two weeks after it started."
- "Leadership accepts numbers and dates, not 'trust me'."

### Thinks
- A story sitting in "Committed" for weeks could mean deep work, blocked, waiting on a BA, or pulled elsewhere. I can't tell which.
- Without recorded reasons and target dates, I can't prove a delay was upstream.
- AI design work is invisible as a load, so it can't support a hiring case.

### Does
- Opens the Azure DevOps board 3+ times a day: morning, before the BA/product sync, and whenever someone senior asks "where are we on X?".
- Pings designers on Teams or Slack with "any update?".
- Keeps a private spreadsheet: one row per designer, current work, blocker notes.
- Sits in stand-ups that are mostly status theatre, because designers don't work to sprints.

### Feels
- On the back foot when defending the team.
- Uncomfortable chasing people; worried the team feels watched.
- Frustrated that their evidence ("my spreadsheet") isn't trusted.

### Current workarounds and their cost
| Workaround | Cost |
|---|---|
| Private spreadsheet | Out of date within days; not trusted as evidence |
| "Any update?" pings | 4–5 hours a week; designers feel chased |
| Stand-ups | Little signal, because the work doesn't fit sprints |
| Memory and gut feel in leadership meetings | Weak position; can't show causes |

### Constraints
- Must stay on Azure DevOps (mandated; BAs and developers live in it).
- Designers will accept at most a state change and one line of text. No new forms.
- Data is messy: no target dates, few delay reasons, sprints not followed.
- The manager has almost no time to run a new process.
- No surveillance, ranking, timesheets, or blaming people for upstream delays.

## Point-of-view problem statement

**A design manager of 8 designers needs a way to see, without asking anyone, what each person is working on, how long it has sat still and what is holding it up, because today they learn about stalls two weeks late and can only defend the team or argue for a hire from memory, which leadership doesn't accept as evidence.**

## Measurable success criteria

1. **Coverage without pings:** from one screen, the manager can name the current work of all 8 designers, and see how long each item has gone without an update, in under 30 seconds, with no message sent.
2. **Early warning:** any item with no update for 4 or more days is flagged on that screen within a day of crossing the threshold, so stalls surface in week one, not week three.
3. **Causes, not blame:** for every flagged item the screen shows a cause category, including upstream causes such as "waiting on BA". Recording it costs a designer at most one pick and an optional line, made in or next to Azure DevOps.
4. **Evidence for leadership:** the manager can produce, in under a minute, a period summary of items that slipped, grouped by cause, plus the share of work that is AI design. Every number traces back to Azure DevOps items.
5. **No surveillance feel:** no individual ranking, scores or hours. Missing data (such as target dates) is shown as "not recorded", never counted against the team.
