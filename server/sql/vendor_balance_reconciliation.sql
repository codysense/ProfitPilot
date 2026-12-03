/* =====================================================================
   Vendor Balances vs Vendor Ledger – reconciliation (run in pgAdmin)

   Source logic: server/src/services/reports.ts
     - getVendorBalances() : GL journal_lines on AP (code 2000 / TRADE_PAYABLES),
                             attributed to a vendor through refType/refId joins.
     - getVendorLedger()   : sub-ledger documents (purchases, vendor payments,
                             purchase returns, refunds, memos) – no journals.

   Run the whole script once (F5). It builds 3 temp tables, then run each
   SELECT in sections 4–7 individually (highlight + F5).
   Sign convention everywhere: + increases AP (credit), - reduces AP (debit).
   ===================================================================== */

/* ---------- 1. PARAMETERS (edit these) ---------- */
DROP TABLE IF EXISTS vb_params;
CREATE TEMP TABLE vb_params AS
SELECT
    DATE '2026-12-03'  AS as_of,        -- "to date" used on both reports
    DATE '1900-01-01'  AS ledger_from,  -- "from date" used on the Vendor Ledger
    ARRAY['VEND-001','VEN-018','VEN-019','VEN-069']::text[] AS codes;

DROP TABLE IF EXISTS vb_target;
CREATE TEMP TABLE vb_target AS
SELECT v.id, v.code, v.name
FROM vendors v, vb_params p
WHERE v.code = ANY (p.codes);


/* ---------- 2. GL ROWS = exactly what Vendor Balances sums ---------- */
DROP TABLE IF EXISTS vb_gl_rows;
CREATE TEMP TABLE vb_gl_rows AS
SELECT
    COALESCE(
        purchase."vendorId",
        payment."vendorId",
        purchase_return."vendorId",
        legacy_return_purchase."vendorId",
        refund."vendorId",
        COALESCE(asset."vendorId", asset_purchase."vendorId"),
        asset_original_purchase."vendorId",
        memo."vendorId",
        memo_purchase."vendorId",
        jl."vendorId"
    )                                   AS vendor_id,
    CASE
        WHEN purchase."vendorId"               IS NOT NULL THEN 'purchase'
        WHEN payment."vendorId"                IS NOT NULL THEN 'vendor_payment'
        WHEN purchase_return."vendorId"        IS NOT NULL THEN 'purchase_return'
        WHEN legacy_return_purchase."vendorId" IS NOT NULL THEN 'legacy_purchase_return'
        WHEN refund."vendorId"                 IS NOT NULL THEN 'refund'
        WHEN COALESCE(asset."vendorId", asset_purchase."vendorId") IS NOT NULL THEN 'asset'
        WHEN asset_original_purchase."vendorId" IS NOT NULL THEN 'asset_via_journal_memo'
        WHEN memo."vendorId"                   IS NOT NULL THEN 'memo'
        WHEN memo_purchase."vendorId"          IS NOT NULL THEN 'memo_purchase'
        WHEN jl."vendorId"                     IS NOT NULL THEN 'journal_line_vendor'
        ELSE 'UNASSIGNED'
    END                                 AS attributed_via,
    CASE
        WHEN purchase."vendorId"               IS NOT NULL THEN 'PURCHASE'
        WHEN payment."vendorId"                IS NOT NULL THEN 'VENDOR_PAYMENT'
        WHEN purchase_return."vendorId"        IS NOT NULL THEN 'PURCHASE_RETURN'
        WHEN legacy_return_purchase."vendorId" IS NOT NULL THEN 'PURCHASE_RETURN_LEGACY'
        WHEN refund."vendorId"                 IS NOT NULL THEN 'REFUND'
        WHEN COALESCE(asset."vendorId", asset_purchase."vendorId") IS NOT NULL
          OR asset_original_purchase."vendorId" IS NOT NULL THEN 'ASSET'
        WHEN memo."vendorId" IS NOT NULL
          OR memo_purchase."vendorId" IS NOT NULL THEN 'MEMO'
        ELSE 'JOURNAL'
    END                                 AS doc_type,
    CASE
        WHEN purchase."vendorId"               IS NOT NULL THEN purchase.id
        WHEN payment."vendorId"                IS NOT NULL THEN payment.id
        WHEN purchase_return."vendorId"        IS NOT NULL THEN purchase_return.id
        WHEN legacy_return_purchase."vendorId" IS NOT NULL THEN legacy_return_purchase.id
        WHEN refund."vendorId"                 IS NOT NULL THEN refund.id
        WHEN COALESCE(asset."vendorId", asset_purchase."vendorId") IS NOT NULL
          OR asset_original_purchase."vendorId" IS NOT NULL THEN jl."refId"
        WHEN memo."vendorId" IS NOT NULL
          OR memo_purchase."vendorId" IS NOT NULL THEN memo.id
        ELSE j.id
    END                                 AS doc_id,
    COALESCE(purchase."orderNo", payment."paymentNo", purchase_return."returnNo",
             legacy_return_purchase."orderNo", refund."refundNo", asset."assetNo",
             memo."memoNo", j."journalNo")                  AS reference,
    j."journalNo"                       AS journal_no,
    j.date                              AS journal_date,
    j.memo                              AS journal_memo,
    coa.code                            AS account_code,
    jl."refType"                        AS ref_type,
    jl."refId"                          AS ref_id,
    jl.debit,
    jl.credit,
    jl.credit - jl.debit                AS balance_change,
    jl.id                               AS journal_line_id
