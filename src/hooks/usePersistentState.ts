import { useCallback, useState } from "react";
import { readStored, writeStored } from "@/lib/storage";

/** `useState` that survives reloads. Only used in client-rendered components. */
export function usePersistentState<T>(key: string, initial: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => readStored(key, initial));

  const set = useCallback(
    (next: T) => {
      setValue(next);
      writeStored(key, next);
    },
    [key]
  );

  return [value, set];
}
