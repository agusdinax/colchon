import { setTimeout } from 'node:timers/promises';
import mongoose from 'mongoose';

const port = Number(process.argv[2] || 27017);
const host = '127.0.0.1:' + port;
const client = new mongoose.mongo.MongoClient('mongodb://' + host + '/?directConnection=true', { serverSelectionTimeoutMS: 1500 });
try {
  const admin = client.db('admin');
  const hello = await admin.command({ hello: 1 });
  if (!hello.setName) await admin.command({ replSetInitiate: { _id: 'rs0', members: [{ _id: 0, host }] } });
  for (let i = 0; i < 40; i++) {
    if ((await admin.command({ hello: 1 })).isWritablePrimary) break;
    if (i === 39) throw new Error('El replica set no quedó listo.');
    await setTimeout(250);
  }
} finally {
  await client.close();
}
