"use client";

// Satu dialog untuk aksi destruktif. Dua window.confirm berantai dulu membuat
// tombol "Batal" pada dialog kedua berarti "hapus" — label harus menyebut
// akibatnya, bukan peran dialognya.

import { useEffect, useRef } from "react";

export type DialogChoice = "leave" | "purge";

export function DeleteServerDialog({
  name,
  slug,
  onClose,
  onChoose,
}: {
  name: string;
  slug: string;
  onClose: () => void;
  onChoose: (choice: DialogChoice) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const canPurge = slug.length > 0;

  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      className="dlg"
      aria-labelledby="dlg-del-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={onClose}
    >
      <div className="dlg-body">
        <h2 className="dlg-title" id="dlg-del-title">
          {canPurge ? (
            <>
              Hapus <span className="dlg-name">{name}</span> dari daftar, atau hapus total dari mesin?
            </>
          ) : (
            <>
              Lepas <span className="dlg-name">{name}</span> dari daftar?
            </>
          )}
        </h2>
        <p>
          {canPurge
            ? "Lepas dari daftar: panel melupakan server ini, Minecraft dan agent di mesinnya tetap hidup. Hapus total: world, folder server, dan unit systemd ikut dihapus permanen."
            : "Panel melupakan server ini. Minecraft dan agent di mesinnya tetap hidup — tidak ada yang dihapus."}
        </p>
        {canPurge ? (
          <p className="dlg-note">
            Hapus total tidak bisa dibatalkan. Hanya tersedia karena agent melaporkan slug{" "}
            <span className="mono">{slug}</span>.
          </p>
        ) : (
          <p className="dlg-note">Agent tidak melaporkan slug, jadi hapus total tidak tersedia untuk server ini.</p>
        )}
      </div>
      <div className="dlg-acts">
        <button type="button" className="ghost" onClick={onClose}>
          Batal, jangan hapus
        </button>
        <button type="button" onClick={() => onChoose("leave")}>
          Lepas dari daftar
        </button>
        {canPurge ? (
          <button type="button" className="d" onClick={() => onChoose("purge")}>
            Hapus total dari mesin
          </button>
        ) : null}
      </div>
    </dialog>
  );
}
