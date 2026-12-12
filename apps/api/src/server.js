import mongoose from 'mongoose';
import { createApp } from './app.js';
import { loadConfig } from './config/env.js';
import { models } from './models/index.js';

const config = loadConfig();
try {
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 5000 });
  const topology = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!topology.setName && topology.msg !== 'isdbgrid') throw new Error('InvalidDatabaseTopology');
  await Promise.all(models.map(model => model.init()));
  const server = createApp(config).listen(config.port, config.host, () => {
    console.log(JSON.stringify({ event: 'api_started', port: config.port }));
  });
  for (const signal of ['SIGTERM', 'SIGINT']) {
    process.once(signal, () => server.close(async () => {
      await mongoose.disconnect();
      process.exit(0);
    }));
  }
} catch (error) {
  console.error(JSON.stringify({ event: 'startup_failed', error: error.name, reason: error.message === 'InvalidDatabaseTopology' ? 'replica_set_required' : 'database_unavailable' }));
  await mongoose.disconnect();
  process.exitCode = 1;
}
