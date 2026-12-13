# Botanix supplier agent evaluation

Measure how often the agent finds the cheapest valid order and how many tokens it spends per correct answer. Capture the unmodified agent first. Replay the same cases after each change.

## Inspect token usage now

From `agent/`, run `npm run tokens -- --watch` alongside `npm run dev` or `npm run eval`. Run `npm run tokens` for the last request and add `-- --all` for history. Reading the log makes no model calls.

**Keep the logs separate.** The default file is `agent/.eve/tokens.jsonl`. The logger appends to an existing file. For a fresh baseline, choose an unused filename and set `BOTANIX_TOKEN_LOG` in both terminals. For example, in Bash run the following in the first terminal.

```sh
BOTANIX_TOKEN_LOG=.eve/original.jsonl npm run dev
```

In the second terminal, follow the same file.

```sh
BOTANIX_TOKEN_LOG=.eve/original.jsonl npm run tokens -- --watch
```

1. Send R01 in a fresh session. Record the session ID, verdict, model and revision with the run. Use the same prompt and settings with `.eve/change-01.jsonl` after one change.
2. Compare call counts and total input and output for each phase. Each model call belongs to the set of tools it requests. A call requesting several tools counts once. A tool result may increase the **next** call's input. The `answer` phase covers a normal stop without a tool request.
3. Check the request total against Eve's session usage for a single-turn evaluation. Investigate mismatches or unknown totals before claiming savings. Preserve calls outside a turn separately. The agent log excludes any separate evaluator model.

The [instrumentation](agent/agents/botanix/instrumentation/tokens.ts) writes start and completion records keyed by call ID plus turn outcomes. The [viewer](agent/scripts/tokens.mjs) pairs records and counts each call once. Failed or unfinished calls can leave totals unknown. The token file excludes prompt text, responses and tool arguments. Eve's own traces have separate retention and content settings.

## Planned benchmark suite

The `eval:run` and `eval:compare` commands below are proposed. Keep [catalog tests](agent/supplier-site/test/catalog.test.mjs) and offline checks separate from live model runs.

## 1. Baseline and replay

Run from `agent/`. Each live command prints its planned attempt count before starting.

| Proposed command | Work |
| --- | --- |
| `npm run eval:run -- --profile baseline --name original` | Run R01 three times, Q01–Q12 once each and D01–D05 once each. Save all 20 attempts. |
| `npm run eval:run -- --replay original --name change-01` | Read the saved plan, verify compatibility and repeat it against the current agent. |
| `npm run eval:compare -- original change-01` | Compare saved results locally with zero model calls. |
| `npm run eval:run -- --replay original --profile smoke --name trial-01` | Replay the first attempt of R01, Q01, Q08 and Q12 for fast feedback during development. |
| `npm run eval:run -- --profile confirm --name final-01` | Run R01 ten times in fresh sessions to assess consistency. |

Keep the first baseline even when it scores poorly. Change one thing per trial and note it in the run manifest. For a smoke comparison, `npm run eval:compare -- original trial-01` selects only the same four baseline attempts and labels the result preliminary. Use a complete replay for a decision.

## 2. Freeze the inputs

