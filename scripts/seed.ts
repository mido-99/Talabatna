import { getDb } from '../api/_db';
import { seedCatalog } from '../api/_seed';

await seedCatalog(getDb());
console.log('Catalog seed applied.');
