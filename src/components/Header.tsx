import { Moon, Settings, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";

interface HeaderProps {
  theme: "dark" | "light";
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  hasCustomSettings: boolean;
}

export function Header({
  theme,
  onToggleTheme,
  onOpenSettings,
  hasCustomSettings,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-border/80 bg-background/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-3 sm:px-6">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 border border-primary/30">
            <span className="size-3 rounded-full bg-primary shadow-[0_0_12px_var(--primary)]" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-sm sm:text-base font-semibold tracking-tight">
              Main Sequence{" "}
              <span className="text-primary">Calculator</span>
            </h1>
            <p className="hidden sm:block text-[11px] text-muted-foreground leading-none mt-0.5">
              Production planner &amp; research requirements
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="icon"
            onClick={onOpenSettings}
            aria-label="Calculator settings"
            title="Calculator settings"
            className="relative"
          >
            <Settings className="size-4" />
            {hasCustomSettings && (
              <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-primary" />
            )}
          </Button>
          <Button
            variant="outline"
            size="icon"
            onClick={onToggleTheme}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
          >
            {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </Button>
        </div>
      </div>
    </header>
  );
}
