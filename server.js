import express from 'express';
import controllerRouting from './routes/index';

const app = express();
const port = process.env.PORT || 5000;

// Uploads arrive as Base64 inside JSON, so the 100 KB default is too small.
app.use(express.json({ limit: '20mb' }));
controllerRouting(app);

// Express recognises an error handler by its four parameters.
// eslint-disable-next-line no-unused-vars
app.use((error, request, response, next) => {
  const status = error.status || 500;
  if (status >= 500) console.log(error);
  response.status(status).json({ error: status >= 500 ? 'Server error' : error.message });
});

app.listen(port, () => {
  console.log(`Server running on port ${port}`);
});

export default app;
