import React, { createContext, useContext, useState } from "react";
import { useColorScheme } from "react-native";

export const MENTORA_LIGHT = {
  background: "#F0F7FF",
  surface: "#FFFFFF",
  surfaceVariant: "#E2EEFF",
  text: "#0F172A",
  textMuted: "#475569",
  primary: "#1E3A8A",
  secondary: "#2563EB",
  purple: "#7C3AED",
  cyan: "#06B6D4",
  border: "#DBEAFE",
  success: "#10B981",
  warning: "#F59E0B",
  error: "#EF4444",
};

export const MENTORA_DARK = {
  background: "#070B14",
  surface: "#0F172A",
  surfaceVariant: "#1E293B",
  text: "#F8FAFC",
  textMuted: "#94A3B8",
  primary: "#3B82F6",
  secondary: "#2563EB",
  purple: "#8B5CF6",
  cyan: "#22D3EE",
  border: "#1E293B",
  success: "#10B981",
  warning: "#F59E0B",
  error: "#EF4444",
};

export type MentoraPalette = typeof MENTORA_LIGHT;
type ThemeMode = "system" | "light" | "dark";

interface ThemeContextValue {
  mode: ThemeMode;
  isDark: boolean;
  colors: MentoraPalette;
  setMode: (m: ThemeMode) => void;
}

const MentoraThemeContext = createContext<ThemeContextValue>({
  mode: "system",
  isDark: false,
  colors: MENTORA_LIGHT,
  setMode: () => {},
});

export function MentoraThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [mode, setMode] = useState<ThemeMode>("system");
  const isDark = mode === "system" ? system === "dark" : mode === "dark";
  const colors = isDark ? MENTORA_DARK : MENTORA_LIGHT;

  return (
    <MentoraThemeContext.Provider value={{ mode, isDark, colors, setMode }}>
      {children}
    </MentoraThemeContext.Provider>
  );
}

export function useMentoraTheme() {
  return useContext(MentoraThemeContext);
}
