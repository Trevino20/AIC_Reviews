import serverless from 'serverless-http';
import { createApp } from '../../server/src/app.js';

const app = createApp({ lazyDbInit: true });

export const handler = serverless(app);
