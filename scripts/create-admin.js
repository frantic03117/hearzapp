/**
 * Create (or reset the password of) a panel admin in the users table.
 *   npm run create-admin -- --name "Super Admin" --email admin@softhear.in --password "Strong-Pass-123" [--role Admin|SubAdmin|Employee]
 */
require('dotenv').config();
const mongoose = require('mongoose');
const { MONGO_URL } = require('../src/utils/config');
const User = require('../src/models/User');

const arg = (k) => {
    const i = process.argv.indexOf(`--${k}`);
    return i > -1 ? process.argv[i + 1] : undefined;
};

(async () => {
    const name = arg('name') || 'Admin';
    const email = (arg('email') || '').trim().toLowerCase();
    const password = arg('password') || '';
    const role = arg('role') || 'Admin';
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('--email is required');
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
        throw new Error('--password must be 8+ characters with letters and numbers');
    }
    if (!['Admin', 'SubAdmin', 'Employee'].includes(role)) throw new Error('--role must be Admin, SubAdmin or Employee');

    await mongoose.connect(MONGO_URL);
    let user = await User.findOne({ email });
    if (user && !['Admin', 'SubAdmin', 'Employee'].includes(user.role)) {
        throw new Error(`${email} already belongs to a ${user.role} account`);
    }
    if (user) {
        user.name = name;
        user.role = role;
        user.password = password; // hashed by the User pre-save hook
        user.is_deleted = false;
        user.is_verified = true;
        await user.save();
        console.log(`Updated ${role} ${email}`);
    } else {
        await User.create({ name, email, password, role, is_verified: true });
        console.log(`Created ${role} ${email}`);
    }
    await mongoose.disconnect();
})().catch(async (e) => {
    console.error(e.message);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
});
