# Security hardening + Doctor Panel API

## Must do after deploying

1. **Rotate the MongoDB password.** It was hard-coded in `hearzapp.js` (and is in git history). It now lives in `.env` → `MONGO_URL`.
2. `SECRET_KEY` in `.env` must be at least 16 characters (server refuses to start otherwise). Changing it logs everybody out.
3. Set `CORS_ORIGINS` to your admin / doctor panel URLs (comma separated).
4. Set `OTP_IN_RESPONSE=false` once SMS sending is enabled (today the OTP is returned in the API response, so anyone who knows a mobile number can log in as that user).
5. `.env` is now in `.gitignore` – run `git rm --cached .env` once so it stops being tracked.
6. Existing plain-text passwords keep working and are converted to scrypt hashes on the next successful login.

## Critical issues fixed

| Issue | Where | Fix |
| --- | --- | --- |
| Every call to public `GET /user/all` re-created an **Admin account with a hard-coded password** and returned **all users incl. passwords, Aadhaar, PAN, JWTs** | `UserController.user_list` | removed upsert; route now needs Admin/SubAdmin/Employee/Clinic token; sensitive fields projected out |
| Admin login **NoSQL injection** (`{"email":{"$ne":null},"password":{"$ne":null}}` logged in as first admin) | `admin_login`, `clinic_login` | inputs forced to strings + global `$`-key sanitizer |
| Passwords stored/compared in plain text, admin tokens never expired | `User` model, logins | scrypt hashing (model hooks), `select:false`, timing-safe compare, 7-day panel tokens |
| **Privilege escalation**: any logged-in user could `PUT /user/update/:id` on anyone and set `role: "Admin"` | `update_profile` | only self, Admin, or Clinic→own doctor; role/password/verification fields stripped |
| Any logged-in user could delete any user | `delete_user` | self or Admin only (also fixed broken `"deleted_".user` code) |
| Public sign-up could set `is_verified`, `password`, `clinic` | `store_profile` | fields stripped for public calls |
| Doctors saw **all** bookings; `filters` JSON passed straight into Mongo | `get_booking` | row-level scoping for User/Doctor/Clinic, whitelisted filters (admin `$regex` filters rebuilt safely) |
| A doctor could wipe & regenerate slots for **all clinics** (`applyAllClinicAllDoctors`) | `create_slot` | Admin only; `applyAllDoctors` Admin/Clinic only |
| Holiday / unblock had no ownership checks | `mark_holiday`, `unblock_slot`, `block_slot` | scoped to own doctor/clinic |
| Prescription categories & prescriptions writable/deletable **without login** | `PrescriptionRoutes` | auth + roles + author-only edits |
| Unauthenticated writes to banners, FAQs, settings, products, promos, policies, blogs, videos, categories, specializations, service pages, test questions, suggestions | `hearzapp.js` | `adminWrite` guard (reads stay public) |
| Customer enquiries public | `GET /query` | staff only |
| Doctor/clinic lists exposed Aadhaar/PAN and the clinic's full record | `getDoctorWithSpecialization` | sensitive fields hidden from public, clinic populated with safe fields |
| Upload path traversal / any file type (`originalname` used as filename) | `Upload.js`, `UploadFile.js` | random file names, extension whitelist, size limits; `/uploads` served with sandbox CSP |
| `TokenError` ReferenceError in auth middleware, missing user crashed requests | `Auth.js` | rewritten; `allowRoles()` helper added |
| Errors leaked stack traces / internals; async errors hung requests | many | central error handler + async error shim |
| No rate limiting on OTP / login | routes | in-memory limiter on send-otp, verify-otp, user/auth, clinic/auth, change-password |
| OTPs never expired | `verify_otp` | 10-minute validity |
| Missing security headers | `hearzapp.js` | nosniff, frame deny, HSTS, referrer policy; Swagger hidden when `NODE_ENV=production` |

## New Doctor Panel API — `/api/v1/doctor-panel/*` (Doctor role only)

`GET dashboard` · `GET appointments` (`page, perPage, status, mode, from, to, keyword, sort`) · `GET appointments/export` · `GET appointments/:id` · `PUT appointments/:id/status` (`booked | Completed | Cancelled | No-Show`) · `GET patients` · `GET patients/export` · `GET patients/:id` · `GET hearing-tests` · `GET hearing-tests/export` · `GET hearing-tests/:id` · `GET prescriptions/categories` · `GET/POST prescriptions` · `PUT/DELETE prescriptions/:id` · `GET/PUT profile` · `PUT change-password`

Response shape for every endpoint: `{ success: 1|0, message, data, pagination?: { page, perPage, totalPages, totalDocs } }`. Exports return `.xlsx`.

## Admins

Admins (Admin / SubAdmin / Employee) stay in the `users` collection for now. `src/models/Admin.js` and the admin-token support in `Auth.js` are ready for the next phase (separate admins collection) but nothing writes to it yet.

- Create / reset an admin: `npm run create-admin -- --name "Super Admin" --email admin@softhear.in --password "Strong-Pass-123"`
- If an admin was moved to `admins` while the earlier migration was live: `npm run restore-admins` (dry run) then `npm run restore-admins -- --apply`
create-admin.js --name Admin --email soft@hear.com --password softhear@123