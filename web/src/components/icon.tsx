import symbols from "@/lib/branding/material-symbols.json";

// Google Material Symbols (Apache 2.0); see public/material-symbols-LICENSE.txt.
export type IconName = keyof typeof symbols;

export function Icon({ name, size = 17 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d={symbols[name]} />
    </svg>
  );
}
