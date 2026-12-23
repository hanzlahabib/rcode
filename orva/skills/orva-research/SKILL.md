---
name: orva-research
description: "Sourced research on a market, an industry or a technical choice. Use when: \"market research\", \"competitive analysis\", \"research this domain\", \"X or Y?\". Not for: questions the codebase answers."
argument-hint: "<question>"
triggers:
  - "market research"
  - "competitive analysis"
  - "size the market"
  - "research this domain"
  - "explain this industry"
  - "which library should we use"
---

# orva-research

## Overview

Answer a question well enough to decide on. Current sources, clear about what is known, estimated and unknown.

## Workflow

Question: $ARGUMENTS

1. Write down the decision this research serves. If it is unclear and would change the work, ask once.
2. Pick what to cover. Skip what does not affect the decision.
   - **Market:** who buys and why, how they decide, size and growth, competitors with pricing and weak spots, gaps.
   - **Domain:** how the industry works, key players, terms, typical workflows, regulation, where technology is changing it.
   - **Technical:** the real options, fit with this codebase, maintenance and licence, cost, known failure reports.
3. Search the web. Prefer primary sources: official docs, filings, regulators, pricing pages. Check dates. For a wide
   topic, run one subagent per independent area and have each return findings with URLs;
   without subagents, take the areas one at a time. Cite only pages you opened; if
   a source cannot be opened or read in full, say so.
4. Confirm important numbers with a second independent source. If sources disagree, show both.
5. Write the answer. For a full report, save it to `.planning/research/<slug>.md`. For a quick question, reply here.

If web search is not available, say so before answering from memory.

## Output Format

1. The answer and recommendation, in a few sentences.
2. Findings, each with a source link and its date; if a page has none, give the version or the day you read it.
   Mark estimates as estimates and show how they were made.
3. What is still unknown and what would settle it.

Never give a statistic without a source.

## Examples

- **Happy path:** "market research for clinic booking apps in Oman" -> recommendation, buyers, competitors with prices, sized market with its method, gaps.
- **Edge case:** a niche with little public data -> report what was found, mark the rest unknown, suggest who to ask.
- **Negative:** "where is auth handled in this repo?" -> read the code and answer. No web research.