**R01** uses the [reference request](PROJECT_SPEC.md#reference-request) exactly, with no added instructions, example answer or URL.

> i want 2kg of dry centella from france. which suppliers will give me the cheapest deal?

For Q01–Q12 and D02–D05, prepend `Use the catalog at http://127.0.0.1:4173/` followed by one newline. Save the fully expanded prompt for each case before the first run. Each row is a separate conversation.

| ID | Prompt after the catalog line | Check |
| --- | --- | --- |
| Q01 | What is the cheapest way to buy 1 kg of dry Centella from France? | Single supplier |
| Q02 | What is the cheapest way to buy 1.5 kg of dry Centella from France? | Exact stock boundary |
| Q03 | What is the cheapest way to buy 1.6 kg of dry Centella from France? | Crossing that boundary |
| Q04 | What is the cheapest way to buy 500 g of dry Centella from France? | Below the discount cap |
| Q05 | What is the cheapest way to buy 600 g of dry Centella from France? | At the cap |
| Q06 | What is the cheapest way to buy 700 g of dry Centella from France? | Above the cap |
| Q07 | What is the cheapest way to buy 1 kg of dry holy basil from India? | Different price units |
| Q08 | What is the cheapest way to buy 4 kg of dry Centella from France? | Insufficient combined stock |
| Q09 | What is the cheapest way to buy 1 kg of raw Centella from France? | No eligible offers |
| Q10 | Can I buy exactly 550 g of dry Centella from France at the lowest possible price? | Unsupported quantity |
| Q11 | Who offers the best deal on 2,000 g of French dried Gotu kola? | Compare with D05 to isolate wording |
| Q12 | What is the cheapest way to buy 1 kg of dry peppermint from Germany? | Different plant and origin |

### Cost diagnostics

Report these separately from purchasing accuracy. They help locate extra work. Differences between prompts are estimates of overhead.

| ID | Prompt | Inspect |
| --- | --- | --- |
| D01 | Reply only with OK. | First model input and any unexpected tool use |
| D02 | Open the catalog and give me the page title. | Browser startup and first page read |
| D03 | What is Juniper & Row's listed unit price for dry Centella from France? | One price and its unit |
| D04 | Compare the listed prices per kg for dry Centella from France at Juniper & Row and Stone Mill Botanicals. | Retrieval and unit conversion |
| D05 | i want 2kg of dry centella from france. which suppliers will give me the cheapest deal? | Compare with R01 to isolate the effect of providing the URL |

## 3. Build the grader before the live runner

1. Prepare a reviewed expectation for each case using the catalog UI and its quote controls. Check the cheapest eligible alternatives and stock limits. Cross-check R01 against the supplier split in the project spec. Freeze the expectations before measuring the agent. Keep them outside the agent's context.
2. For each available order, record the eligible product, form, origin, supplier lines in integer grams and USD cents, and total cents. Allow equally cheap valid splits. For unavailable orders, record the specific reason. Record the expected facts for each diagnostic.
3. Grade the final recommendation. Normalize units, currency formatting and supplier order. Match each supplier to its own quantity and price. Check stock, exact requested weight, line totals, discounts and minimum total independently. Accept a single line's total as its price. Reject contradictory numbers or a correct total attached to a wrong split.
4. For Q08–Q10, require the correct reason the exact order cannot be filled. Alternatives must be clearly labeled. A browser error or generic refusal fails.
5. Record the supporting catalog observations from the browser trace. Require evidence for the selected offers or the stated constraint. Allow different navigation paths. Keep a separate factual score and evidence flag. A purchasing pass requires both.
6. Use deterministic checks. Preserve the original reply. Flag ambiguous parsing for review against the same rubric, record the decision and resolve it before comparison. Never change the prompt to help the parser or use a paid model to grade.

Test the grader offline with equivalent replies, swapped supplier quantities, a one-cent error, an overstock order, a false refusal and a correct but unsupported claim. Verify that each produces the intended verdict and reason.

## 4. Build the runner

| Component under `agent/` | Responsibility |
| --- | --- |
| `package.json` and `tsconfig.json` | Register the two proposed npm scripts. Verify that `npm run typecheck` covers the new evals. |
| `agents/botanix/evals/evals.config.ts` and `*.eval.ts` | Use Eve's local eval runner. Send one prompt per attempt with `t.send`, capture the reply, tool calls and usage. Map every result to a stable case ID. |
| `scripts/eval-grade.mjs` | Grade a saved reply and its evidence against the frozen expectation. Use the same checks for live and offline results. |
| `scripts/eval-run.mjs` | Expand the plan, check prerequisites, start the site, run Eve and persist results even when checks fail. |
| `scripts/eval-compare.mjs` | Validate compatible plans and render the comparison from saved attempts. |
| `scripts/test/*.test.mjs` | Exercise the grader and comparison logic with offline fixtures through `npm test`. |

Reuse the environment, model and Chrome checks from [dev.mjs](agent/scripts/dev.mjs). Pass the environment returned by [checkBrowser](agent/scripts/browser-check.mjs) to the Eve process. Verify the local [supplier site](agent/supplier-site/server.mjs) on port 4173. Stop only processes created by the run. A failed preflight stops the run before model calls.

Use `eve eval --agent botanix --max-concurrency 1 --json` with the planned case IDs and `--repeat` per group. Start every attempt with a fresh Eve session and clean browser state. Keep the timeout fixed. Never retry a failed attempt silently. Use the same browser-only catalog access as the real agent.

## 5. Save measurements

Create a new directory under `agent/.eve/benchmarks/<name>/`. Refuse to overwrite an existing run. Keep raw replies and traces local. Exclude credentials and environment dumps.

| File | Required contents |
| --- | --- |
| `manifest.json` | Timestamp, Git revision and local change fingerprint, profile, ordered attempts, full prompts, timeout, model/provider, reasoning setting, Eve and browser versions, hashes of the grader, expectations and catalog inputs |
| `tokens.jsonl` | Set `BOTANIX_TOKEN_LOG` to this run's absolute log path. Link each attempt by session ID and turn ID. Use the per-call rows to explain changes in the session total. |
| `attempts.jsonl` | One row per scheduled attempt with case ID, attempt number, status, reply, normalized answer, checks, evidence, failure reason, input/output/cache counts, elapsed time, model calls, browser calls, repeated calls and trace or event reference |
| `summary.md` | Per-case results, reference targets, purchasing totals and separate diagnostics |

Use Eve 0.88's `EveEvalResult.result.derived.usage` once per attempt. **Total tokens = inputTokens + outputTokens** across the entire session. Record cache counts separately. Avoid double-counting cumulative snapshots, nested calls or cache tokens. The terminal response header shows output tokens only. Cross-check one multi-step attempt against its recorded usage events before freezing the baseline.

Count repeat calls by matching tool name and normalized arguments within an attempt. Repeated quantity clicks can be necessary. Use this count for diagnosis only.

## 6. Decide whether a change helped

Match on case ID and attempt number. Verify identical prompts, repetition counts, settings, catalog and grading rules for the selected plan. Allow the agent revision to change. Flag any other mismatch and withhold the comparison until both versions use the same plan.

Write a side-by-side `comparison.md` in the candidate directory. Lead with R01, then the purchasing totals, individual cases and diagnostics. Show both values and the change for each metric. Link failures to their saved evidence.

| Report | Calculation |
| --- | --- |
| Accuracy | Passed attempts / scheduled attempts, by case and across R01 + Q01–Q12. Show every newly failing case. |
| Token distribution | Median and maximum full-session tokens by case, plus input and output separately. |
| Token savings | `100 × (baseline tokens − candidate tokens) / baseline tokens` using sums over matched attempts. Report R01 separately. |
| Tokens per correct answer | All purchasing tokens including failed attempts / purchasing passes. Report undefined when no answers pass. |
| Reliability | For R01, count attempts that are both correct and below 250,000 tokens, then repeat for 50,000. |

Count wrong answers, timeouts and unrecovered tool errors as failed attempts. Preserve partial usage. Missing or incomplete usage makes the affected token comparison inconclusive. Never substitute zero. Report setup failures or an interrupted run separately and withhold an overall verdict.

Recommend a change when **no purchasing case loses accuracy and tokens per correct answer decrease**. Show accuracy gains and cost increases separately when they conflict. If the baseline has zero passes, report the change in passes without claiming a percentage improvement in tokens per correct answer.

In the ten-attempt confirmation, report how many correct answers meet each [project target](PROJECT_SPEC.md#acceptance-criteria). Claim consistent performance at a threshold only for 10/10 correct attempts strictly below it.

Before spending tokens on a full run, verify offline that self-comparison yields zero savings, mismatched plans are rejected, missing usage is flagged, and a cheaper wrong answer cannot count as an improvement.
