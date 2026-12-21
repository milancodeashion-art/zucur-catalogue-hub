import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

import { registerVisitorFn } from "@/lib/catalog.functions";

export interface VisitorRecord {
  id: string;
  name: string;
  phone: string;
  email: string | null;
}

const STORAGE_KEY = "zucur-mart-visitor";

interface VisitorContextValue {
  visitor: VisitorRecord | null;
  ready: boolean;
  register: (input: { name: string; phone: string; email?: string }) => Promise<void>;
}

const VisitorContext = createContext<VisitorContextValue | null>(null);

function readStored(): VisitorRecord | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as VisitorRecord;
    return parsed?.id && parsed?.name && parsed?.phone ? parsed : null;
  } catch {
    return null;
  }
}

export function VisitorProvider({ children }: { children: ReactNode }) {
  const [visitor, setVisitor] = useState<VisitorRecord | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const stored = readStored();
    setVisitor(stored);
    setReady(true);
    if (stored) {
      void registerVisitorFn({
        data: {
          name: stored.name,
          phone: stored.phone,
          visitorId: stored.id,
          ...(stored.email ? { email: stored.email } : {}),
        },
      }).catch(() => {});
    }
  }, []);

  const register = useCallback(
    async (input: { name: string; phone: string; email?: string }) => {
      const email = input.email?.trim() ? input.email.trim() : null;
      const id = await registerVisitorFn({
        data: {
          name: input.name.trim(),
          phone: input.phone.trim(),
          ...(email ? { email } : {}),
        },
      });
      const record: VisitorRecord = {
        id,
        name: input.name.trim(),
        phone: input.phone.trim(),
        email,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
      setVisitor(record);
    },
    [],
  );

  return (
    <VisitorContext.Provider value={{ visitor, ready, register }}>{children}</VisitorContext.Provider>
  );
}

export function useVisitor(): VisitorContextValue {
  const ctx = useContext(VisitorContext);
  if (!ctx) throw new Error("useVisitor must be used inside VisitorProvider");
  return ctx;
}
