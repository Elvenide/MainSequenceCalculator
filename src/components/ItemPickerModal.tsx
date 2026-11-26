import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { GameIcon } from "@/components/GameIcon";
import { gameData, selectableItems } from "@/data";
import { cn } from "@/lib/utils";

interface ItemPickerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedItemId: string;
  onSelect: (itemId: string) => void;
}

export function ItemPickerModal({
  open,
  onOpenChange,
  selectedItemId,
  onSelect,
}: ItemPickerModalProps) {
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("All");

  const categories = useMemo(
    () => ["All", ...gameData.itemCategories.map((c) => c.name)],
    []
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return selectableItems.filter((item) => {
      if (activeCategory !== "All" && item.category !== activeCategory) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.category.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [search, activeCategory]);

  function handlePick(itemId: string) {
    onSelect(itemId);
    onOpenChange(false);
    setSearch("");
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl p-4 sm:p-5 overflow-hidden">
        <DialogHeader>
          <DialogTitle>Select Target Item</DialogTitle>
          <DialogDescription>
            Choose an item from Main Sequence to calculate its full production chain.
          </DialogDescription>
        </DialogHeader>

        {/* Search */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search items..."
            className="pl-9"
            autoFocus
          />
        </div>

        {/* Category Filter Pills */}
        <div className="flex flex-wrap gap-1.5">
          {categories.map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer border",
                  active
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-secondary/60 text-muted-foreground border-border/60 hover:bg-secondary hover:text-foreground"
                )}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Responsive Icon Grid */}
        <div className="overflow-y-auto pr-1 -mr-1 min-h-[260px] max-h-[55dvh]">
          {filteredItems.length === 0 ? (
            <div className="flex h-44 items-center justify-center text-sm text-muted-foreground">
              No items match &ldquo;{search}&rdquo;.
            </div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2">
              {filteredItems.map((item) => {
                const isSelected = item.id === selectedItemId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handlePick(item.id)}
                    className={cn(
                      "group flex flex-col items-center justify-start gap-1.5 rounded-lg border p-2.5 text-center transition-all cursor-pointer",
                      isSelected
                        ? "border-primary bg-primary/15 ring-1 ring-primary/60"
                        : "border-border/70 bg-background/60 hover:border-primary/50 hover:bg-secondary/70"
                    )}
                  >
                    <GameIcon
                      src={item.icon}
                      alt={item.name}
                      size="lg"
                      className="transition-transform group-hover:scale-105"
                    />
                    <span className="line-clamp-2 text-[11px] sm:text-xs font-medium leading-tight text-foreground">
                      {item.name}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
