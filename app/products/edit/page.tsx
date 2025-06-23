"use client"
import { useSearchParams } from "next/navigation";
import EditProduct from "@/components/EditProduct";
import ProtectedRoute from "@/components/ProtectedRoute";

const addProductpage = () => {
  const searchParams = useSearchParams();
  const productId = searchParams.get("psku") || ""; // psku is actually a product ID
  return (
    <ProtectedRoute module='products' action="edit">
      <EditProduct sku={productId}></EditProduct>
    </ProtectedRoute>
  )
}
export default addProductpage