// TESTS ONLY: the part of Redis the sheet lock uses (SET NX PX, and the two Lua scripts
// of lib/lock.ts run as the atomic steps they are), with real time.

import { RELEASE_SCRIPT, RENEW_SCRIPT, type LockBackend } from "../lock";

export interface FakeRedis extends LockBackend {
  store: Map<string, { value: string; expiresAt: number }>;
  /** Make a key expire now (as if the lease ran out). */
  expire: (key: string) => void;
  calls: string[];
  /** Make the next calls fail (Redis unreachable). */
  down: boolean;
}

export function fakeRedis(): FakeRedis {
  const store = new Map<string, { value: string; expiresAt: number }>();
  const live = (key: string) => {
    const e = store.get(key);
    if (e && e.expiresAt <= Date.now()) store.delete(key);
    return store.get(key);
  };
  const r: FakeRedis = {
    store,
    calls: [],
    down: false,
    expire: (key) => store.delete(key),
    async set(key, value, opts) {
      r.calls.push(`set ${key}`);
      if (r.down) throw new Error("redis down");
      if (opts.nx && live(key)) return null;
      store.set(key, { value, expiresAt: Date.now() + opts.px });
      return "OK";
    },
    async eval(script, keys, args) {
      if (r.down) throw new Error("redis down");
      const e = live(keys[0]);
      if (script === RELEASE_SCRIPT) {
        r.calls.push(`release ${keys[0]}`);
        if (e && e.value === args[0]) {
          store.delete(keys[0]);
          return 1;
        }
        return 0;
      }
      if (script === RENEW_SCRIPT) {
        r.calls.push(`renew ${keys[0]}`);
        if (e && e.value === args[0]) {
          e.expiresAt = Date.now() + Number(args[1]);
          return 1;
        }
        return 0;
      }
      throw new Error("unknown script");
    },
  };
  return r;
}
