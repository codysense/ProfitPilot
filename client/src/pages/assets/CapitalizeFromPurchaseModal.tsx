import React, { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { X, Package } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { assetsApi, inventoryApi } from "../../lib/api";
import toast from "react-hot-toast";

const formSchema = z.object({
  purchaseOrderId: z.string().min(1, "Purchase order is required"),
  lines: z.array(z.object({
    purchaseLineId: z.string(),
    quantity: z.number().int().min(0),
    name: z.string(),
    categoryId: z.string(),
    locationId: z.string().optional(),
    serialNumbersText: z.string().optional(),
  })),
}).superRefine((data, context) => {
  data.lines.forEach((line, index) => {
    if (line.quantity > 0 && !line.name.trim()) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["lines", index, "name"], message: "Asset name is required" });
    }
    if (line.quantity > 0 && !line.categoryId) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["lines", index, "categoryId"], message: "Category is required" });
    }
  });
});
type FormData = z.infer<typeof formSchema>;

interface Props { onClose: () => void; onSuccess: () => void; }

const CapitalizeFromPurchaseModal = ({ onClose, onSuccess }: Props) => {
  const { register, handleSubmit, watch, setValue, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: { purchaseOrderId: "", lines: [] },
  });
  const selectedPurchaseId = watch("purchaseOrderId");
  const formLines = watch("lines") || [];
  const { data: purchaseOrders } = useQuery({
    queryKey: ["purchase-orders-for-capitalization"],
    queryFn: () => assetsApi.getPurchaseOrdersForCapitalization(),
  });
  const { data: categories } = useQuery({
    queryKey: ["asset-categories-for-capitalize"],
    queryFn: () => assetsApi.getAssetCategories(),
  });
  const { data: locations } = useQuery({
    queryKey: ["locations-for-capitalize"],
    queryFn: () => inventoryApi.getLocations({ limit: 100 }),
  });
  const selectedPurchase = purchaseOrders?.purchases?.find((po: any) => po.id === selectedPurchaseId);

  useEffect(() => {
    if (!selectedPurchase) {
      setValue("lines", []);
      return;
    }
    setValue("lines", selectedPurchase.purchaseLines.map((line: any) => ({
      purchaseLineId: line.id,
      quantity: 0,
      name: line.assetName || line.description || "",
      categoryId: "",
      locationId: "",
      serialNumbersText: "",
    })));
  }, [selectedPurchaseId, purchaseOrders, setValue]);

  const totalToCapitalize = selectedPurchase?.purchaseLines?.reduce((sum: number, line: any, index: number) => {
    const qty = Number(formLines[index]?.quantity || 0);
    return sum + qty * Number(line.unitPrice);
  }, 0) || 0;

  const onSubmit = async (data: FormData) => {
    const lines = data.lines.filter((line) => line.quantity > 0).map((line) => ({
      purchaseLineId: line.purchaseLineId,
      quantity: line.quantity,
      name: line.name,
      categoryId: line.categoryId,
      locationId: line.locationId || undefined,
      serialNumbers: line.serialNumbersText?.split(/[,\n]/).map((serial) => serial.trim()).filter(Boolean),
    }));
    if (!lines.length) {
      toast.error("Enter a quantity for at least one purchase line");
      return;
    }
    try {
      await assetsApi.capitalizeFromPurchase({ purchaseOrderId: data.purchaseOrderId, lines });
      toast.success("Assets capitalized successfully");
      onSuccess();
    } catch (error) {
      console.error("Capitalize from purchase error:", error);
      toast.error("Failed to capitalize assets from purchase order");
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto">
      <div className="flex min-h-screen items-center justify-center px-4 py-8">
        <div className="fixed inset-0 bg-gray-500 bg-opacity-75" onClick={onClose} />
        <div className="relative inline-block w-full max-w-4xl rounded-lg bg-white p-6 text-left shadow-xl">
          <div className="mb-5 flex items-center justify-between">
            <h3 className="text-lg font-medium text-gray-900">Capitalize Assets from Purchase Order</h3>
            <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X className="h-6 w-6" /></button>
          </div>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-gray-700">Purchase Order *</label>
              <select {...register("purchaseOrderId")} className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2">
                <option value="">Select purchase order</option>
                {purchaseOrders?.purchases?.map((po: any) => <option key={po.id} value={po.id}>{po.orderNo} - {po.vendor.name} (₦{Number(po.totalAmount).toLocaleString()})</option>)}
              </select>
              {errors.purchaseOrderId && <p className="mt-1 text-sm text-red-600">{errors.purchaseOrderId.message}</p>}
            </div>

            {selectedPurchase && <>
              <div className="rounded-lg bg-blue-50 p-4 text-sm">
                <div className="mb-2 flex items-center font-medium text-blue-900"><Package className="mr-2 h-5 w-5" />{selectedPurchase.orderNo} · {selectedPurchase.vendor.name}</div>
                <div className="text-blue-800">Order date: {new Date(selectedPurchase.orderDate).toLocaleDateString()} · PO total: ₦{Number(selectedPurchase.totalAmount).toLocaleString()}</div>
              </div>
              <div>
                <h4 className="mb-3 font-medium text-gray-900">Purchase lines</h4>
                <div className="space-y-4">
                  {selectedPurchase.purchaseLines.map((line: any, index: number) => {
                    const alreadyCapitalized = line.assets?.length || 0;
                    const remaining = Math.max(0, Number(line.qty) - alreadyCapitalized);
                    const lineForm = formLines[index];
                    return <div key={line.id} className="rounded-lg border bg-gray-50 p-4">
                      <div className="mb-3 flex flex-wrap justify-between gap-2 text-sm">
                        <div><div className="font-medium text-gray-900">{line.assetName || line.description || "Asset"}</div><div className="text-gray-600">₦{Number(line.unitPrice).toLocaleString()} per unit · line total ₦{Number(line.lineTotal).toLocaleString()}</div></div>
                        <div className="text-gray-700">Ordered {Number(line.qty)} · Capitalized {alreadyCapitalized} · Remaining {remaining}</div>
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div>
                          <label className="block text-sm font-medium text-gray-700">Quantity to capitalize</label>
                          <input type="number" min="0" max={remaining} step="1" {...register(`lines.${index}.quantity`, { valueAsNumber: true })} className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2" />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700">Asset name *</label>
                          <input {...register(`lines.${index}.name`)} className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2" />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700">Category *</label>
                          <select {...register(`lines.${index}.categoryId`)} className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2">
                            <option value="">Select category</option>
                            {categories?.categories?.map((category: any) => <option key={category.id} value={category.id}>{category.code} - {category.name}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700">Location</label>
                          <select {...register(`lines.${index}.locationId`)} className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2">
                            <option value="">Select location</option>
                            {locations?.locations?.map((location: any) => <option key={location.id} value={location.id}>{location.code} - {location.name}</option>)}
                          </select>
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-sm font-medium text-gray-700">Serial numbers (optional, one per unit)</label>
                          <textarea {...register(`lines.${index}.serialNumbersText`)} rows={2} placeholder="Separate serial numbers with commas or new lines" className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2" />
                          {lineForm?.serialNumbersText && lineForm.serialNumbersText.split(/[,\n]/).filter((value) => value.trim()).length !== Number(lineForm.quantity || 0) && <p className="mt-1 text-xs text-amber-700">Provide one serial number per selected unit, or clear this field.</p>}
                        </div>
                      </div>
                    </div>;
                  })}
                </div>
              </div>
              <div className="rounded-md bg-gray-100 p-3 text-right text-sm font-medium">Estimated capitalization: ₦{totalToCapitalize.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
            </>}
            <div className="flex justify-end gap-3 border-t pt-4">
              <button type="button" onClick={onClose} className="rounded-md border px-4 py-2 text-sm text-gray-700">Cancel</button>
              <button type="submit" disabled={isSubmitting || !selectedPurchaseId || totalToCapitalize <= 0} className="rounded-md bg-green-600 px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50">{isSubmitting ? "Capitalizing..." : "Capitalize Assets"}</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
export default CapitalizeFromPurchaseModal;
