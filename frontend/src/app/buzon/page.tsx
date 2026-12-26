"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

export default function BuzonRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/cuentas");
  }, [router]);

  return (
    <div className="py-20 flex flex-col items-center justify-center gap-3 text-stone-700">
      <Loader2 className="w-8 h-8 animate-spin text-[#4A1942]" />
      <p className="font-extrabold text-base">Abriendo Cuentas (Ingresos y Gastos)...</p>
    </div>
  );
}
