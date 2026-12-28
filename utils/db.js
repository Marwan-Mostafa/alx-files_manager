import { MongoClient } from 'mongodb';

const host = process.env.DB_HOST || 'localhost';
const port = process.env.DB_PORT || 27017;
const database = process.env.DB_DATABASE || 'files_manager';
const url = `mongodb://${host}:${port}/`;

class DBClient {
  constructor() {
    this.db = null;
    MongoClient.connect(url, { useUnifiedTopology: true }, (error, client) => {
      if (error) {
        console.log(`MongoDB client not connected to the server: ${error.message}`);
        return;
      }
      this.db = client.db(database);
    });
  }

  isAlive() {
    return !!this.db;
  }

  get users() {
    return this.db.collection('users');
  }

  get files() {
    return this.db.collection('files');
  }

  async nbUsers() {
    return this.users.countDocuments();
  }

  async getUser(query) {
    return this.users.findOne(query);
  }

  async nbFiles() {
    return this.files.countDocuments();
  }
}

const dbClient = new DBClient();
export default dbClient;
