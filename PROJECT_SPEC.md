# Modernizing Botanix with AI — Project Spec

Source brief: [AI for Devs Final Project](https://docs.google.com/document/d/1CX6qWH-Ckml9Rb1FblTO48pRAsxdr-L94tShoajJQF8/edit) (Google Doc).
Code: this repo, cloned from `eranlesser/ai-course-botanix-project` (fork of `JonaCodes/ai-course-botanix-project`, plus one commit adding Gemini as a model provider).

This file states requirements only. It contains no solution design.

## Client

Botanix is a botanical deep-tech company in France (R&D and production of plants for cosmetics and pharma). They want to:

1. Automate mundane tasks.
2. Easily find important information buried in emails.

Two constraints apply to everything:

- **Cost.** They cannot afford inefficient token use.
- **Proof.** Mistakes in retrieved information are costly. Results must show evidence, not just a final answer.

## Task 1 — Supplier Explorer Agent (`agent/`)

### Current state

- Botanix buys supplies through the (fictional) *Field & Petal* catalog. Several suppliers sell the same plants at different rates.
- The catalog has no API or MCP. The existing agent drives the web page like a human: it reads elements and clicks.
- It works, but it is not always accurate, it is sometimes slow, and it uses hundreds of thousands of tokens per request, sometimes over a million.

### Reference request

> i want 2kg of dry centella from france. which suppliers will give me the cheapest deal?

Correct answer: **$23.85**, combined from two suppliers:

| Supplier | Quantity | Price |
| --- | --- | --- |
| Juniper & Row | 1.5kg | $14.25 |
| Stone Mill Botanicals | 500g | $9.60 |

The existing agent does not always get this right and always spends over 500K tokens on it.

### Requirements

- Optimize the agent's token use on the reference request.
- Build tests/evaluations that prove the agent works.

### Acceptance criteria

| Criterion | Target |
| --- | --- |
| Correct answer on the reference request | $23.85, with the supplier split above |
| Tokens for the reference request, minimum bar | Under 250K (half of the 500K baseline) |
| Tokens for the reference request, stretch | Consistently under 50K (90% reduction) |
| Evidence | A repeatable test/eval suite whose results show correctness and token use |

"Consistently" implies the result must hold over repeated runs, not a single one.

### What is in the repo

- `agents/botanix/` — the Eve agent: `agent.ts`, `instructions.md`, `sandbox.ts`, a browser extension, 20 skills and 91 tool files.
- `supplier-site/` — the local catalog site, served at `http://127.0.0.1:4173`.
- `data/` — synthetic farm CSVs (`plants`, `plantings`, `harvests`) as of 2020-04-02, read through the `read_table` tool.
- `scripts/` — setup, doctor, dev launcher, and their tests.
- `npm run dev` starts the site and Eve with `--assistant-response-stats tokens`, which is where token counts come from.

## Task 2 — Email Exploration (`retrieval/`)

### Current state

Botanix is email-first: everything is discussed there, internally and with suppliers and customers. Management has questions the emails could answer, but with hundreds of employees and thousands of emails nobody can track it by hand.

### Requirements

- Build a system that answers management questions from the email dataset. The repo README names the approach: **GraphRAG**.
- Every answer must come with **proof**: a trace of the emails and investigation steps that lead to it. A correct answer without the trace is not acceptable.
- Make missing or conflicting evidence clear (repo README).
- UI does not matter.

### Example questions

- Who is in charge of the Centella project? (repo README: "...for Shannel?")
- Why was the Sage delivery late?
- What do customers often complain about?
- How would losing Selssen as a supplier affect our sales to Buyfon?

### Acceptance criteria

- Each example question gets an answer backed by cited emails (thread and message IDs) and the steps taken.
- Where the emails do not support an answer, or disagree, the output says so.
- Token use is reasonable for the question asked (the client's cost constraint applies here too).

### What is in the repo

- `retrieval/data/emails.json` — 42 threads, 56 messages, dated 2020-01-03 to 2020-04-02.
- Thread fields: `thread_id`, `subject`, `messages`. Message fields: `message_id`, `in_reply_to`, `sent_at`, `sender`, `to`, `body`.
- No code yet. This task starts from the dataset.

## Working rules from the repo

From `agent/AGENTS.md` and `agent/.project/README.md`:

- This is a learning project. Coding agents assist with questions and hints; the participant chooses and explains each meaningful step. Agents do not complete the exercise for you.
- Start coding-agent sessions on `main`. The `solution/optimized-agent` branch and `.facilitator/` material are off limits.
- A `PreToolUse` guardrail hook (`agent/.project/hooks/guard.mjs`) enforces this for Claude Code and Codex sessions started in `agent/`. Do not modify it.

## Open questions

1. **Model provider.** Default is ChatGPT subscription; Azure and Gemini (Google AI Studio key) are also supported. Token counts differ by provider, so the baseline and the optimized runs should use the same one.
2. **Task 2 stack.** The brief does not fix a language, graph store, or model.
3. **Task 2 question wording.** The Google Doc and `retrieval/README.md` differ slightly ("Centella project" vs "Centella project for Shannel"; "often complain about" vs "complain about most"). Confirm which set is graded.
4. **Deliverable and deadline.** The brief does not say how or when the work is submitted.

## Local setup status (2026-12-13)

Requires Node.js 24+ (installed: v24.22.1).

| Step | Status |
| --- | --- |
| Clone | Done |
| `npm ci` in `agent/` | Done (145 packages) |
| `npm run typecheck` | Passes |
| Guardrail tests (`node --test .project/hooks/guard.test.mjs`) | 38/38 pass |
| Pinned Chrome for Testing 156.0.8078.80 in `agent/.browsers/` | Downloaded, no missing system libraries |
| Chrome launch | **Fails**: "No usable sandbox" |
| `npm test` | One failure, the test that launches Chrome |
| Model provider | Not configured (interactive, needs your choice and credentials) |

### Blocker: Chrome sandbox on Ubuntu 24.04

Ubuntu 24.04 restricts unprivileged user namespaces through AppArmor (`kernel.apparmor_restrict_unprivileged_userns = 1`). The pinned Chrome lives at a path with no AppArmor profile, so its sandbox cannot start. `npm run init-setup` does not fix this; its sudo step only installs system libraries.

Fix, scoped to this project's Chrome (needs sudo):

```sh
sudo tee /etc/apparmor.d/botanix-chrome >/dev/null <<'EOF'
abi <abi/4.0>,
include <tunables/global>

profile botanix-chrome /home/nitay/code/Side_projects/Elevation_project/ai-course-botanix-project/agent/.browsers/chrome/*/chrome-linux64/chrome flags=(unconfined) {
  userns,
  include if exists <local/botanix-chrome>
}
EOF
sudo apparmor_parser -r /etc/apparmor.d/botanix-chrome
```

### Remaining steps

From `agent/`:

```sh
npm run init-setup   # choose provider, enter credentials; re-runs npm ci and the browser check
npm run doctor       # should report everything ready
npm run dev          # starts the supplier site and Eve
```

With the ChatGPT provider, enter `/login` in Eve and select **ChatGPT Subscription**.
