import Queue from 'bull';

// The API and the worker both import these, so the queue names always match.
export const fileQueue = new Queue('fileQueue');
export const userQueue = new Queue('userQueue');
