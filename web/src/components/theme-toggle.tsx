"use client";

import { appearance } from "@/lib/navigation";
import { Icon } from "./icon";
import { useWorkspace } from "./workspace";

export function ThemeToggle() {
  const { light, toggleTheme } = useWorkspace();
  const { label, icon } = light ? appearance.dark : appearance.light;
  return <button type="button" className="iconbtn" aria-label={label} title={label} onClick={toggleTheme}>
    <Icon name={icon} size={18} />
  </button>;
}
