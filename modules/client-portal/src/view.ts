/**
 * Staff on the client pages with one workspace picked in the sidebar
 * switcher see them as its clients do (013_staff_client_view.sql). The page
 * sends this header with every portal request: that workspace's id (the
 * database also takes `all`, every client). It honours it for staff only
 * (anyone else's is ignored) and answers read-only, client-visible data.
 */
export const CLIENT_VIEW_HEADER = "x-client-portal-view";

interface HeaderTarget {
  headers: Headers;
}
interface SetHeaderTarget {
  setHeader(name: string, value: string): unknown;
}

/**
 * A Supabase client whose table and function calls all carry the client-view
 * header. Everything else (auth, storage, realtime) is the client itself.
 */
export function withClientView<T extends object>(db: T, view: string): T {
  return new Proxy(db, {
    get(target, prop) {
      if (prop === "from") {
        return (relation: string) => {
          const from = (target as { from(r: string): HeaderTarget }).from(
            relation,
          );
          from.headers.set(CLIENT_VIEW_HEADER, view);
          return from;
        };
      }
      if (prop === "rpc") {
        return (...args: unknown[]) => {
          const call = (
            target as { rpc(...a: unknown[]): SetHeaderTarget }
          ).rpc(...args);
          call.setHeader(CLIENT_VIEW_HEADER, view);
          return call;
        };
      }
      const value: unknown = Reflect.get(target, prop, target);
      return typeof value === "function"
        ? (value as (...a: unknown[]) => unknown).bind(target)
        : value;
    },
  });
}
