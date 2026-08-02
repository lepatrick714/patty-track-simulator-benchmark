"use client";
import dynamic from "next/dynamic";

// Canvas + requestAnimationFrame — disable SSR
const RideSim = dynamic(() => import("@/components/RideSim"), { ssr: false });

export default function Page() {
  return <RideSim />;
}