FROM journal_lines jl
INNER JOIN journals j          ON j.id = jl."journalId"
INNER JOIN chart_of_accounts coa ON coa.id = jl."accountId"
CROSS JOIN vb_params prm
LEFT JOIN purchases purchase
       ON jl."refType" = 'PURCHASE' AND purchase.id = jl."refId"
LEFT JOIN vendor_payments payment
       ON jl."refType" = 'VENDOR_PAYMENT' AND payment.id = jl."refId"
LEFT JOIN purchase_returns purchase_return
       ON jl."refType" IN ('PURCHASE_RETURN', 'PURCHASE_RETURN_REFUND')
      AND purchase_return.id = jl."refId"
LEFT JOIN purchases legacy_return_purchase
       ON jl."refType" = 'PURCHASE RETURN' AND legacy_return_purchase.id = jl."refId"
LEFT JOIN purchase_refunds refund
       ON jl."refType" IN ('VENDOR_REFUND', 'PURCHASE_REFUND') AND refund.id = jl."refId"
LEFT JOIN assets asset
       ON jl."refType" IN ('ASSET_CAPITALIZATION', 'ASSET_CAPITALIZATION_REVERSAL')
      AND asset.id = jl."refId"
LEFT JOIN purchases asset_purchase
       ON asset_purchase.id = asset."purchaseOrderId"
LEFT JOIN LATERAL (
    SELECT source_purchase."vendorId"
    FROM journal_lines original_asset_line
    INNER JOIN journals original_asset_journal
            ON original_asset_journal.id = original_asset_line."journalId"
    INNER JOIN purchases source_purchase
            ON source_purchase."orderNo" = substring(
                   original_asset_journal.memo
                   FROM 'Asset capitalization from PO ([^:[:space:]]+)')
    WHERE jl."refType" IN ('ASSET_CAPITALIZATION', 'ASSET_CAPITALIZATION_REVERSAL')
      AND original_asset_line."refType" = 'ASSET_CAPITALIZATION'
      AND original_asset_line."refId" = jl."refId"
    ORDER BY original_asset_journal.date
    LIMIT 1
) asset_original_purchase ON TRUE
LEFT JOIN LATERAL (
    SELECT m.id, m."memoNo", m."vendorId", m."purchaseId"
    FROM memo m
    WHERE m.module = 'PURCHASES'
      AND (m."journalId" = jl."journalId"
           OR (jl."refType" = 'MEMO' AND m.id = jl."refId"))
    ORDER BY (m."journalId" = jl."journalId") DESC NULLS LAST
    LIMIT 1
) memo ON TRUE
LEFT JOIN purchases memo_purchase
       ON memo_purchase.id = memo."purchaseId"
