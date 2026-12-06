// Helper fetch sisi klien. Padanan jget/jpost di index.html: satu bentuk error,
// supaya pemanggil tidak perlu memeriksa r.ok sendiri.

async function parse(res: Response): Promise<unknown> {
  const text = await res.text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  if (!res.ok) {
    /* Route yang melempar di server balas HTML error Next.js, bukan JSON. Membedakan
       di sini saja supaya pemanggil tidak perlu tahu; pesannya harus menyebut HTTP. */
    const msg =
      (json as { error?: string } | null)?.error ??
      (text.trim() ? `HTTP ${res.status} (respons bukan JSON)` : `HTTP ${res.status}`);
    throw new Error(msg);
  }
  if (json === null) throw new Error("respons tidak berbentuk JSON");
  return json;
}

export async function jget<T>(url: string): Promise<T> {
  return (await parse(await fetch(url, { cache: "no-store" }))) as T;
}

export async function jpost<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  return (await parse(res)) as T;
}

export const jpatch = <T>(url: string, body?: unknown) =>
  fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) }).then(parse) as Promise<T>;

export async function jdel<T>(url: string): Promise<T> {
  return (await parse(await fetch(url, { method: "DELETE" }))) as T;
}
