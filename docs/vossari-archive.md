# Vossari Archive · staging and release

The public catalogue lives at /vossari-archive. Only the two sample PDFs and cover images belong in client/public/vossari. Full editions and account records must remain private.

## Approved offer · 24 December 2026

Load the non-secret server values from `docs/vossari-prices.env` as a set. They do not enable checkout. The introductory period ends at midnight on 1 January 2027 in Bucharest. With a cutoff configured, a missing launch amount closes that offer during the launch period. Without a cutoff the regular amounts apply. A stale page must refresh before starting checkout at a changed price. An uncharged approval that crosses the cutoff requires a fresh order. Never silently increase an existing order.

Free public samples. One-time purchases grant ongoing account access with repeat downloads through short-lived links. Leave both plan lists empty. No new subscription benefits.

## Staging

1. Use a disposable development deployment and DB. Leave VOSSARI_CHECKOUT and both VOSSARI_PLANS_* variables unset to preview the catalogue without selling anything. No database schema changes.
2. Set APP_BASE_URL to the trusted origin. Use PAYPAL_ENVIRONMENT=sandbox and the existing sandbox PayPal client credentials. VOSSARI_CHECKOUT=sandbox explicitly opens ordering only in sandbox mode. Keep sandbox and live deployments separate.
   Configure VOSSARI_PRICE_COSMICHRONICA_EUR, VOSSARI_PRICE_JOURNAL_EUR and optionally VOSSARI_PRICE_COLLECTION_EUR on the server. Each accepts a positive EUR string with exactly two decimals and at most six digits before the dot. Missing or invalid values close that offer. Changing a price blocks outstanding uncharged approvals. Completed payments remain recoverable.
3. Set VOSSARI_PRIVATE_BUCKET to a separate private, versioned bucket with public access blocked and no CDN. Use the existing S3_ENDPOINT, S3_REGION and S3 access settings. Require strong read-after-write and conditional PutObject support. Permit reading editions, reading/writing account objects and scoped ListBucket for missing keys. Deny public reads, account deletion and edition writes by the app. Retain protected backups.
4. Run `python3 scripts/package-vossari.py /private/path/Vossari-Archive-Books.zip qa01` with a fresh release ID. Review both packages in ~/.local/share/oriel-private/vossari/qa01. After approval, via a private operator channel, upload the separate ZIP packages as application/zip to vossari/v1/sandbox/editions/cosmichronica.zip (454-page PDF) and vossari/v1/sandbox/editions/journal.zip (guide and two PDFs). Check downloaded copies against the originals. Preview selection uses the 50-page ORIEL sample and 28-page journal. Check that the selected cover matches the delivery. Keep alternative editorial proofs separate.
5. Confirm an anonymous object request is denied. Test stale If-Match and duplicate If-None-Match writes against disposable test data. Both must fail. Without this guarantee, keep checkout disabled.
6. Leave VOSSARI_PLANS_JOURNAL and VOSSARI_PLANS_COSMICHRONICA unset until separately approved. Each accepts a comma-separated allowlist of exact PayPal plan IDs for current Garden members. These read-only checks never change a subscription. Paid receipts retain account access independently of plan settings.

## Acceptance

- Run pnpm check, pnpm exec vitest run server/vossari*.test.ts and pnpm build in the complete checkout. Exercise both anonymous preview links, login return, cancel, each individual order and the pair.
- Use two sandbox accounts. Check that a second account cannot capture the first order or download its editions. Verify links expire after 90 seconds. Avoid logging signed URLs.
- Check vossari/v1/sandbox/accounts/<user-id>.json versions. Start creates a pending order. Only an approved order can reserve capture. A completed, validated capture adds a receipt. A retry reconciles the original PayPal order. An interrupted charge blocks fresh purchases until reconciled. A new uncharged checkout replaces an older uncharged one.
- Test lost responses and session expiry. A buyer can retry an interrupted capture from My library. For a definitively denied payment, verify the order directly with PayPal before manually clearing the matching pending reservation under version control. Never clear a pending charge on a timeout alone.
- Refunds and disputes after fulfillment need manual review. Preserve the receipt history via versioning before revoking a refunded purchase. No automatic refund webhook or email delivery in this change. Delivery is through the authenticated library.
- Production requires separate approval. Keep VOSSARI_CHECKOUT unset until approval. Live requires an exact match of VOSSARI_CHECKOUT=live, PayPal live mode, live API, APP_BASE_URL=https://orielsignal.space, valid PayPal credentials and isolated storage. To pause new charges, unset VOSSARI_CHECKOUT while retaining the PayPal environment and storage configuration. Existing downloads and reconciliation of completed charges remain available.

## Railway sandbox editions
Keep the private conditional account store from step 3. Set all four VOSSARI_RAILWAY_* values in the local sandbox from the separate bucket credentials. Use the base HTTPS endpoint and the read-only key pair. Upload only edition ZIPs to the sandbox paths from step 4 via a separate operator session. With all four settings blank the existing single-store setup remains active. Never store receipts in the edition bucket. Verify anonymous denial, correct ZIP bytes, expiry and purchase recovery before release.

## Production storage prerequisites
Use VOSSARI_PRIVATE_BUCKET for a dedicated private AWS S3 bucket containing only receipts. Configure VOSSARI_RECEIPTS_REGION, VOSSARI_RECEIPTS_ACCESS_KEY_ID and VOSSARI_RECEIPTS_SECRET_ACCESS_KEY separately from shared uploads. Enable versioning, restrict deletion and verify independent backups and restoration. Grant GetBucketVersioning and ListBucket on this dedicated bucket and GetObject/PutObject on vossari/v1/live/accounts/* only. Confirm that a missing record returns NoSuchKey, while other read errors block purchases. Require conditional PUT for account updates. Do not copy any sandbox records.
Use all four VOSSARI_RAILWAY_* values from the separate live edition bucket. Upload application/zip objects under vossari/v1/live/editions/ using an operator session. The application uses only the read-only credential pair. Verify both private downloads and anonymous denial. Without both stores checkout stays closed. An unavailable versioning check blocks new sales without revoking paid access.
