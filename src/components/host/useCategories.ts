"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/client/api";
import type { CategorySummary } from "@/content/types";

export function useCategories(sessionId: string, refreshKey: unknown = 0) {
  const [categories, setCategories] = useState<CategorySummary[] | null>(null);
  const [minQuestions, setMin] = useState(6);
  const load = useCallback(async () => {
    try {
      const res = await api<{ categories: CategorySummary[]; minQuestions: number }>(`/api/sessions/${sessionId}/categories`, { sessionId });
      setCategories(res.categories);
      setMin(res.minQuestions);
    } catch {
      setCategories([]);
    }
  }, [sessionId]);
  useEffect(() => {
    let alive = true;
    api<{ categories: CategorySummary[]; minQuestions: number }>(`/api/sessions/${sessionId}/categories`, { sessionId })
      .then((res) => {
        if (!alive) return;
        setCategories(res.categories);
        setMin(res.minQuestions);
      })
      .catch(() => alive && setCategories([]));
    return () => {
      alive = false;
    };
  }, [sessionId, refreshKey]);
  return { categories, minQuestions, reload: load };
}
