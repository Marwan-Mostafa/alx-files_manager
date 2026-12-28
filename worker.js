import { promises as fs } from 'fs';
import imageThumbnail from 'image-thumbnail';
import { ObjectId } from 'mongodb';
import dbClient from './utils/db';
import { fileQueue, userQueue } from './utils/queues';

const THUMBNAIL_WIDTHS = [500, 250, 100];

const createThumbnail = async (path, width) => {
  const thumbnail = await imageThumbnail(path, { width });
  await fs.writeFile(`${path}_${width}`, thumbnail);
};

fileQueue.process(async (job) => {
  const { fileId, userId } = job.data;
  if (!fileId) throw Error('Missing fileId');
  if (!userId) throw Error('Missing userId');

  const file = await dbClient.files.findOne({ _id: ObjectId(fileId), userId: ObjectId(userId) });
  if (!file) throw Error('File not found');

  await Promise.all(THUMBNAIL_WIDTHS.map((width) => createThumbnail(file.localPath, width)));
});

userQueue.process(async (job) => {
  const { userId } = job.data;
  if (!userId) throw Error('Missing userId');

  const user = await dbClient.users.findOne({ _id: ObjectId(userId) });
  if (!user) throw Error('User not found');

  console.log(`Welcome ${user.email}`);
});

[fileQueue, userQueue].forEach((queue) => {
  queue.on('failed', (job, error) => {
    console.log(`${queue.name} job ${job.id} failed: ${error.message}`);
  });
});
