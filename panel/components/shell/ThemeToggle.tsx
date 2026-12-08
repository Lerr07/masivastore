"use client";

import { useEffect, useState } from "react";
import { Icon } from "./Icon";

export function ThemeToggle() {
  const [dark, setDark] = useState(false);

  // Kelas .dark dipasang skrip inline di <head> sebelum paint, jadi tidak ada kedip.
  useEffect(() => setDark(document.body.classList.contains("dark")), []);

  const toggle = () => {
    const next = !document.body.classList.contains("dark");
    document.body.classList.toggle("dark", next);
    document.documentElement.style.colorScheme = next ? "dark" : "light";
    localStorage.setItem("mcm-dark", next ? "1" : "0");
    setDark(next);
  };

  return (
    <button
      type="button"
      className="iconbtn"
      onClick={toggle}
      aria-pressed={dark}
      title="Mode gelap / terang"
      aria-label="Ganti tema"
    >
      <Icon name="moon" />
    </button>
  );
}
