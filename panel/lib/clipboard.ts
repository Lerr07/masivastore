// Salin ke clipboard dengan fallback untuk origin non-secure (LAN http).
// Dipakai tombol "Salin alamat server" — di LAN, navigator.clipboard sering tidak tersedia.

export async function copyText(text: string): Promise<void> {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.cssText = "position:fixed;top:-1000px;opacity:0";
  document.body.appendChild(area);
  area.select();

  try {
    if (!document.execCommand("copy")) throw new Error("clipboard ditolak");
  } finally {
    area.remove();
  }
}
