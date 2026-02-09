"use client";

import { FLAVORS, type FlavorTheme } from "@/lib/flavors";

export default function FlavorPicker({
  current,
  onSelect,
}: {
  current: FlavorTheme;
  onSelect: (f: FlavorTheme) => void;
}) {
  return (
    <div className="flex gap-3 overflow-x-auto no-scrollbar py-1 px-0.5">
      {FLAVORS.map((f) => {
        const active = current.id === f.id;
        return (
          <button
            key={f.id}
            onClick={() => onSelect(f)}
            className="shrink-0 flex flex-col items-center gap-1 group"
          >
            {/* Puck — inspired by the circular Zyn can */}
            <div className="relative">
              <div
                className={`w-9 h-9 rounded-full flex items-center justify-center
                  transition-all duration-300 ${
                    active
                      ? "scale-110 shadow-lg ring-2 ring-white"
                      : "scale-100 opacity-55 group-hover:opacity-80"
                  }`}
                style={{ backgroundColor: f.color }}
              >
                <span className="text-white text-[10px] font-black tracking-wider">
                  Z
                </span>
              </div>
              {active && (
                <div
                  className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: f.color }}
                />
              )}
            </div>
            <span
              className={`text-[10px] font-semibold whitespace-nowrap transition-colors duration-300 ${
                active ? "text-gray-900" : "text-gray-400"
              }`}
            >
              {f.name}
            </span>
          </button>
        );
      })}
    </div>
  );
}
