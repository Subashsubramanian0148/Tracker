# Iteration log

## Iteration 1 → NEEDS_ITERATION (focus: Ideate/Sketch)

Criteria: 1 PASS (caveats) · 2 FAIL · 3 PASS (caveats) · 4 FAIL · 5 FAIL

Key feedback from solution-validator:
- Headline mixes people and item counts; stalled items behind "+N" are not flagged.
- "NOW ON" rule, what counts as an "update", cross-project scope and sync cadence undefined.
- Days-sorted person rows act as a ranking; "Free" label and manager "Ask for cause" button feel like surveillance and chasing.
- Report: "slipped" is really a stall, "days lost" and "AI share" undefined, no on-screen drill-down, no links in the copied summary, causes are self-reported but not labelled.
- Cause list lacks "Other" / "On leave"; picker and report categories don't match.
- Picker location and authentication unspecified; no manager digest; no designer-facing transparency.

Changes made in iteration 2 (see 02-ideate-sketch.md, "Iteration 2"):
- Home becomes item-first: "Stalled work" list (every stalled item, grouped by cause) above a neutral alphabetical "Team" list.
- Definitions block on screen; one consistent count ("5 items stalled · 3 people").
- Manager chase button removed; designers get an automatic prompt in Azure DevOps after 4 days; manager sees read-only "asked 2d ago".
- Report renamed to "Stalls" with defined terms, clickable numbers, links in copied text, "self-reported" label; target-date slips shown only when dates exist.
- One shared cause list (7 + Other + On leave) used by picker and report.
- Picker lives as an Azure DevOps work-item extension field + DevOps notification; no Teams.
- Weekly digest email; "What your manager sees" note for designers.

## Iteration 2 → NEEDS_ITERATION (focus: Sketch + small Ideate patch)

Criteria: 1 FAIL · 2 PASS · 3 FAIL · 4 PASS · 5 PASS (caveats)

Serious gaps:
- S1 Team rows: no age chip, "+N" hides items, project name in place of item, "current item" rule contradicted by sample data.
- S2 No-answer path is a dead end: one ask, no re-ask, no fallback cause.
- S3 Capture mechanism in Azure DevOps unproven; saving a Status reason could reset the stall clock.
Minor: open-item counts 12 vs 31; "days still" vs "days lost"; "No answer yet" sounds blaming; transparency note understates what manager sees; backlog states flagged; comment resets clock; digest only weekly; "Other" line should be required.

Changes made in iteration 3:
- Team rows: every person shows current item + age chip; expandable chevron instead of "+N"; rule = "longest-waiting open item", sample data aligned; all projects show items.
- Re-ask day 4, 7, 10 via service-hook bot @mention on the item (doesn't count as an Update); "Likely (unconfirmed)" inferred cause from state/last comment.
- Mechanism specified: DevOps extension field + Azure Function on service hook posts @mention comment with deep link. Status reason save excluded from Update.
- One age measure everywhere ("days waiting", counted from last update); report "days lost" removed in favour of "days waiting".
- Counts reconciled (Home and report both 31 open). "Cause not recorded". Stall states mapped to "In progress" category only. Daily digest. Transparency note lists everything the manager sees. "Other" requires one line.

## Iteration 3 → NEEDS_ITERATION (stopped: 3-iteration limit reached)

Criteria: 1 PASS · 2 PASS · 3 PASS (caveats) · 4 FAIL · 5 PASS (narrowly)

Serious gaps left:
- Report "Cause not recorded" (1 item, 4 days) contradicts Home (2 items, 22 days).
- "Days waiting in total" not defined for the report.
- Report doesn't deliver "slipped items by cause"; needs a stated slip proxy or sprint-end fallback.
- "Assignee changed in last 4 days" Likely rule can never fire.
Minor: ask timing (asked 3× · last 2d) inconsistent with day 4/7/10; "days lost" label left in text; 34 vs 31 implies low throughput; per-person signals (people count, ask counts) weaken no-surveillance; stalled-list sort order unstated; missing states for 0 open / on leave / "still waiting" comment.

User direction: use stalls (4+ days) as the slip proxy.

## Iteration 4 (user-directed) → RESOLVED

Criteria: 1 PASS · 2 PASS · 3 PASS (caveat: depends on designers answering) · 4 PASS · 5 PASS
All numbers reconcile (31 open, 5 stalled, 15 slips / 114 days, 15 of 48 AI).

Minor items for build:
- AI share/load denominator only valid for "This quarter"; derive from history or lock the period.
- State "calendar days" or count working days (weekend false stalls).
- Rule for items with several stall episodes (e.g. latest cause).
- Show how many slips are still open.
- Optional "oldest first" sort on the stalled list.
- Feasibility: Status reason storage (process change), ADO admin install, "still waiting" heuristic.
- Cap bot @mentions; quiet mode on leave.
- Show "AI tag missing" count.
- Change sample data so 15 slips ≠ 15 AI items.

### Minor fixes folded into 02-ideate-sketch.md (after RESOLVED)
- Days waiting now counted in working days (Mon–Fri minus team holidays).
- AI share and Load come from state history, so they hold for any period; "AI not set: N" shown.
- An item that stalls more than once is counted once, under its latest cause.
- Report has a "Still open" column (5, matches Home).
- "Oldest first" sort toggle on the stalled list (items only).
- At most two bot asks per stall (day 4, day 7), none on leave, plus "Don't ask again on this item".
- New "Build notes (feasibility)" section: custom field via process change, ADO admin install, phrase-list heuristic, holidays.
- Sample data: AI share now 14 of 48 (29%); Load 48 ÷ 8 = 6.0.
