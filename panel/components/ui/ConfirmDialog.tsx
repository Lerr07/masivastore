"use client";

// Satu dialog konfirmasi untuk aksi berisiko — pengganti window.confirm yang
// terlihat seperti krom browser, bukan suara produk. Label tombol menyebut
// akibatnya (pola DeleteServerDialog): batal = "Batal, jangan lanjutkan".

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

type Ask = {
  title: ReactNode;
  detail?: ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  resolve: (ok: boolean) => void;
};

export function useConfirmDialog() {
  const [ask, setAsk] = useState<Ask | null>(null);
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (el && ask && !el.open) el.showModal();
  }, [ask]);

  const confirm = useCallback((q: {
    title: ReactNode;
    detail?: ReactNode;
    confirmLabel: string;
    destructive?: boolean;
  }) => new Promise<boolean>((resolve) => setAsk({ ...q, resolve })), []);

  const done = useCallback((ok: boolean) => {
    setAsk((a) => {
      a?.resolve(ok);
      return null;
    });
  }, []);

  const ui = ask ? (
    <dialog
      ref={ref}
      className="dlg"
      aria-labelledby="dlg-confirm-title"
      onCancel={(e) => {
        e.preventDefault();
        done(false);
      }}
      onClose={() => done(false)}
    >
      <div className="dlg-body">
        <h2 className="dlg-title" id="dlg-confirm-title">
          {ask.title}
        </h2>
        {ask.detail ? <p>{ask.detail}</p> : null}
      </div>
      <div className="dlg-acts">
        <button type="button" className="ghost" autoFocus onClick={() => done(false)}>
          Batal, jangan lanjutkan
        </button>
        <button type="button" className={ask.destructive ? "d" : "p"} onClick={() => done(true)}>
          {ask.confirmLabel}
        </button>
      </div>
    </dialog>
  ) : null;

  return { confirm, ui };
}
