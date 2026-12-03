import { memoCategory as MemoCategory, MemoModule, MemoStatus, MemoType, Prisma } from "@prisma/client";

/**
 * Shared filter builders for the Journal and Memo list screens (and their exports),
 * so the on-screen list and the exported file always use the same rules.
 */

type Query = Record<string, unknown>;

const str = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** Comma-separated search: "J000116, J000119" matches either reference. */
export function searchTokens(value: unknown): string[] {
  return str(value)
    .slice(0, 500)
    .split(",")
    .map((token) => token.trim())
    .filter(Boolean)
    .slice(0, 50);
}

function utcDay(value: string, offsetDays = 0): Date | undefined {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + offsetDays),
  );
}

/** Half-open [dateFrom 00:00, dateTo+1 00:00) range; `date` is the legacy single-day filter. */
export function dateRangeFilter(query: Query): Prisma.DateTimeFilter | undefined {
  const single = str(query.date);
  const from = utcDay(str(query.dateFrom) || single);
  const to = utcDay(str(query.dateTo) || single, 1);
  if (!from && !to) return undefined;
  return { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) };
}

function amountRange(query: Query): Prisma.DecimalFilter | undefined {
  const min = str(query.minAmount) ? Number(query.minAmount) : NaN;
  const max = str(query.maxAmount) ? Number(query.maxAmount) : NaN;
  const filter: Prisma.DecimalFilter = {};
  if (Number.isFinite(min)) filter.gte = min;
  if (Number.isFinite(max)) filter.lte = max;
  return Object.keys(filter).length ? filter : undefined;
}

const contains = (token: string) => ({ contains: token, mode: "insensitive" as const });

/**
 * Journal lines. Query params:
 *   scope=manual|all, search (comma list), dateFrom, dateTo, date, accountId,
 *   refType, minAmount, maxAmount (matches the debit or credit side)
 */
export function buildJournalLineWhere(query: Query): Prisma.JournalLineWhereInput {
  const and: Prisma.JournalLineWhereInput[] = [];

  // "manual" keeps the screen's original behaviour: only journals posted from the Journal module.
  if (str(query.scope) !== "all") {
    and.push({ refType: { contains: "JOURNAL" }, refId: { contains: "Journal Posting" } });
  }

  const dates = dateRangeFilter(query);
  if (dates) and.push({ journal: { date: dates } });

  if (str(query.accountId)) and.push({ accountId: str(query.accountId) });
  if (str(query.refType)) and.push({ refType: str(query.refType) });

  const amount = amountRange(query);
  if (amount) and.push({ OR: [{ debit: amount }, { credit: amount }] });

  const tokens = searchTokens(query.search);
  if (tokens.length) {
    and.push({
      OR: tokens.flatMap((token) => [
        { journal: { journalNo: contains(token) } },
        { journal: { memo: contains(token) } },
        { refType: contains(token) },
        { refId: contains(token) },
        { account: { code: contains(token) } },
        { account: { name: contains(token) } },
      ]),
    });
  }

  return and.length ? { AND: and } : {};
}

const enumValue = <T extends string>(values: Record<string, T>, value: unknown): T | undefined =>
  Object.values(values).includes(value as T) ? (value as T) : undefined;

/**
 * Memos. Query params:
 *   search (comma list), type, module, category, status ("" = all but REVERSED, "ALL" = everything),
 *   partyType=CUSTOMER|VENDOR, journalLink=linked|unlinked, dateFrom, dateTo, date, minAmount, maxAmount
 */
export function buildMemoWhere(query: Query): Prisma.MemoWhereInput {
  const and: Prisma.MemoWhereInput[] = [];

  const memoType = enumValue(MemoType, query.type);
  if (memoType) and.push({ memoType });
  const module = enumValue(MemoModule, query.module ?? query.moduleType);
  if (module) and.push({ module });
  const category = enumValue(MemoCategory, query.category);
  if (category) and.push({ category });

  const status = str(query.status);
  const memoStatus = enumValue(MemoStatus, status);
  if (memoStatus) and.push({ status: memoStatus });
  else if (status !== "ALL") and.push({ status: { not: MemoStatus.REVERSED } });

  if (str(query.partyType) === "CUSTOMER") and.push({ customerId: { not: null } });
  if (str(query.partyType) === "VENDOR") and.push({ vendorId: { not: null } });

  if (str(query.journalLink) === "linked") and.push({ journalId: { not: null } });
  if (str(query.journalLink) === "unlinked") and.push({ journalId: null });

  const dates = dateRangeFilter(query);
  if (dates) and.push({ date: dates });

  const amount = amountRange(query);
  if (amount) and.push({ amount });

  const tokens = searchTokens(query.search);
  if (tokens.length) {
    and.push({
      OR: tokens.flatMap((token) => [
        { memoNo: contains(token) },
        { description: contains(token) },
        { vendor: { name: contains(token) } },
        { vendor: { code: contains(token) } },
        { customer: { name: contains(token) } },
        { customer: { code: contains(token) } },
        { journal: { journalNo: contains(token) } },
        { purchase: { orderNo: contains(token) } },
        { sale: { orderNo: contains(token) } },
      ]),
    });
  }

  return and.length ? { AND: and } : {};
}

export function pageParams(query: Query, defaultSize = 20) {
  const page = Math.max(1, Math.floor(Number(query.page)) || 1);
  const size = Math.min(200, Math.max(1, Math.floor(Number(query.pageSize ?? query.limit)) || defaultSize));
  return { page, pageSize: size, skip: (page - 1) * size };
}
