// Progres unggah/unduh nyata dari XHR: fetch tidak memberi event progres
// unggahan, dan pembacaan stream manual lebih panjang daripada satu helper ini.

const CSRF = { "Content-Type": "application/json" };

/** POST JSON dengan callback persen unggahan (0–100, null = tak diketahui). */
export function postJSONProgress<T>(
  url: string,
  body: unknown,
  onPct?: (pct: number | null) => void,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const payload = JSON.stringify(body);
    xhr.open("POST", url);
    xhr.setRequestHeader("Content-Type", CSRF["Content-Type"]);
    xhr.upload.onprogress = (e) => onPct?.(e.lengthComputable ? (e.loaded / e.total) * 100 : null);
    xhr.onload = () => {
      let json: (T & { error?: string }) | null = null;
      try {
        json = JSON.parse(xhr.responseText) as T & { error?: string };
      } catch {
        json = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve((json ?? ({} as T)) as T);
        return;
      }
      // 413 datang dari nginx (HTML, bukan JSON panel) — sebut penyebabnya,
      // "HTTP 413" saja tidak memberi tahu user apa yang harus dilakukan.
      const label = xhr.status === 413 ? "berkas terlalu besar untuk satu unggahan (batas proxy)" : null;
      reject(new Error(json?.error ?? label ?? `HTTP ${xhr.status}`));
    };
    xhr.onerror = () => reject(new Error("jaringan gagal"));
    xhr.onabort = () => reject(new Error("dibatalkan"));
    xhr.send(payload);
  });
}

/**
 * Unduh berkas lewat XHR lalu simpan sebagai blob.
 *
 * `totalHint` = ukuran dari daftar berkas. Balasan yang lewat proxy sering
 * chunked (lengthComputable=false), jadi Content-Length saja tidak cukup untuk
 * menghitung persen — ukuran yang sudah diketahui panel lebih dapat dipercaya.
 */
export function downloadProgress(
  url: string,
  filename: string,
  onPct?: (pct: number | null) => void,
  totalHint?: number,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", url);
    xhr.responseType = "blob";
    xhr.onprogress = (e) => {
      const total = e.lengthComputable ? e.total : totalHint || 0;
      onPct?.(total > 0 ? (e.loaded / total) * 100 : null);
    };
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error(`HTTP ${xhr.status}`));
        return;
      }
      const href = URL.createObjectURL(xhr.response as Blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(href), 10_000);
      resolve();
    };
    xhr.onerror = () => reject(new Error("jaringan gagal"));
    xhr.send();
  });
}
