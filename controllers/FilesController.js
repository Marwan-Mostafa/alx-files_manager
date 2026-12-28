import { promises as fs } from 'fs';
import { join } from 'path';
import { ObjectId } from 'mongodb';
import { v4 as uuidv4 } from 'uuid';
import mime from 'mime-types';
import dbClient from '../utils/db';
import { fileQueue } from '../utils/queues';
import { getCurrentUser, getIdAndKey, isValidId } from '../utils/users';

const FILE_TYPES = ['folder', 'file', 'image'];
const THUMBNAIL_SIZES = ['100', '250', '500'];
const PAGE_SIZE = 20;

const isRoot = (parentId) => !parentId || parentId === '0';

const formatFile = (file) => ({
  id: file._id,
  userId: file.userId,
  name: file.name,
  type: file.type,
  isPublic: file.isPublic,
  parentId: file.parentId,
});

const findOwnFile = async (id, user) => {
  if (!isValidId(id)) return null;
  return dbClient.files.findOne({ _id: ObjectId(id), userId: user._id });
};

const setPublic = async (request, response, isPublic) => {
  const user = await getCurrentUser(request);
  if (!user) return response.status(401).send({ error: 'Unauthorized' });

  const file = await findOwnFile(request.params.id, user);
  if (!file) return response.status(404).send({ error: 'Not found' });

  await dbClient.files.updateOne({ _id: file._id }, { $set: { isPublic } });
  return response.status(200).send(formatFile({ ...file, isPublic }));
};

class FilesController {
  static async postUpload(request, response) {
    const user = await getCurrentUser(request);
    if (!user) return response.status(401).send({ error: 'Unauthorized' });

    const {
      name, type, data, parentId, isPublic,
    } = request.body;
    if (!name || typeof name !== 'string') return response.status(400).send({ error: 'Missing name' });
    if (!FILE_TYPES.includes(type)) return response.status(400).send({ error: 'Missing type' });
    if (type !== 'folder' && (!data || typeof data !== 'string')) return response.status(400).send({ error: 'Missing data' });

    let parent = 0;
    if (!isRoot(parentId)) {
      const folder = await findOwnFile(parentId, user);
      if (!folder) return response.status(400).send({ error: 'Parent not found' });
      if (folder.type !== 'folder') return response.status(400).send({ error: 'Parent is not a folder' });
      parent = folder._id;
    }

    const file = {
      userId: user._id,
      name,
      type,
      isPublic: isPublic === true,
      parentId: parent,
    };

    if (type !== 'folder') {
      const folderPath = process.env.FOLDER_PATH || '/tmp/files_manager';
      file.localPath = join(folderPath, uuidv4());
      await fs.mkdir(folderPath, { recursive: true });
      await fs.writeFile(file.localPath, Buffer.from(data, 'base64'));
    }

    const { insertedId } = await dbClient.files.insertOne(file);
    if (type === 'image') {
      await fileQueue.add({ userId: user._id.toString(), fileId: insertedId.toString() });
    }
    return response.status(201).send(formatFile({ ...file, _id: insertedId }));
  }

  static async getShow(request, response) {
    const user = await getCurrentUser(request);
    if (!user) return response.status(401).send({ error: 'Unauthorized' });

    const file = await findOwnFile(request.params.id, user);
    if (!file) return response.status(404).send({ error: 'Not found' });
    return response.status(200).send(formatFile(file));
  }

  static async getIndex(request, response) {
    const user = await getCurrentUser(request);
    if (!user) return response.status(401).send({ error: 'Unauthorized' });

    const { parentId } = request.query;
    if (!isRoot(parentId) && !isValidId(parentId)) return response.status(200).send([]);

    const page = Math.max(0, parseInt(request.query.page, 10) || 0);
    const files = await dbClient.files.aggregate([
      { $match: { userId: user._id, parentId: isRoot(parentId) ? 0 : ObjectId(parentId) } },
      { $sort: { _id: 1 } },
      { $skip: page * PAGE_SIZE },
      { $limit: PAGE_SIZE },
    ]).toArray();
    return response.status(200).send(files.map(formatFile));
  }

  static async putPublish(request, response) {
    return setPublic(request, response, true);
  }

  static async putUnpublish(request, response) {
    return setPublic(request, response, false);
  }

  static async getFile(request, response) {
    const { id } = request.params;
    const file = isValidId(id) ? await dbClient.files.findOne({ _id: ObjectId(id) }) : null;
    if (!file) return response.status(404).send({ error: 'Not found' });

    if (!file.isPublic) {
      const { userId } = await getIdAndKey(request);
      if (userId !== file.userId.toString()) return response.status(404).send({ error: 'Not found' });
    }
    if (file.type === 'folder') return response.status(400).send({ error: 'A folder doesn\'t have content' });

    const { size } = request.query;
    if (size !== undefined && !THUMBNAIL_SIZES.includes(size)) return response.status(400).send({ error: 'Invalid size' });

    try {
      const content = await fs.readFile(size ? `${file.localPath}_${size}` : file.localPath);
      response.setHeader('Content-Type', mime.contentType(file.name) || 'application/octet-stream');
      return response.status(200).send(content);
    } catch (error) {
      if (error.code === 'ENOENT') return response.status(404).send({ error: 'Not found' });
      throw error;
    }
  }
}

export default FilesController;
