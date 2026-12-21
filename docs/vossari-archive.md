# Vossari Archive · staging and release

The public catalogue lives at /vossari-archive. Only the two sample PDFs and cover images belong in client/public/vossari. Full editions and account records must remain private.

## Staging

1. Use a disposable development deployment and DB. Leave VOSSARI_CHECKOUT and VOSSARI_BENEFITS unset to preview the catalogue without selling anything. No database schema changes.
2. Set APP_BASE_URL to the trusted origin. Use PAYPAL_ENVIRONMENT=sandbox and the existing sandbox PayPal client credentials. VOSSARI_CHECKOUT=sandbox explicitly opens ordering only in sandbox mode. Keep sandbox and live deployments separate.
3. Set VOSSARI_PRIVATE_BUCKET to a separate private, versioned bucket with public access blocked and no CDN. Use the existing S3_ENDPOINT, S3_REGION and S3 access settings. Require strong read-after-write and conditional PutObject support. Permit reading editions, reading/writing account objects and scoped ListBucket for missing keys. Deny public reads, account deletion and edition writes by the app. Retain protected backups.
4. Via a private operator channel, upload the approved ZIP packages as application/zip to vossari/v1/sandbox/editions/cosmichronica.zip (PDF and EPUB) and vossari/v1/sandbox/editions/journal.zip (guide and two PDFs). Check downloaded copies against the originals. Preview selection uses the 50-page ORIEL sample and 28-page journal. Check that the selected cover matches the delivery. Keep alternative editorial proofs separate.
5. Confirm an anonymous object request is denied. Test stale If-Match and duplicate If-None-Match writes against disposable test data. Both must fail. Without this guarantee, keep checkout disabled.
6. VOSSARI_BENEFITS=true opts into membership access. Annual Garden includes the journal. Configure VOSSARI_KEEPER_MONTHLY_PLAN for journal access and VOSSARI_KEEPER_ANNUAL_PLAN for both books only after Keeper is integrated and those exact PayPal IDs and benefits have been confirmed. Existing subscriptions are unchanged. Members can keep downloaded copies. Membership downloads require current Garden standing. Individual purchases remain in the account.

## Acceptance

- Run pnpm check, pnpm exec vitest run server/vossari*.test.ts and pnpm build in the complete checkout. Exercise both anonymous preview links, login return, cancel, each individual order and the pair.
- Use two sandbox accounts. Check that a second account cannot capture the first order or download its editions. Verify links expire after 90 seconds. Avoid logging signed URLs.
- Check vossari/v1/sandbox/accounts/<user-id>.json versions. Start creates a pending order. Only an approved order can reserve capture. A completed, validated capture adds a receipt. A retry reconciles the original PayPal order. An interrupted charge blocks fresh purchases until reconciled. A new uncharged checkout replaces an older uncharged one.
- Test lost responses and session expiry. A buyer can retry an interrupted capture from My library. For a definitively denied payment, verify the order directly with PayPal before manually clearing the matching pending reservation under version control. Never clear a pending charge on a timeout alone.
- Refunds and disputes after fulfillment need manual review. Preserve the receipt history via versioning before revoking a refunded purchase. No automatic refund webhook or email delivery in this change. Delivery is through the authenticated library.
- Production requires separate approval. Use the live namespace and matching live settings only after acceptance. To pause new charges, unset VOSSARI_CHECKOUT while retaining the PayPal environment and storage configuration. Existing downloads and reconciliation of completed charges remain available.
