// Photos, stored as JPEG blobs per job.
//   GET    /api/photos/{jobId}              list  [{ id, roomId, createdAt }]
//   GET    /api/photos/{jobId}/{photoId}    the image
//   PUT    /api/photos/{jobId}/{photoId}?roomId=&createdAt=   upload (raw image body)
//   DELETE /api/photos/{jobId}/{photoId}

const { app } = require('@azure/functions');
const store = require('../lib/store');
const { requireField, validId } = require('../lib/auth');

const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

app.http('photos', {
  methods: ['GET', 'PUT', 'DELETE'],
  authLevel: 'anonymous',
  route: 'photos/{jobId}/{photoId?}',
  handler: async (request) => {
    const a = requireField(request); if (a.error) return a.error;
    const { jobId, photoId } = request.params;
    if (!validId(jobId) || (photoId && !validId(photoId))) return { status: 400, jsonBody: { ok: false, error: 'Bad id.' } };

    if (!photoId) {
      if (request.method !== 'GET') return { status: 405 };
      const blobs = await store.list(`photos/${jobId}/`);
      const photos = blobs.map((b) => ({
        id: b.name.split('/').pop().replace(/\.jpg$/, ''),
        roomId: b.metadata.roomid || null,
        createdAt: Number(b.metadata.createdat) || b.lastModified
      }));
      return { jsonBody: { ok: true, photos } };
    }

    const path = `photos/${jobId}/${photoId}.jpg`;
    if (request.method === 'GET') {
      const got = await store.getBinary(path);
      if (!got) return { status: 404 };
      return { body: got.buf, headers: { 'Content-Type': got.contentType, 'Cache-Control': 'private, max-age=86400' } };
    }
    if (request.method === 'DELETE') {
      await store.remove(path);
      return { jsonBody: { ok: true } };
    }
    const roomId = request.query.get('roomId') || '';
    if (roomId && !validId(roomId)) return { status: 400, jsonBody: { ok: false, error: 'Bad room id.' } };
    const buf = Buffer.from(await request.arrayBuffer());
    if (!buf.length || buf.length > MAX_PHOTO_BYTES) return { status: 413, jsonBody: { ok: false, error: 'Photo is empty or too large.' } };
    const createdAt = String(Number(request.query.get('createdAt')) || Date.now());
    await store.putBinary(path, buf, 'image/jpeg', { roomid: roomId, createdat: createdAt });
    return { jsonBody: { ok: true } };
  }
});
