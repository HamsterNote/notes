import { ThemeProvider } from "@hamster-note/components/theme"
import { createContext, useContext, type ReactNode } from "react"

type Mode = "light" | "dark"
const NotesThemeMode = createContext<Mode>("light")

export function NotesTheme({ mode, children }: { mode?: Mode | undefined; children: ReactNode }) {
  const inheritedMode = useContext(NotesThemeMode)
  const resolvedMode = mode ?? inheritedMode
  return (
    <NotesThemeMode.Provider value={resolvedMode}>
      <ThemeProvider mode={resolvedMode} accent="var(--hn-theme, #3b82f6)">{children}</ThemeProvider>
    </NotesThemeMode.Provider>
  )
}
