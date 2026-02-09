"use client";

import type { Availability } from "@/lib/types";

const config: Record<Availability, { label: string; dot: string; bg: string; text: string }> = {
  in_stock: {
    label: "In Stock",
    dot: "bg-emerald-500",
    bg: "bg-emerald-50",
    text: "text-emerald-700",
  },
  limited: {
    label: "Limited",
    dot: "bg-amber-500",
    bg: "bg-amber-50",
    text: "text-amber-700",
  },
  out_of_stock: {
    label: "Out of Stock",
    dot: "bg-red-500",
    bg: "bg-red-50",
    text: "text-red-700",
  },
};

export default function AvailabilityBadge({
  availability,
  size = "sm",
}: {
  availability: Availability | null;
  size?: "sm" | "xs";
}) {
  if (!availability) return null;

  const { label, dot, bg, text } = config[availability];

  return (
    <span
      className={`badge inline-flex items-center gap-1 rounded-full font-medium ${bg} ${text} ${
        size === "sm" ? "px-2.5 py-0.5 text-xs" : "px-2 py-0.5 text-[10px]"
      }`}
    >
      <span className={`inline-block w-1.5 h-1.5 rounded-full ${dot}`} />
      {label}
    </span>
  );
}
