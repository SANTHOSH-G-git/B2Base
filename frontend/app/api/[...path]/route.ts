async function proxy(req: Request) {
  const { pathname, search } = new URL(req.url);
  const headers = new Headers(req.headers);
  headers.delete('host');
  const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await req.arrayBuffer();
  const res = await fetch((process.env.API_URL ?? 'http://localhost:4000') + pathname.slice(4) + search,
    { method: req.method, headers, body, cache: 'no-store' });
  const out = new Headers(res.headers);
  out.delete('content-encoding');
  out.delete('content-length');
  return new Response(res.body, { status: res.status, headers: out });
}
export { proxy as GET, proxy as POST, proxy as PATCH };
