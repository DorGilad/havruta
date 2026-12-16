/**
 * Provider tokens live in the encrypted vault. Before the vault is unlocked
 * (e.g. restoring on a new device from the lock screen) they are kept in memory
 * and moved into the vault as soon as it unlocks.
 */
import { vault } from "../crypto/vault";

const memory = new Map<string, string>();

vault.subscribe(() => {
  if (!vault.isUnlocked() || memory.size === 0) return;
  for (const [k, v] of memory) void vault.set(k, v);
  memory.clear();
});

export const secrets = {
  async get(name: string): Promise<string | null> {
    if (memory.has(name)) return memory.get(name)!;
    return vault.isUnlocked() ? vault.get(name) : null;
  },
  async set(name: string, value: string) {
    if (vault.isUnlocked()) await vault.set(name, value);
    else memory.set(name, value);
  },
  async remove(name: string) {
    memory.delete(name);
    if (vault.isUnlocked()) await vault.remove(name);
  },
};
