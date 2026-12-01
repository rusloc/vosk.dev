# Supplier Inbox Copilot: project bundle

Everything needed to build the vosk.dev showcase: the build spec, the design
behind it, and the test dataset with its generator.

Nothing here is built yet. This bundle is the input to the build, not the
result of it.

## What is in the bundle

| Path | What it is | Who it is for |
| --- | --- | --- |
| `SPEC.md` | Build spec: rules, scope, data contracts, pipeline, agent, site, evaluation, milestones with acceptance checks | The coding agent |
| `kestrel-dataset/` | Dataset generator, self-check and the generated data: 30 emails, 17 PDFs, expected outputs | The coding agent, and you for testing |
| `docs/showcase-prototype.md` | Design document: the case, the stack, what was dropped for cost, the page layout and copy | You; the agent reads it for page copy |
| `docs/showcase-prototype.pdf` | The same document as a PDF, with the diagram in place | You |
| `docs/build-spec.pdf` | `SPEC.md` as a PDF | You |
| `docs/architecture.png` | The architecture diagram | The showcase page |
| `docs/dataset-preview.png` | Three sample documents: a German invoice, a phone photo, a skewed scan | You |

## How to start a build

1. Unzip the bundle into an empty repository.
2. Give your coding agent this instruction:

   > Read `SPEC.md` in full, then `kestrel-dataset/README.md`. Build the project
   > milestone by milestone. Follow the "Rules for the building agent" section
   > exactly, and stop for my approval wherever the spec says to.

3. Milestone 1 asks the agent to move `kestrel-dataset/` to `tools/dataset/`
   and regenerate `data/`. The data is already generated, so this is a
   verification step.

## What you must supply

The agent cannot do these for you. `SPEC.md` lists them under "Human
prerequisites and environment".

- An Azure subscription, and approval before any resource is created.
- A region that offers Content Understanding and the models you choose.
- A Postgres database.
- Decisions on the items marked "Assumption" in the spec: model family, site
  stack, second model for the scoreboard, MCP access, public or private repo.

## Check the dataset yourself

```bash
cd kestrel-dataset
pip install -r requirements.txt
python check.py           # 126 checks on the included data
python generate.py        # only if you change the dataset
```

## Things to know before you rely on it

- **Prices are not checked.** The design avoids always-on resources, but no
  Azure meter has been priced. Check current rates before launch.
- **Previews.** The agent's MCP endpoint, some evaluators and the `azd ai eval`
  extension were in preview or beta on 1 December 2026. The spec tells the
  agent to verify each one against current documentation.
- **Not tested on Azure.** The dataset passes its own checks and a basic OCR
  pass, but nothing has been run through Content Understanding or a Foundry
  agent yet.
- **The spec wins.** Where `SPEC.md` and the prototype document differ, follow
  `SPEC.md`.
- **Markdown conversion.** `docs/showcase-prototype.md` was converted from the
  Word export, so inline code formatting is plain text there. The PDF is the
  faithful copy.

All company names, people, addresses and bank details in the dataset are
invented.
