---
verified: 2026-12-04
volatility: high
sources:
  - https://platform.claude.com/docs/en/about-claude/models/overview
  - https://platform.claude.com/docs/en/about-claude/pricing
  - https://platform.claude.com/docs/en/about-claude/models/migration-guide
  - https://developers.openai.com/api/docs/models
  - https://developers.openai.com/api/docs/pricing
  - https://aistudio.google.com/docs/models
  - https://aistudio.google.com/docs/pricing
  - https://learn.microsoft.com/en-us/azure/foundry/foundry-models/concepts/models-sold-directly-by-azure
  - https://learn.microsoft.com/en-us/azure/foundry/foundry-models/concepts/models-from-partners
---

# Model catalogue

**Contents**

- 1. Anthropic Claude
  - 1.1 Current models
  - 1.2 Request settings that decide whether a model fits a tool
- 2. OpenAI
- 3. Google Gemini (research pass)
- 4. Microsoft Foundry (research pass)
- 5. The three classes across vendors
- 6. Check on the day

Look-up tables for turning a model class from `model-selection.md` into a model id. Everything here goes out
of date within months. Prices are list prices in US dollars per million tokens, input / output.

**How each part was checked on the date above**

| Part | Checked how |
|---|---|
| Claude line-up, prices, limits, retirement dates | Vendor overview page read directly |
| Claude request settings (section 1.2) | From the Claude API reference bundled with Claude Code, dated 2026-11-03. Not re-read on the vendor page |
| OpenAI line-up and prices | Vendor models page read directly |
| Google Gemini and Microsoft Foundry | Read from the vendor pages by a research pass through a page summariser. Confirm the row on the page before a decision depends on it |

## 1. Anthropic Claude

### 1.1 Current models

| | Claude Haiku 5.5 | Claude Sonnet 5.5 | Claude Opus 5.5 | Claude Fable 5.2 |
|---|---|---|---|---|
| Model id | `claude-haiku-5-5` | `claude-sonnet-5-5` | `claude-opus-5-5` | `claude-fable-5-2` |
| Class | Small | Middle | Top | Above top |
| The vendor's description | High-volume, latency-sensitive tasks such as classification, extraction and routing | The best combination of speed and intelligence | Long-running agentic coding and knowledge work | Demanding reasoning and long-horizon agentic work |
| Price, input / output | from $0.10 / $0.50 | $2 / $10 | $4 / $20 | $8 / $40 |
| Context / maximum output | 1M / 128K | 1M / 128K | 1M / 128K | 1M / 128K |
| Relative speed | Fastest | Fast | Moderate | Moderate |
| Default reasoning effort | medium | high | medium | high |
| Retirement not before | 2027-10-07 | 2027-09-28 | 2027-09-22 | 2027-11-09 |

- The vendor's starting advice: begin with Claude Opus 5.5 for most workloads; use Claude Fable 5.2 for
  demanding reasoning and long agentic work, or when the eval on Opus 5.5 at higher effort still falls short.
- "From" on Haiku 5.5: long prompts are billed at a higher rate. Read the pricing page for the threshold.
- Batch requests cost half. A cache read costs 10 percent of the input price (5 percent on Opus 5.5 and
  Sonnet 5.5, 2.5 percent on Fable 5.2).
- All four take text and images and support tools. The same ids are used on the Claude API and on Microsoft
  Foundry; Amazon Bedrock adds a prefix.
- Earlier models still served include Opus 5, Sonnet 5, Opus 4.8 to 4.6, Sonnet 4.6 and Haiku 4.5 (200K
  context, $1 / $5). Prefer the current ones for new work.
- There is no Claude embedding model. The vendor points to Voyage AI: see `embedding-tools.md`.

### 1.2 Request settings that decide whether a model fits a tool

Check these before putting a current Claude model behind a workflow node or a framework that fills in request
fields by itself:

- Sampling settings other than the defaults (`temperature`, `top_p`, `top_k`) are rejected by the current
  models.
- A forced tool choice (`any` or a named tool) is rejected by Sonnet 5.5, Opus 5.5 and Fable 5.2. Use automatic
  tool choice with a strict schema, or structured output.
