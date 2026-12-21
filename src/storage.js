import { openDB } from "idb";
import { record, retrieve } from "./memory.js";
let connection;
export const db = () =>
  (connection ??= openDB("aerowatch", 2, {
    upgrade(database, old) {
      if (old < 1) database.createObjectStore("runs", { keyPath: "key" });
      if (old < 2) {
        const frames = database.createObjectStore("frames", {
          keyPath: ["run", "id"],
        });
        frames.createIndex("byTime", ["run", "t"]);
        frames.createIndex("byObject", "seen", { multiEntry: true });
      }
    },
  }));
const range = (k) => IDBKeyRange.bound([k, 0], [k, Infinity]);
export async function persist(run, a, turns) {
  const store = await db();
  const tx = store.transaction(["runs", "frames"], "readwrite");
  const rows = tx.objectStore("frames");
  // Replace prior rows and the recording atomically, even after a partial run.
  const key = run.key;
  rows.delete(range(key));
  for (const f of a.frames)
    rows.put({ ...record(a, f), run: key, name: run.name });
  tx.objectStore("runs").put({
    ...run,
    turns: turns.slice(-8),
    savedAt: Date.now(),
  });
  await tx.done;
}
export async function forget(key) {
  const tx = (await db()).transaction(["runs", "frames"], "readwrite");
  tx.objectStore("runs").delete(key);
  tx.objectStore("frames").delete(range(key));
  await tx.done;
}
export async function recallSaved(question) {
  const store = await db();
  const results = [];
  for (const key of await store.getAllKeys("runs")) {
    const rows = await store.getAll("frames", range(key));
    const hits = retrieve(
      rows.map((r) => ({
        ...r,
        note: [r.note, r.facts, ...r.alerts].join(" "),
      })),
      question,
    );
    if (hits.length)
      results.push({
        key,
        name: hits[0].name,
        id: hits[0].id,
        t: hits[0].t,
        note: hits[0].note,
        count: hits.length,
      });
  }
  return results;
}
