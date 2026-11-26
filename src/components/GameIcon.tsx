import { iconUrl } from "@/data";
import { cn } from "@/lib/utils";

interface GameIconProps {
  src: string | null | undefined;
  alt: string;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
}

const SIZE_CLASSES = {
  xs: "size-5",
  sm: "size-7",
  md: "size-9",
  lg: "size-11",
  xl: "size-14",
};

export function GameIcon({ src, alt, size = "md", className }: GameIconProps) {
  const url = iconUrl(src);
  if (!url) {
    const initials = alt
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? "")
      .join("");
    return (
      <div
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-md bg-secondary text-[10px] font-semibold text-muted-foreground select-none",
          SIZE_CLASSES[size],
          className
        )}
        title={alt}
      >
        {initials || "?"}
      </div>
    );
  }

  return (
    <img
      src={url}
      alt={alt}
      loading="lazy"
      decoding="async"
      className={cn("shrink-0 object-contain select-none", SIZE_CLASSES[size], className)}
    />
  );
}