WHERE (coa.code = '2000' OR coa."accountType" = 'TRADE_PAYABLES')
  AND j.date < (prm.as_of + 1)::timestamp;   -- same as endOfDayUTC(asOf)


/* ---------- 3. LEDGER ROWS = exactly what Vendor Ledger sums ---------- */
DROP TABLE IF EXISTS vb_ledger_rows;
CREATE TEMP TABLE vb_ledger_rows AS
/* Purchases: opening uses status <> DRAFT, period uses an explicit list */
SELECT p."vendorId" AS vendor_id, 'PURCHASE'::text AS doc_type, p.id AS doc_id,
       p."orderNo" AS reference, p."orderDate" AS doc_date, p.status::text AS status,
       p."totalAmount" AS balance_change
FROM purchases p
JOIN vb_target t ON t.id = p."vendorId"
CROSS JOIN vb_params prm
WHERE (p."orderDate" <  prm.ledger_from::timestamp AND p.status <> 'DRAFT')
   OR (p."orderDate" >= prm.ledger_from::timestamp
       AND p."orderDate" < (prm.as_of + 1)::timestamp
       AND p.status IN ('INVOICED', 'PAID', 'PARTIALLY_PAID', 'RETURNED'))
UNION ALL
/* Vendor payments: only lines posted to AP 2000, status PAID */
SELECT vp."vendorId", 'VENDOR_PAYMENT', vp.id, vp."paymentNo", vp."paymentDate", vp.status,
       -SUM(vpl."lineAmount")
FROM vendor_payments vp
JOIN vb_target t ON t.id = vp."vendorId"
JOIN vendor_payment_lines vpl ON vpl."vendorPaymentId" = vp.id
JOIN chart_of_accounts coa ON coa.id = vpl."glAccountId" AND coa.code = '2000'
CROSS JOIN vb_params prm
WHERE vp.status = 'PAID' AND vp."paymentDate" < (prm.as_of + 1)::timestamp
GROUP BY vp.id
UNION ALL
/* Purchase returns: SUPPLIER_CREDIT only */
SELECT pr."vendorId", 'PURCHASE_RETURN', pr.id, pr."returnNo", pr."returnDate", pr.status::text,
       -pr."totalAmount"
FROM purchase_returns pr
JOIN vb_target t ON t.id = pr."vendorId"
CROSS JOIN vb_params prm
WHERE pr.status = 'CONFIRMED' AND pr."settlementMethod" = 'SUPPLIER_CREDIT'
  AND pr."returnDate" < (prm.as_of + 1)::timestamp
UNION ALL
/* Purchase refunds */
SELECT rf."vendorId", 'REFUND', rf.id, rf."refundNo", rf."refundDate", NULL,
       -rf.amount
FROM purchase_refunds rf
JOIN vb_target t ON t.id = rf."vendorId"
CROSS JOIN vb_params prm
WHERE rf."refundDate" < (prm.as_of + 1)::timestamp
UNION ALL
/* Memos: ANY memo with vendorId – no status / module / journal filter */
SELECT m."vendorId", 'MEMO', m.id, m."memoNo", m.date,
       m.status::text || ' / ' || m.module::text || CASE WHEN m."journalId" IS NULL THEN ' / NO JOURNAL' ELSE '' END,
       CASE WHEN m."memoType" = 'CREDIT' THEN m.amount ELSE -m.amount END
FROM memo m
JOIN vb_target t ON t.id = m."vendorId"
CROSS JOIN vb_params prm
WHERE m.date < (prm.as_of + 1)::timestamp;


/* =====================================================================
   4. SUMMARY – both balances side by side (should equal the two reports)
   ===================================================================== */