- A prefilled start of the answer is rejected.
- Reasoning cannot be switched off on Opus 5.5 and Fable 5.2; lower the effort setting. Sonnet 5.5 has its own
  setting for this.
- Fable 5.2 is not available to an organisation with zero data retention; it requires 30-day retention.
- A faster mode exists for Opus 5.5 at twice the price, and is not available with batch.

## 2. OpenAI

| Role on the vendor's page | Model id | Context | Price, input / output |
|---|---|---|---|
| Flagship | `gpt-6.2-astra` | 1.05M (128K output) | $8 / $40 |
| Main model | `gpt-6.2-sol` | 1.05M | $2 / $10 |
| Fast and efficient | `gpt-6.1-terra` | 1.05M | $1 / $5 |
| Most efficient, high volume | `gpt-6-luna` | 1.05M | $0.10 / $0.50 |

From the research pass: reasoning effort levels `low` to `max`, with `none` also accepted by Terra and Luna;
input above 272K tokens is billed at twice the input rate and 1.5 times the output rate. Embedding models are
`text-embedding-3-small` and `text-embedding-3-large`: see `embedding-tools.md`.

## 3. Google Gemini (research pass)

| Model id | Status | Context | Price, input / output |
|---|---|---|---|
| `gemini-4-carbon` | stable | 1M (65K output) | $4 / $20 |
| `gemini-4-neon` | | 1M | $3 / $15 |
| `gemini-4-hydrogen` | | 1M | $1.50 / $7.50 |
| `gemini-3.8-flash` | stable, described as the previous Flash | 1M | $0.75 / $3.75 until 2026-12-31, then $1.50 / $7.50 |
| `gemini-3.5-flash-lite` | stable | 1M | $0.30 / $2.50 |
| `gemini-3.1-pro-preview` | preview | 1M | $2 / $12 up to 200K input, more above |

The naming changed with Gemini 4 and the tiers do not line up one to one with the other vendors. Read the
models page before choosing.

## 4. Microsoft Foundry (research pass)

Foundry sells models in two ways, and the difference decides billing and support:

| Group | Families listed | Notes |
|---|---|---|
| Sold directly by Azure | OpenAI (`gpt-6.2-astra`, `gpt-6.2-sol`, `gpt-6.1-terra`, `gpt-6-luna`), DeepSeek, xAI Grok, Meta Llama, Mistral, Cohere, Microsoft (`MAI-Thinking-1` in preview, `model-router`) | Billed and supported by Microsoft. Several entries are preview |
| From partners and community | Anthropic Claude (`claude-fable-5-2`, `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`), Microsoft Phi and others | Through the Marketplace. Claude deployments exist hosted on Azure and hosted on Anthropic's infrastructure: check which one a data rule allows |

Before designing on Foundry: region availability of the exact model, the quota for the subscription, whether
the entry is preview, and the price on the Azure pricing page (prices were not read for this file). A
deployment has a name of your choosing; requests use that name, so keep it behind a role in configuration.

## 5. The three classes across vendors

| Class | Anthropic | OpenAI |
|---|---|---|
| Small: volume, speed, checkable output | `claude-haiku-5-5` | `gpt-6-luna` |
| Middle: everyday work | `claude-sonnet-5-5` | `gpt-6.2-sol` (or `gpt-6.1-terra` for speed) |
| Top: hard reasoning, long tool loops | `claude-opus-5-5`, then `claude-fable-5-2` | `gpt-6.2-astra` |

A row says the models are sold for the same kind of work. It does not say they perform the same: that is what
the eval is for.

## 6. Check on the day

1. The vendor's models page: is there a newer model in the tier, and is the one in use scheduled for
   retirement?
2. The pricing page: input, output, cached input, batch, and any long-prompt surcharge.
3. The model list interface of the platform in use (for Claude, the Models API reports context, output cap
   and capabilities per model).
4. For a workflow tool or framework: which request fields its node sends, against section 1.2.
5. The platform's region and retention terms for that model.

After checking, correct the row and the `verified:` date in this file.
