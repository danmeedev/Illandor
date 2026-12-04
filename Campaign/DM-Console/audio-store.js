const database = new Promise((resolve, reject) => {
  const request = indexedDB.open("fallbrook-audio", 1);
  request.onupgradeneeded = () => request.result.createObjectStore("chunks");
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

export async function saveChunk(session, recording, index, blob) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("chunks", "readwrite");
    transaction.objectStore("chunks").put(blob, [session, recording, index]);
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error);
  });
}

export async function readRecording(session, recording) {
  const db = await database;
  const range = IDBKeyRange.bound([session, recording, 0], [session, recording, Number.MAX_SAFE_INTEGER]);
  return new Promise((resolve, reject) => {
    const request = db.transaction("chunks").objectStore("chunks").getAll(range);
    request.onsuccess = () => resolve(new Blob(request.result, { type: request.result[0]?.type }));
    request.onerror = () => reject(request.error);
  });
}
