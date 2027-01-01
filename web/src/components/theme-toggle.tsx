"use client";

import { appearance } from "@/lib/navigation";
import { Icon } from "./icon";
import { useTheme } from "./preferences";

export function ThemeToggle() {
  const { light, toggle } = useTheme();
  const { label, icon } = light ? appearance.dark : appearance.light;
  return <button type="button" className="iconbtn" aria-label={label} title={label} onClick={toggle}>
    <Icon name={icon} size={18} />
  </button>;
}
