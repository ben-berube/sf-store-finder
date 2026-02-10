"use client";

import { FLAVORS, NEUTRAL_THEME, type FlavorTheme } from "@/lib/flavors";

export default function FlavorPicker({
  current,
  onSelect,
}: {
  current: FlavorTheme;
  onSelect: (f: FlavorTheme) => void;
}) {
  const isAll = current.id === "all";

  return (
    <div className="flex gap-2 overflow-x-auto no-scrollbar py-1 px-0.5">
      {/* "All" button */}
      <button
        onClick={() => onSelect(NEUTRAL_THEME)}
        className="shrink-0 flex flex-col items-center gap-1 group"
      >
        <div className="relative">
          <div
            className={`w-9 h-9 rounded-full flex items-center justify-center
              transition-all duration-300 border-2 ${
                isAll
                  ? "scale-110 shadow-lg border-indigo-500 bg-indigo-500"
                  : "scale-100 opacity-55 group-hover:opacity-80 border-gray-300 bg-white"
              }`}
          >
            <svg
              className={`w-4 h-4 transition-colors ${isAll ? "text-white" : "text-gray-400"}`}
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={2.5}
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z"
              />
            </svg>
          </div>
          {isAll && (
            <div className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-indigo-500" />
          )}
        </div>
        <span
          className={`text-[10px] font-semibold whitespace-nowrap transition-colors duration-300 ${
            isAll ? "text-gray-900" : "text-gray-400"
          }`}
        >
          All
        </span>
      </button>

      {/* Divider */}
      <div className="shrink-0 w-px bg-gray-200 my-1 mx-0.5" />

      {/* Flavor pucks */}
      {FLAVORS.map((f) => {
        const active = current.id === f.id;
        return (
          <button
            key={f.id}
            onClick={() => onSelect(active ? NEUTRAL_THEME : f)}
            className="shrink-0 flex flex-col items-center gap-1 group"
          >
            <div className="relative">
              <div
                className={`w-9 h-9 rounded-full flex items-center justify-center
                  transition-all duration-300 ${
                    active
                      ? "scale-[1.2] shadow-xl ring-[3px] ring-white"
                      : "scale-100 opacity-50 group-hover:opacity-75 group-active:scale-95"
                  }`}
                style={{ backgroundColor: f.color }}
              >
                <span className="text-white text-[10px] font-black tracking-wider">
                  Z
                </span>
              </div>
              {/* Active glow ring */}
              {active && (
                <div
                  className="absolute inset-0 rounded-full animate-ping opacity-20"
                  style={{ backgroundColor: f.color }}
                />
              )}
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
