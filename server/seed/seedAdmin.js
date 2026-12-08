const dotenv = require('dotenv');
const path = require('path');

// Load environment variables
dotenv.config({ path: path.join(__dirname, '../.env') });

const connectDB = require('../config/db');
const ensureAdmin = require('../utils/ensureAdmin');

const seedAdmin = async () => {
  try {
    console.log('[Seed] Connecting to MongoDB Atlas...');
    await connectDB();

    const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const adminPassword = process.env.ADMIN_PASSWORD;

    if (!adminEmail || !adminPassword) {
      throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD must be set in server/.env before running seedAdmin.js');
    }

    const admin = await ensureAdmin();
    console.log(`[Seed] Admin credentials ready: ${admin.email} (role: ${admin.role})`);
    process.exit(0);
  } catch (err) {
    console.error('[Seed] Error seeding admin:', err);
    process.exit(1);
  }
};

seedAdmin();
