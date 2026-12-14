import { randomBytes } from "node:crypto";
import { copyFile, mkdir, open, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

/**
 * Where the stand-in video provider keeps its files. A local folder on a developer's machine and in tests; a private
 * storage bucket in the public demo, whose host keeps nothing on disk (mock-store-supabase.ts). Names are made by the
 * provider from ids it has checked, never from anything a request says.
 */
export interface MockStore {
  /** The key that signs the stand-in's links and webhooks. */
  secret(): Promise<string>;
  read(name: string): Promise<string | null>;
  write(name: string, data: string | Uint8Array, contentType: string): Promise<void>;
  /** How much of a file arriving in pieces is held, counted from its start. */
  partSize(name: string): Promise<number>;
  writePart(name: string, position: number, data: Uint8Array): Promise<void>;
  /** The pieces become one finished file under another name. */
  finishPart(part: string, name: string, contentType: string): Promise<void>;
  copy(from: string, to: string): Promise<void>;
  remove(...names: string[]): Promise<void>;
  /** A finished file for playback: its size, and either a path on this disk or a short-lived address to send the player to. */
  locate(name: string, downloadAs: string | null): Promise<{ size: number; path: string } | { size: number; url: string } | null>;
}

const isMissing = (e: unknown) => (e as NodeJS.ErrnoException).code === "ENOENT";

export function createDiskStore(dir: string): MockStore {
  const path = (name: string) => join(/* turbopackIgnore: true */ dir, name);
  const ready = (file: string) => mkdir(dirname(file), { recursive: true });
  const sizeOf = async (name: string) => stat(path(name)).then((s) => s.size, () => null);
  let cachedSecret: string | undefined;

  return {
    /** Made once and kept in the folder, so links survive a restart and no key has to be configured. */
    async secret() {
      if (cachedSecret) return cachedSecret;
      const file = path("secret");
      await ready(file);
      await writeFile(file, randomBytes(32).toString("hex"), { flag: "wx" }).catch(() => undefined);
      cachedSecret = (await readFile(file, "utf8")).trim();
      return cachedSecret;
    },
    async read(name) {
      try {
        return await readFile(path(name), "utf8");
      } catch (e) {
        if (isMissing(e)) return null;
        throw e;
      }
    },
    async write(name, data) {
      await ready(path(name));
      await writeFile(path(name), data);
    },
    partSize: async (name) => (await sizeOf(name)) ?? 0,
    async writePart(name, position, data) {
      await ready(path(name));
      const handle = await open(path(name), (await sizeOf(name)) ? "r+" : "w");
      try {
        await handle.write(data, 0, data.byteLength, position); // writing at the position makes a repeat harmless
      } finally {
        await handle.close();
      }
    },
    async finishPart(part, name) {
      await ready(path(name));
      await copyFile(path(part), path(name));
      await rm(path(part), { force: true });
    },
    async copy(from, to) {
      await ready(path(to));
      await copyFile(path(from), path(to));
    },
    async remove(...names) {
      await Promise.all(names.map((name) => rm(path(name), { force: true })));
    },
    async locate(name) {
      const size = await sizeOf(name);
      return size === null ? null : { size, path: path(name) };
    },
  };
}
