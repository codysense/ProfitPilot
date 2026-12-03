import React, { useState } from "react";
import { Link } from "react-router-dom";
import { MemoModal } from "./CreateMemoModal";
import { DataTable } from "../../components/DataTable";
import { Eye, Plus, RotateCcw, Search, X } from "lucide-react";
import StatusBadge from "../../components/StatusBadge";
import MemoDetailsModal from "./MemoDetailsModal";
import { useQuery } from "@tanstack/react-query";
import { memoApi } from "../../lib/api";
import ExportMenu from "../../components/ExportMenu";
import { useDebounce } from "../../utils/debounce";

const inputClass =
  "block w-full px-3 py-2 border border-gray-300 rounded-md bg-white focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm";

const emptyFilters = {
  search: "",
  type: "",
  module: "",
  category: "",
  status: "", // "" = everything except reversed (the page's original behaviour)
  partyType: "",
  journalLink: "",
  dateFrom: "",
  dateTo: "",
  minAmount: "",
  maxAmount: "",
};

type FilterKey = keyof typeof emptyFilters;

export const Memos = () => {
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState(emptyFilters);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedMemo, setSelectedMemo] = useState<any>(null);

  const setFilter = (key: FilterKey, value: string) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  };

  // Typed fields wait for the user to pause before querying.
  const debouncedSearch = useDebounce(filters.search, 400);
  const debouncedMin = useDebounce(filters.minAmount, 400);
  const debouncedMax = useDebounce(filters.maxAmount, 400);

  const activeFilters = {
    ...filters,
    search: debouncedSearch.trim(),
    minAmount: debouncedMin,
    maxAmount: debouncedMax,
  };
  const query = { ...activeFilters, page, pageSize: 20 };

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["memos", query],
    queryFn: () => memoApi.getMemos(query),
  });

  const memos = data?.data || [];
  const pagination = data?.pagination;
  const hasFilters = Object.entries(filters).some(
    ([key, value]) => value !== emptyFilters[key as FilterKey],
  );

  const handleReverse = (memoId: string) => {
    if (!window.confirm("Are you sure you want to reverse this memo?")) return;
    memoApi.reverseMemo(memoId).then(() => refetch());
  };

  const columns = [
    {
      key: "memoNo",
      header: "Memo No",
      cell: (memo: any) => <span className="font-medium text-gray-900">{memo.memoNo}</span>,
      width: "w-28",
    },
    {
      key: "date",
      header: "Date",
      cell: (memo: any) => (memo.date ? new Date(memo.date).toLocaleDateString() : "-"),
      width: "w-28",
    },
    {
      key: "module",
      header: "Module",
      cell: (memo: any) => <StatusBadge status={memo.module} />,
      width: "w-28",
    },
    {
      key: "memoType",
      header: "Type",
      cell: (memo: any) => (
        <span
          className={`px-2 py-1 rounded text-xs font-medium ${
            memo.memoType === "CREDIT" ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"
          }`}
        >
          {memo.memoType}
        </span>
      ),
      width: "w-24",
    },
    {
      key: "category",
      header: "Category",
      cell: (memo: any) =>
        memo.saleId
          ? "Sales Return"
          : memo.purchaseId
            ? "Purchase Return"
            : memo.customer
              ? "Customer Adjustment"
              : memo.vendor
                ? "Vendor Adjustment"
                : "General",
      width: "w-36",
    },
    {
      key: "party",
      header: "Customer / Vendor",
      cell: (memo: any) => {
        const party = memo.customer || memo.vendor;
        return party ? (
          <div>
            <div>{party.name}</div>
            <div className="text-xs text-gray-500">{party.code}</div>
          </div>
        ) : (
          "-"
        );
      },
      width: "w-44",
    },
    {
      key: "amount",
      header: "Amount",
      cell: (memo: any) =>
        `₦${Number(memo.amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      width: "w-32",
    },
    {
      key: "status",
      header: "Status",
      cell: (memo: any) => (
        <div className="space-y-1">
          <StatusBadge status={memo.status} />
          {memo.reversedFrom && (
            <div className="text-xs text-gray-500">Reverses {memo.reversedFrom.memoNo}</div>
          )}
          {memo.reversals?.length > 0 && (
            <div className="text-xs text-gray-500">
              Reversed by {memo.reversals.map((r: any) => r.memoNo).join(", ")}
            </div>
          )}
        </div>
      ),
      width: "w-36",
    },
    {
      key: "journal",
      header: "Journal",
      cell: (memo: any) =>
        memo.journal ? (
          <Link
            to={`/journal?search=${encodeURIComponent(memo.journal.journalNo)}&scope=all`}
            className="font-medium text-blue-600 hover:text-blue-900 hover:underline"
            title="Open this journal's lines"
          >
            {memo.journal.journalNo}
          </Link>
        ) : (
          <span className="rounded bg-yellow-100 px-2 py-0.5 text-xs font-medium text-yellow-800">
            Not linked
          </span>
        ),
      width: "w-28",
    },
    {
      key: "description",
      header: "Reason",
      cell: (memo: any) => <span className="whitespace-normal">{memo.description || "-"}</span>,
      width: "w-64",
    },
  ];

  const actions = (memo: any) => (
    <>
      <button
        onClick={() => setSelectedMemo(memo)}
        className="text-blue-600 hover:text-blue-900"
        title="View Memo"
      >
        <Eye className="h-4 w-4" />
      </button>
      {memo.category === "FINANCIAL" && memo.status !== "REVERSED" && !memo.isReversal && (
        <button
          className="text-red-600 hover:text-red-900 mx-2"
          title="Reverse Memo"
          onClick={() => handleReverse(memo.id)}
        >
          <RotateCcw className="h-4 w-4" />
        </button>
      )}
    </>
  );

  const select = (key: FilterKey, label: string, options: [string, string][]) => (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
      <select value={filters[key]} onChange={(e) => setFilter(key, e.target.value)} className={inputClass}>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Memos</h1>
          <p className="text-gray-600">Manage credit and debit memos</p>
        </div>

        <button
          onClick={() => setIsModalOpen(true)}
          className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md shadow-sm text-white bg-blue-600 hover:bg-blue-700"
        >
          <Plus className="h-4 w-4 mr-2" />
          New Memo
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
                placeholder="Memo no, journal no, PO/SO no, vendor/customer, reason… (comma-separate several)"
                className={`${inputClass} pl-9`}
              />
            </div>
          </div>

          {select("type", "Type", [["", "All Types"], ["CREDIT", "Credit"], ["DEBIT", "Debit"]])}
          {select("module", "Module", [["", "All Modules"], ["SALES", "Sales"], ["PURCHASES", "Purchases"]])}
          {select("category", "Category", [
            ["", "All Categories"],
            ["FINANCIAL", "Financial"],
            ["SALES_RETURN", "Sales Return"],
            ["PURCHASE_RETURN", "Purchase Return"],
          ])}
          {select("status", "Status", [
            ["", "All except reversed"],
            ["ALL", "All (incl. reversed)"],
            ["OPEN", "Open"],
            ["CLOSED", "Closed"],
            ["CANCELLED", "Cancelled"],
            ["REVERSED", "Reversed"],
          ])}
          {select("partyType", "Party Type", [["", "All"], ["CUSTOMER", "Customer"], ["VENDOR", "Vendor"]])}
          {select("journalLink", "Journal Link", [
            ["", "Any"],
            ["linked", "Linked to a journal"],
            ["unlinked", "Not linked"],
          ])}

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

          <div className="grid grid-cols-2 gap-2 sm:col-span-2 lg:col-span-1">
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
          <span>{pagination ? `${pagination.total.toLocaleString()} matching memo(s)` : ""}</span>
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
        data={memos}
        columns={columns}
        loading={isLoading}
        pagination={pagination}
        onPageChange={setPage}
        actions={actions}
        exportMenu={<ExportMenu module="memos" filters={activeFilters} matchingRows={pagination?.total} />}
      />

      {/* Modal */}
      {isModalOpen && (
        <MemoModal
          onClose={() => setIsModalOpen(false)}
          onSuccess={() => {
            setIsModalOpen(false);
            refetch();
          }}
        />
      )}

      {selectedMemo && (
        <MemoDetailsModal memo={selectedMemo} onClose={() => setSelectedMemo(null)} />
      )}
    </div>
  );
};
