const DB_NAME = 'whisperx_audio_db';
const DB_VERSION = 1;
const SESSIONS_STORE = 'recording_sessions';
const CHUNKS_STORE = 'recording_chunks';

export interface StoredRecordingSession {
  id: string;
  title: string;
  courseName: string;
  mimeType: string;
  startedAt: number;
  elapsedMs: number;
  updatedAt: number;
  chunkCount: number;
  totalBytes: number;
}

interface StoredAudioChunk {
  key: string;
  sessionId: string;
  index: number;
  blob: Blob;
  createdAt: number;
}

function openAudioDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported in this browser.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SESSIONS_STORE)) {
        db.createObjectStore(SESSIONS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(CHUNKS_STORE)) {
        const chunkStore = db.createObjectStore(CHUNKS_STORE, { keyPath: 'key' });
        chunkStore.createIndex('sessionId', 'sessionId', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB.'));
  });
}

export async function saveRecordingSessionMeta(session: StoredRecordingSession): Promise<void> {
  const db = await openAudioDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SESSIONS_STORE, 'readwrite');
    tx.objectStore(SESSIONS_STORE).put(session);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to save recording session metadata.'));
    };
  });
}

export async function appendRecordingChunk(
  sessionId: string,
  index: number,
  blob: Blob
): Promise<void> {
  const db = await openAudioDb();
  const record: StoredAudioChunk = {
    key: `${sessionId}_${String(index).padStart(6, '0')}`,
    sessionId,
    index,
    blob,
    createdAt: Date.now(),
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(CHUNKS_STORE, 'readwrite');
    tx.objectStore(CHUNKS_STORE).put(record);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to persist audio chunk to IndexedDB.'));
    };
  });
}

export async function getAllStoredSessions(): Promise<StoredRecordingSession[]> {
  const db = await openAudioDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SESSIONS_STORE, 'readonly');
    const req = tx.objectStore(SESSIONS_STORE).getAll();
    req.onsuccess = () => {
      const items = (req.result as StoredRecordingSession[]) ?? [];
      items.sort((a, b) => b.updatedAt - a.updatedAt);
      db.close();
      resolve(items);
    };
    req.onerror = () => {
      db.close();
      reject(req.error ?? new Error('Failed to read stored recording sessions.'));
    };
  });
}

export async function assembleSessionAudioBlob(
  sessionId: string,
  mimeType: string
): Promise<{ blob: Blob; chunkCount: number }> {
  const db = await openAudioDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(CHUNKS_STORE, 'readonly');
    const index = tx.objectStore(CHUNKS_STORE).index('sessionId');
    const req = index.getAll(IDBKeyRange.only(sessionId));

    req.onsuccess = () => {
      const chunks = ((req.result as StoredAudioChunk[]) ?? []).sort((a, b) => a.index - b.index);
      const blobs = chunks.map((c) => c.blob);
      const combined = new Blob(blobs, { type: mimeType || 'audio/webm' });
      db.close();
      resolve({ blob: combined, chunkCount: chunks.length });
    };

    req.onerror = () => {
      db.close();
      reject(req.error ?? new Error('Failed to assemble recorded chunks from IndexedDB.'));
    };
  });
}

export async function deleteStoredRecordingSession(sessionId: string): Promise<void> {
  const db = await openAudioDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([SESSIONS_STORE, CHUNKS_STORE], 'readwrite');
    tx.objectStore(SESSIONS_STORE).delete(sessionId);

    const chunkStore = tx.objectStore(CHUNKS_STORE);
    const idx = chunkStore.index('sessionId');
    const cursorReq = idx.openCursor(IDBKeyRange.only(sessionId));

    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
      }
    };

    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to clear stored recording session.'));
    };
  });
}
