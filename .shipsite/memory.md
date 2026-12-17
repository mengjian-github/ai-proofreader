# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
- 2026-12-14 · 免费校对的干净文本与导出只能纳入作者明确 Accept 的修改，Reject 和未决建议必须保留原文。 — why: 这是本站区别于自动改写工具的作者控制权承诺，也是工具验收样例和隐私／学术保护文案的共同基础。 (from run_ccd6d049-a75-design)

## Open issues
- 2026-12-17 · QA keeps finding: site-outcome:checkout-manage-missing: the site sells a subscription and its pricing page offers no way to manage or cancel it, on the page or in its menus (a control marked data-shipsite-billing-portal  — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_f27636c2-862-infra-qa)

## Lessons
- 2026-12-17 · The cancel path is: "Manage subscription" link (data-shipsite-billing-portal) on /pricing/ → GET /api/pay/portal → signed-out OAuth round-trip with plan=portal → Stripe billing portal; FAQ, terms and refunds copy all nam — why: checkout-manage-missing blocked 2 QA rounds; the link, the OAuth return branch and the copy must stay aligned — removing any one brings the finding back. (from run_76737554-520)
