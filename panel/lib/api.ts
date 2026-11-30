// Helper fetch sisi klien. Padanan jget/jpost di index.html: satu bentuk error,
// supaya pemanggil tidak perlu memeriksa r.ok sendiri.

async function parse(res: Response): Promise<unknown> {
  const json = await res.json().catch(() => ({ error: "respons bukan JSON" }));
  if (!res.ok) {
    const msg = (json as { error?: string })?.error ?? `HTTP ${res.status}`;
    throw new Error(msg);
  }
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

export async function jdel<T>(url: string): Promise<T> {
  return (await parse(await fetch(url, { method: "DELETE" }))) as T;
}
