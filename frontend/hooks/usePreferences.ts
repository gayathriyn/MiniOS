"use client";

import { useCallback, useEffect, useState } from "react";

import {
  DEFAULT_PREFERENCES,
  loadPreferences,
  resetPreferences,
  savePreferences,
  type Preferences,
} from "@/lib/preferences";

export function usePreferences() {
  const [preferences, setPreferences] = useState<Preferences>(DEFAULT_PREFERENCES);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setPreferences(loadPreferences());
    setLoaded(true);
  }, []);

  const updatePreferences = useCallback((patch: Partial<Preferences>) => {
    setPreferences((current) => {
      const next = { ...current, ...patch };
      savePreferences(next);
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    resetPreferences();
    setPreferences(DEFAULT_PREFERENCES);
  }, []);

  return { preferences, updatePreferences, reset, loaded };
}
