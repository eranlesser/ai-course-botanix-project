## Quick Setup

Botanix supplier exploration agent. Requires **Node.js 24+**.

From this directory, install once and run:

```sh
npm run init-setup
npm run dev
```

The default uses your **ChatGPT subscription**. In Eve, enter `/login` and select **ChatGPT Subscription**.

## Inspect token usage

`npm run dev` and `npm run eval` append local usage records to `.eve/tokens.jsonl`. Run these from `agent/` in a second terminal.

| Command | View |
| --- | --- |
| `npm run tokens -- --watch` | Follow the latest request live. Stop with Ctrl+C. |
| `npm run tokens` | Inspect the latest request. |
| `npm run tokens -- --all` | Review every logged request. |

The first table shows each model call. The second groups calls by requested tools, followed by the answer and request total. Cache reads are included in input. A `?` means the count is unavailable. See the [baseline workflow](../AGENT_EVAL_SPEC.md#inspect-token-usage-now) for separate run logs.

`npm run eval` and `npm run tokens` estimate input, output and total USD using [GPT-6 Luna API rates](https://developers.openai.com/api/docs/models/gpt-6-luna), including Fast mode, cached reads, 30-minute cache writes and long prompts. These estimates exclude judge calls and do not reflect ChatGPT subscription charges. Unsupported models and incomplete usage show `?`.

## Supplier catalog layout changes

With the supplier site running at `http://127.0.0.1:4173/`, run the layout recovery check from `agent/` with Node.js 24 or newer.

```sh
npm run test:layout-recovery
```

The [script](supplier-site/layout-recovery.mjs) changes the offer layout on every flower page. It compares the scraped offers for each flower and verifies that the lookup rebuilds the price and stock selectors. It prints the temporary directory containing both sets of HTML, lookup JSON, and selector maps. A server started before this feature was added needs a one-time restart.

The test layout stays live after the check. Reload a flower page to see the supplier cards with green price badges and gold stock labels. To restore the original layout, run the following command.

```sh
npm run test:layout-recovery -- --restore
```

After editing or reverting [the page templates](supplier-site/pages.mjs), restart the supplier site and run a lookup against it. If the lookup detects a layout mismatch, it rebuilds the selector map and retries. Call `analyze_supplier_catalog` to refresh the map on demand. The generated map is `.eve/supplier-catalog-selectors.json` relative to the agent's working directory. Set `BOTANIX_CATALOG_SELECTOR_FILE` to use a different path.

## Troubleshooting

- **Setup or browser issues:** run `npm run doctor`.
- **Another subscription or API key:** ask your coding agent to adapt [model selection](model.mjs), [provider configuration](model-config.mjs), and [setup prompts](scripts/setup-prompt.mjs) for your provider. Connect its authentication and model; setting an API key alone does not switch the default.