SELECT t.code, t.name,
       COALESCE((SELECT SUM(balance_change) FROM vb_ledger_rows l WHERE l.vendor_id = t.id), 0) AS vendor_ledger_balance,
       COALESCE((SELECT SUM(balance_change) FROM vb_gl_rows g     WHERE g.vendor_id = t.id), 0) AS vendor_balances_report,
       COALESCE((SELECT SUM(balance_change) FROM vb_gl_rows g     WHERE g.vendor_id = t.id), 0)
     - COALESCE((SELECT SUM(balance_change) FROM vb_ledger_rows l WHERE l.vendor_id = t.id), 0) AS difference
FROM vb_target t
ORDER BY t.code;


/* =====================================================================
   5. DETAIL – every journal line that makes up the Vendor Balances figure
   ===================================================================== */
SELECT t.code, g.journal_date, g.journal_no, g.ref_type, g.attributed_via, g.doc_type,
       g.reference, g.account_code, g.debit, g.credit, g.balance_change,
       SUM(g.balance_change) OVER (PARTITION BY t.code ORDER BY g.journal_date, g.journal_no, g.journal_line_id) AS running_balance,
       g.journal_memo, g.ref_id, g.journal_line_id
FROM vb_gl_rows g
JOIN vb_target t ON t.id = g.vendor_id
ORDER BY t.code, g.journal_date, g.journal_no;


/* =====================================================================
   6. RECONCILIATION – per document, only rows where the two reports differ
      side = 'Only in Vendor Balances' -> GL posting the ledger doesn't list
             (manual journals, asset capitalization, ORDERED/RECEIVED POs…)
      side = 'Only in Vendor Ledger'   -> document with no matching AP journal
             (memo without journal, unposted payment, wrong refType/refId…)
   ===================================================================== */
WITH l AS (
    SELECT vendor_id, doc_type, doc_id, MAX(reference) AS reference, MIN(doc_date) AS doc_date,
           MAX(status) AS status, SUM(balance_change) AS amount
    FROM vb_ledger_rows GROUP BY vendor_id, doc_type, doc_id
), g AS (
    SELECT vendor_id, doc_type, doc_id, MAX(reference) AS reference, MIN(journal_date) AS journal_date,
           string_agg(DISTINCT journal_no, ', ') AS journals,
           string_agg(DISTINCT ref_type,  ', ') AS ref_types,
           SUM(balance_change) AS amount
    FROM vb_gl_rows WHERE vendor_id IN (SELECT id FROM vb_target)
    GROUP BY vendor_id, doc_type, doc_id
)
SELECT t.code,
       COALESCE(l.doc_type, g.doc_type)   AS doc_type,
       COALESCE(l.reference, g.reference) AS reference,
       l.doc_date, g.journal_date, l.status, g.journals, g.ref_types,
       l.amount AS ledger_amount,
       g.amount AS vendor_balances_amount,
       COALESCE(g.amount, 0) - COALESCE(l.amount, 0) AS difference,
       CASE WHEN l.doc_id IS NULL THEN 'Only in Vendor Balances'
            WHEN g.doc_id IS NULL THEN 'Only in Vendor Ledger'
            ELSE 'Amount differs' END       AS side
FROM l
FULL JOIN g ON g.vendor_id = l.vendor_id AND g.doc_type = l.doc_type AND g.doc_id = l.doc_id
JOIN vb_target t ON t.id = COALESCE(l.vendor_id, g.vendor_id)
WHERE ABS(COALESCE(g.amount, 0) - COALESCE(l.amount, 0)) > 0.005
ORDER BY t.code, COALESCE(l.doc_date, g.journal_date);


/* =====================================================================
   7. UNASSIGNED AP lines – postings Vendor Balances could not attribute.
      If any belong to these vendors, the refType/refId/vendorId is missing.
   ===================================================================== */
SELECT journal_date, journal_no, ref_type, ref_id, account_code, debit, credit,
       balance_change, journal_memo
FROM vb_gl_rows
WHERE vendor_id IS NULL
ORDER BY journal_date;
