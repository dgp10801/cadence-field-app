// Storage for the field app, all in one Azure Storage account (DATA_STORAGE connection string).
//   container "cadence":  jobs/<id>.json, photos/<jobId>/<photoId>.jpg,
//                         config/catalog.json, config/settings.json, drafts/<id>.json
//   queue "drafts":       one message per proposal draft to run in the background

const { BlobServiceClient } = require('@azure/storage-blob');
const { QueueServiceClient } = require('@azure/storage-queue');

const CONTAINER = 'cadence';
const QUEUE = 'drafts';

let containerP = null;
let queueP = null;

function conn() {
  const c = process.env.DATA_STORAGE;
  if (!c) throw new Error('DATA_STORAGE is not configured');
  return c;
}

function container() {
  if (!containerP) {
    const c = BlobServiceClient.fromConnectionString(conn()).getContainerClient(CONTAINER);
    containerP = c.createIfNotExists().then(() => c).catch((e) => { containerP = null; throw e; });
  }
  return containerP;
}

function queue() {
  if (!queueP) {
    const q = QueueServiceClient.fromConnectionString(conn()).getQueueClient(QUEUE);
    queueP = q.createIfNotExists().then(() => q).catch((e) => { queueP = null; throw e; });
  }
  return queueP;
}

async function getJson(path) {
  const c = await container();
  try {
    const buf = await c.getBlockBlobClient(path).downloadToBuffer();
    return JSON.parse(buf.toString('utf8'));
  } catch (e) {
    if (e.statusCode === 404) return null;
    throw e;
  }
}

async function putJson(path, obj, metadata = {}) {
  const c = await container();
  const body = Buffer.from(JSON.stringify(obj));
  await c.getBlockBlobClient(path).uploadData(body, {
    blobHTTPHeaders: { blobContentType: 'application/json' },
    metadata
  });
}

async function putBinary(path, buf, contentType, metadata = {}) {
  const c = await container();
  await c.getBlockBlobClient(path).uploadData(buf, { blobHTTPHeaders: { blobContentType: contentType }, metadata });
}

async function getBinary(path) {
  const c = await container();
  try {
    const b = c.getBlockBlobClient(path);
    const [buf, props] = await Promise.all([b.downloadToBuffer(), b.getProperties()]);
    return { buf, contentType: props.contentType || 'application/octet-stream' };
  } catch (e) {
    if (e.statusCode === 404) return null;
    throw e;
  }
}

async function list(prefix) {
  const c = await container();
  const out = [];
  for await (const b of c.listBlobsFlat({ prefix, includeMetadata: true })) {
    out.push({ name: b.name, lastModified: b.properties.lastModified.getTime(), metadata: b.metadata || {} });
  }
  return out;
}

async function remove(path) {
  const c = await container();
  await c.getBlockBlobClient(path).deleteIfExists();
}

async function enqueue(msg) {
  const q = await queue();
  // Functions queue triggers expect base64 by default.
  await q.sendMessage(Buffer.from(JSON.stringify(msg)).toString('base64'));
}

module.exports = { getJson, putJson, putBinary, getBinary, list, remove, enqueue };
