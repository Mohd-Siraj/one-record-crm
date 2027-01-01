# Holdout set: sources

This set was written without seeing the matching rules: the author did not read the project's code or other data, and did not run the tool.

## Sources (fetched 2026-12-31)

- https://ethglobal.com/events/newyork2025 : partner names for `sponsors.csv`, and some speakers (name and company only)
- https://ethdenver.com/speakers/ : most speakers (name, title, organization)

## Real

- Sponsor names, all listed as ETHGlobal New York 2025 partners, except "Base" (a Coinbase brand, added as a separate sheet entry).
- Speaker names, titles and organizations. The title is blank where the source gave none.
- Extra companies in `ticket-buyers.csv` (Flow Traders, Ledger Insights, Uniswap Foundation, OpenZeppelin, Mysten Labs, Fireblocks, Edge & Node and others) are real, but were chosen by the author. They are not claimed to have attended.
- Websites come from general knowledge, not the source pages. Most were checked to respond; some redirect.

## Invented

- Every person whose name starts with "Sample", with their emails and roles. Some emails use real company domains but were made up. Do not send to any address here.
- Shared inbox addresses (info@, hello@) are guesses, not confirmed.
- Tiers, owners, and all consent, opt-out, unsubscribe and do-not-contact values, including those next to real speakers. They say nothing about those people's real preferences.
- Speakers appearing as ticket buyers.
- Misspellings, abbreviations, legal-name variants and duplicate rows.

## Labelling policy

- Same slug = same real company or person in all three sheets.
- Brands, products and regional or legal entities of one company share its slug (Base and Coinbase Developer Platform = `coinbase`; MetaMask = `consensys`; PayPal India = `paypal`).
- Separately run organizations get separate slugs, even with similar names or the same ecosystem (foundation vs. labs; Sui vs. Mysten Labs; The Graph vs. Edge & Node).
- Companies acquired but still listed under their own name keep their own slug (Privy, Dynamic).
- `company_truth` is blank only when the row has no company; `contact_truth` only when it has no person.
