import { useState } from "react";
import { Check, Moon, Settings, Share2, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";

interface HeaderProps {
  theme: "dark" | "light";
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  onShare: () => Promise<boolean>;
  hasCustomSettings: boolean;
}

export function Header({
  theme,
  onToggleTheme,
  onOpenSettings,
  onShare,
  hasCustomSettings,
}: HeaderProps) {
  const [copied, setCopied] = useState(false);

  async function handleShareClick() {
    const ok = await onShare();
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  }

  return (
    <header className="sticky top-0 z-30 border-b border-border/80 bg-background/60 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-3 sm:px-6">
        <div className="min-w-0">
          <a
            href="https://mscalc.elvenide.com"
            className="truncate text-sm sm:text-base font-semibold tracking-tight block transition-all hover:scale-105"
          >
            Elvenide&rsquo;s{" "}
            <span className="text-primary">Main Sequence</span>{" "}
            Calculator
          </a>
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
            onClick={handleShareClick}
            aria-label={copied ? "Link copied!" : "Copy shareable link"}
            title={copied ? "Link copied!" : "Copy shareable link"}
          >
            {copied ? (
              <Check className="size-4 text-emerald-500" />
            ) : (
              <Share2 className="size-4" />
            )}
          </Button>
          <Button
            variant="outline"
            size="icon"
            onClick={onToggleTheme}
            aria-label={
              theme === "dark" ? "Switch to light theme" : "Switch to dark theme"
            }
            title={
              theme === "dark" ? "Switch to light theme" : "Switch to dark theme"
            }
          >
            {theme === "dark" ? (
              <Sun className="size-4" />
            ) : (
              <Moon className="size-4" />
            )}
          </Button>
        </div>
      </div>
    </header>
  );
}
