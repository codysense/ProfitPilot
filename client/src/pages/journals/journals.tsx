import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { Plus, Search, X } from "lucide-react";
import { journalApi, managementApi, reportsApi } from "../../lib/api";
import { DataTable } from "../../components/DataTable";
import CreateJournalModal from "./createJournalModal";
import DetailJournalModal from "./DetailJournalModal";
import ExportMenu from "../../components/ExportMenu";
import { ChartAccountSelect } from "../../components/ChartAccountSelect";
import { RefTypeSelect } from "../../components/RefTypeSelect";
import { useDebounce } from "../../utils/debounce";

const inputClass =
  "block w-full px-3 py-2 border border-gray-300 rounded-md bg-white focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm";

const money = (value: number) =>
  `₦${Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const emptyFilters = {
  search: "",
  scope: "manual",
  dateFrom: "",
  dateTo: "",
  accountId: "",
  refType: "",
  minAmount: "",
  maxAmount: "",
};

export const Journals = () => {
  const [searchParams] = useSearchParams();
  const [page, setPage] = useState(1);
  // A link such as /journal?search=J000116&scope=all opens the page pre-filtered.
  const [filters, setFilters] = useState(() => ({
    ...emptyFilters,
    search: searchParams.get("search") ?? "",
    scope: searchParams.get("scope") ?? (searchParams.get("search") ? "all" : "manual"),
  }));
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedJournal, setSelectedJournal] = useState<any>(null);

  const setFilter = (key: keyof typeof emptyFilters, value: string) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  };

  // Typed fields wait for the user to pause before querying.
  const debouncedSearch = useDebounce(filters.search, 400);
  const debouncedMin = useDebounce(filters.minAmount, 400);
  const debouncedMax = useDebounce(filters.maxAmount, 400);

  const activeFilters = {
    scope: filters.scope,
    search: debouncedSearch.trim(),
    dateFrom: filters.dateFrom,
    dateTo: filters.dateTo,
    accountId: filters.accountId,
    refType: filters.refType,
    minAmount: debouncedMin,
    maxAmount: debouncedMax,
  };
  const query = { ...activeFilters, page, pageSize: 20 };

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["journals", query],
    queryFn: () => journalApi.getJournal(query),
  });

  const { data: accounts } = useQuery({
    queryKey: ["chart-of-accounts"],
    queryFn: () => managementApi.getChartOfAccounts(),
  });

  const { data: refTypesData } = useQuery({
    queryKey: ["journal-ref-types"],
    queryFn: () => reportsApi.getJournalRefTypes(),
  });

  const journals = data?.data || [];
  const pagination = data?.pagination;
  const hasFilters = Object.entries(filters).some(
    ([key, value]) => value !== (emptyFilters as Record<string, string>)[key],
  );

  // Show every line of one journal (all sources).
  const openJournal = (journalNo: string) => {
    setFilters({ ...emptyFilters, search: journalNo, scope: "all" });
    setPage(1);
  };

  const columns = [
    {
      key: "journalNo",
      header: "Journal No",
      cell: (line: any) =>
        line.journalNo ? (
          <button
            type="button"
            onClick={() => openJournal(line.journalNo)}
            className="font-medium text-blue-600 hover:text-blue-900 hover:underline"
            title="Show all lines of this journal"
          >
            {line.journalNo}
          </button>
        ) : (
          "-"
        ),
      width: "w-28",
    },
    {
      key: "date",
      header: "Date",
      cell: (line: any) => (line.date ? new Date(line.date).toLocaleDateString() : "-"),
      width: "w-28",
    },
    {
      key: "account",
      header: "Account",
      cell: (line: any) =>
        line.accountCode ? `${line.accountCode} · ${line.accountName}` : line.accountName || "-",
      width: "w-56",
    },
    {
      key: "refType",
      header: "Ref Type",
      cell: (line: any) => line.refType || "-",
      width: "w-40",
    },
    {
      key: "note",
      header: "Narration",
      cell: (line: any) => <span className="whitespace-normal">{line.note || "-"}</span>,
      width: "w-64",
    },
    {
      key: "vendor",
      header: "Vendor",
      cell: (line: any) => line.vendorName || "-",
      width: "w-40",
    },
    {
      key: "debit",
      header: "Debit",
      cell: (line: any) => (line.debit ? money(line.debit) : "-"),
      width: "w-32",
    },
    {
      key: "credit",
      header: "Credit",
      cell: (line: any) => (line.credit ? money(line.credit) : "-"),
      width: "w-32",
    },
    {
      key: "postedBy",
      header: "Posted By",
      cell: (line: any) => (
        <div>
          <div>{line.postedBy || "-"}</div>
          {line.postedAt && (
            <div className="text-xs text-gray-500">{new Date(line.postedAt).toLocaleString()}</div>
          )}
        </div>
      ),
      width: "w-44",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Journals</h1>
          <p className="text-gray-600">Manage and look up general journal entries</p>
        </div>

        <button
          onClick={() => setIsModalOpen(true)}
          className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md shadow-sm text-white bg-blue-600 hover:bg-blue-700"
        >
          <Plus className="h-4 w-4 mr-2" />
          New Journal
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white p-4 rounded-lg shadow space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">Search</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={filters.search}
                onChange={(e) => setFilter("search", e.target.value)}
                placeholder="Journal no, narration, ref type/ID, account… (comma-separate several)"
                className={`${inputClass} pl-9`}
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Source</label>
            <select
              value={filters.scope}
              onChange={(e) => setFilter("scope", e.target.value)}
              className={inputClass}
            >
              <option value="manual">Manual journals only</option>
              <option value="all">All journals (system postings too)</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Ref Type</label>
            <RefTypeSelect
              refTypes={refTypesData?.refTypes || []}
              value={filters.refType}
              onChange={(value) => setFilter("refType", value || "")}
              placeholder="Any ref type"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Date From</label>
            <input
              type="date"
              value={filters.dateFrom}
              onChange={(e) => setFilter("dateFrom", e.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Date To</label>
            <input
              type="date"
              value={filters.dateTo}
              onChange={(e) => setFilter("dateTo", e.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Account</label>
            <ChartAccountSelect
              accounts={accounts?.accounts || []}
              value={filters.accountId}
              onChange={(value) => setFilter("accountId", value || "")}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Min Amount</label>
              <input
                type="number"
                min="0"
                value={filters.minAmount}
                onChange={(e) => setFilter("minAmount", e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Max Amount</label>
              <input
                type="number"
                min="0"
                value={filters.maxAmount}
                onChange={(e) => setFilter("maxAmount", e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-gray-600">
          <span>
            {pagination ? `${pagination.total.toLocaleString()} matching line(s)` : ""}
            {filters.scope === "manual" && " · showing manual journals only"}
          </span>
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setFilters(emptyFilters);
                setPage(1);
              }}
              className="inline-flex items-center text-blue-600 hover:text-blue-900"
            >
              <X className="mr-1 h-4 w-4" />
              Clear filters
            </button>
          )}
        </div>
      </div>

      {/* DataTable */}
      <DataTable
        data={journals}
        columns={columns}
        loading={isLoading}
        pagination={pagination}
        onPageChange={setPage}
        exportMenu={
          <ExportMenu module="journals" filters={activeFilters} matchingRows={pagination?.total} />
        }
      />

      {/* Create Modal */}
      {isModalOpen && (
        <CreateJournalModal
          onClose={() => setIsModalOpen(false)}
          onSuccess={() => {
            setIsModalOpen(false);
            refetch();
          }}
        />
      )}

      {/* Detail Modal */}
      {selectedJournal && (
        <DetailJournalModal
          journal={selectedJournal}
          onClose={() => setSelectedJournal(null)}
        />
      )}
    </div>
  );
};
