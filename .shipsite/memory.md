# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
- 2026-12-21 · 正式付款通知修复后不提前开通销售，也不设置 PAYMENT_RELAY_VERIFIED，不改动配置、供应商、价格、产品、UI 或任何真实交易。 — owner's words: "Do not enable sales prematurely or set PAYMENT_RELAY_VERIFIED. No configuration, provider, price, product, UI or real transaction changes." — examples, not rules: Do not enable sales prematurely or set PAYMENT_RELAY_VERIFIED; No configuration, provider, price, product, UI or real transaction changes — why: The operator wants the fulfillment bug fixed and verified offline without flipping the site live or changing anything commercial. (from owner)
- 2026-12-21 · 用离线测试覆盖探针、错主机/项目、签名有效的支付只授权一次、直连重放、DB 重试失败、外部买家、续费和退款，并保留此前的编辑，成功后正常 QA 自动发布。 — owner's words: "Test offline exact probe and wrong host/project, signed valid payment grants once with {received:true}, direct replay, failed DB retry, foreign buyer, renewal, refunds. Preserve previous edits, normal QA auto-publish on success." — examples, not rules: signed valid payment grants once with {received:true}; direct replay; failed DB retry; foreign buyer — why: The operator wants proof the grant-once and dedup behavior holds across all payment event shapes before publishing. (from owner)

## Never do
_(none yet)_

## Product decisions
- 2026-12-31 · Design direction is "blue-pencil proof sheet": accent #1B4B8F as an unbroken field behind a white proof sheet, Newsreader 600 headings + Commissioner 17px, and the marginal proof mark (struck original → caret replacement — why: Approved design contract, check_design passes; the tool's own edit list is the first screen's picture and the free lane is in-browser. (from run_d7e9c342-846-design)
- 2026-12-14 · 免费校对的干净文本与导出只能纳入作者明确 Accept 的修改，Reject 和未决建议必须保留原文。 — why: 这是本站区别于自动改写工具的作者控制权承诺，也是工具验收样例和隐私／学术保护文案的共同基础。 (from run_ccd6d049-a75-design)

## Open issues
- 2026-12-31 · On the home at 390px the five header links must collapse into one 44px Menu disclosure beside the brand, the H1 drop to 27px and the paste box keep a 104px minimum height — otherwise the primary sits below the middle of  — why: Measured by arithmetic in the design draft: wrapped links pushed "Proofread my text" to ~460px on an 844px screen; the tool home must keep its first action in the upper half. (from run_d7e9c342-846-design)
- 2026-12-23 · 价格页购买入口实测（todo_5）顺延：2026-12-23 09:13 UTC 桌面与手机 browse 均因 cloud_browser_held 无法启动浏览器；fetch_page 静态 HTML 仍含 Checking availability…（需客户端 JS 执行后确认）。conversion-brief 显示近14天 checkout=0、真实订单7/14天均为0、收入$0；checkoutHealth 近段 click (from dijiang:turn_ac6dc6e2ad764eeea81b)
- 2026-12-17 · QA keeps finding: site-outcome:checkout-manage-missing: the site sells a subscription and its pricing page offers no way to manage or cancel it, on the page or in its menus (a control marked data-shipsite-billing-portal  — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_f27636c2-862-infra-qa)

## Lessons
- 2026-12-29 · New purchases must stay closed (the gate in backend/billing.mjs and "Coming soon" on /pricing/) while POST /api/cloud/edit is a hard-coded 503; opening checkout while it is a stub fails every build check on the backend f — why: This corrects the earlier lesson of 2026-12-29 that said the opposite: the platform floor requires an entitled user to be able to run a real cloud edit and download a tracked export before checkout advertises paid units, and the owner decided not to enable sal (from run_61024a47-5a9)
- 2026-12-29 · Never close sales with a hard-coded constant in backend/billing.mjs: readiness is keysBound + project (+ the owner's relay flag in live mode). A visitor who opens /api/pay/checkout or /api/pay/portal by clicking must get — why: A hard-coded CLOUD_EDITING_CONNECTED=false stub made the preview answer 503 billing_unavailable and failed QA's site-payment-redirect and three visitor-link findings, while the plan's done criteria say paid entitlements are sold first and fulfilled after peopl (from run_61024a47-5a9)
- 2026-12-21 · Live checkout stayed closed (status ready=false) because PAYMENT_RELAY_VERIFIED had been written as an empty secret from an unset SHIPSITE_SECRET_PAYMENT_RELAY_VERIFIED; the flag is the site's own gate and must be writte — why: An empty piped value still creates a secret, so the name appears in wrangler secret list while the code's === 'true' check fails; the live site then silently sells nothing. (from run_096d86fb-72e)
- 2026-12-17 · The cancel path is: "Manage subscription" link (data-shipsite-billing-portal) on /pricing/ → GET /api/pay/portal → signed-out OAuth round-trip with plan=portal → Stripe billing portal; FAQ, terms and refunds copy all nam — why: checkout-manage-missing blocked 2 QA rounds; the link, the OAuth return branch and the copy must stay aligned — removing any one brings the finding back. (from run_76737554-520)
