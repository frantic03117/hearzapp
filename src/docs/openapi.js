/**
 * OpenAPI 3 description of the SoftHear / HearzApp API.
 * Served at /api-docs (UI) and /api-docs.json (raw spec) – see hearzapp.js.
 *
 * Every endpoint lists its path, query and body fields; `required` marks what the API refuses without.
 * Keep this file in step with src/routes/*.js (scripts/check-swagger.js reports any route that is missing here).
 */

/* ------------------------------------------------------------------ helpers */
const ID = { type: "string", pattern: "^[a-fA-F0-9]{24}$", example: "665f1c2e9b1e8a0012345678" };
const DATE = { type: "string", format: "date", example: "2026-12-20" };
const TIME = { type: "string", pattern: "^\\d{2}:\\d{2}$", example: "10:30" };
const DATETIME = { type: "string", format: "date-time" };
const BOOL = { type: "boolean" };
const BOOLSTR = { type: "string", enum: ["true", "false"] };
const NUM = { type: "number" };
const INT = { type: "integer" };
const STR = { type: "string" };
const FILE = { type: "string", format: "binary" };
const arr = (items) => ({ type: "array", items });
const en = (...values) => ({ type: "string", enum: values });
const d = (schema, description, extra = {}) => ({ ...schema, description, ...extra });

/** query parameter (optional unless required:true) */
const q = (name, schema = STR, description = "", required = false) => ({ name, in: "query", required, description, schema });
const qr = (name, schema = STR, description = "") => q(name, schema, description, true);
/** path parameter */
const p = (name = "id", description = "MongoDB id") => ({ name, in: "path", required: true, description, schema: name.match(/id$/i) ? ID : STR });

const PAGE = [q("page", INT, "Page number (1-based)"), q("perPage", INT, "Items per page")];
const PAGE_OPTIONAL = [q("page", INT, "Page number. Without page/perPage the full list is returned"), q("perPage", INT, "Items per page")];

/** JSON / form body */
function body(properties, required = [], { multipart = false, files = {}, description, oneOf } = {}) {
    const schema = { type: "object", properties: { ...properties }, ...(required.length ? { required } : {}) };
    for (const [k, v] of Object.entries(files)) schema.properties[k] = typeof v === "string" ? d(FILE, v) : v;
    if (oneOf) schema.oneOf = oneOf;
    const content = multipart
        ? { "multipart/form-data": { schema } }
        : { "application/json": { schema } };
    return { required: required.length > 0 || multipart, description, content };
}

const ROLE_TEXT = (auth) =>
    auth === false ? "Public."
        : auth === "optional" ? "Public; a Bearer token is optional and changes what is returned."
            : auth === true ? "Any logged-in account (Bearer token)."
                : `Bearer token with role: ${auth}.`;

/** one operation */
function op(tag, summary, { auth = true, params = [], body: b, description = "", responses, deprecated } = {}) {
    const o = {
        tags: [tag],
        summary,
        description: [ROLE_TEXT(auth), description].filter(Boolean).join("\n\n"),
        parameters: params,
        responses: responses || {
            200: { $ref: "#/components/responses/Ok" },
            default: { $ref: auth === false ? "#/components/responses/ErrorPublic" : "#/components/responses/Error" },
        },
    };
    if (auth === true || typeof auth === "string") o.security = [{ bearerAuth: [] }];
    else if (auth === "optional") o.security = [{}, { bearerAuth: [] }];
    else o.security = [];
    if (b) o.requestBody = b;
    if (deprecated) o.deprecated = true;
    return o;
}
const XLSX_RESPONSE = { 200: { description: "Excel file", content: { "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": { schema: FILE } } }, default: { $ref: "#/components/responses/Error" } };

const STAFF = "Admin, SubAdmin or Employee";
const ADMIN = "Admin or SubAdmin";

/* ------------------------------------------------------------------ shared field sets */
const PROFILE_FILES = {
    profile_image: "Profile photo (jpg/png/webp)",
    registration_certificate: "Registration certificate",
    graduation_certificate: "Graduation certificate",
    post_graduation_certificate: "Post-graduation certificate",
    mci_certificate: "MCI certificate",
    aadhaar_front: "Aadhaar front",
    aadhaar_back: "Aadhaar back",
    pan_image: "PAN card",
};
const PROFILE_FIELDS = {
    name: STR,
    email: d(STR, "Email (stored lower-case)", { format: "email" }),
    mobile: d(STR, "10-digit mobile number", { pattern: "^\\d{10}$" }),
    gender: en("Male", "Female", "Other"),
    dob: DATE,
    profession: STR,
    marital_status: STR,
    address: STR,
    about_yourself: STR,
    state: d(ID, "State (Setting id)"),
    city: d(STR, "City (Setting id or name)"),
    pincode: STR,
    languages: d(arr(STR), "Languages spoken (repeat the field in form-data)"),
    mode: d(STR, 'Consultation modes as JSON array, e.g. ["Clinic","Online"]'),
    experience: STR,
    educational_qualification: STR,
    mci_number: STR,
    online_fee: NUM,
    aadhaar_number: STR,
    pan_number: STR,
    fcm_token: d(STR, "Push-notification token"),
    category: d(STR, 'Doctor services with fees as JSON: [{"_id":"<service id>","online_fee":500,"offline_fee":800}]'),
    clinics: d(STR, 'Admin only – doctor clinics as JSON array of ids, first = primary: ["<clinicId>","<clinicId>"]'),
    clinic: d(ID, "Legacy single clinic (Admin only). Prefer `clinics`"),
};
const SLOT_TIME_CHOICE = {
    slot_id: d(ID, "Weekly slot to book (from GET /slot). Required unless start_time is given"),
    start_time: d(TIME, "Custom start time (staff only, when no slot_id)"),
    end_time: d(TIME, "Custom end time. Or send `duration`"),
    duration: d(INT, "Minutes, used with start_time when end_time is not sent"),
};

/* ------------------------------------------------------------------ paths */
const paths = {};
const add = (path, method, operation) => { (paths[path] = paths[path] || {})[method] = operation; };

/* ---------- Auth & users */
const T_USER = "Users & Auth";
add("/user/send-otp", "post", op(T_USER, "Send login OTP to a patient's mobile", {
    auth: false, description: "Rate limited: 5 requests / 10 min. Only accounts with role User can log in by OTP.",
    body: body({ mobile: d(STR, "10-digit mobile", { pattern: "^\\d{10}$" }) }, ["mobile"]),
}));
add("/user/verify-otp", "post", op(T_USER, "Verify OTP and get a token", {
    auth: false, description: "Rate limited: 10 requests / 10 min. Returns the JWT in `data`.",
    body: body({ mobile: STR, otp: STR, fcm_token: d(STR, "Optional push token") }, ["mobile", "otp"]),
}));
add("/user/auth", "post", op(T_USER, "Email + password login (admin, staff, doctor)", {
    auth: false, description: "Rate limited: 10 requests / 15 min. Returns the JWT in `data`.",
    body: body({ email: d(STR, "", { format: "email" }), password: d(STR, "", { format: "password" }) }, ["email", "password"]),
}));
add("/user", "get", op(T_USER, "My profile"));
add("/user/create", "post", op(T_USER, "Register a patient (User) or doctor", {
    auth: "optional",
    description: "Public sign-up (rate limited 20 / hour). Self-registered doctors start unverified. Admin/Clinic tokens may also set clinic(s) and a password.",
    body: body({
        ...PROFILE_FIELDS,
        role: d(en("User", "Doctor"), "Default User"),
        password: d(STR, "Only accepted from Admin / Clinic tokens", { format: "password" }),
        specialization: d(STR, "Doctor specialisations as JSON array of ids"),
    }, ["name", "mobile"], { multipart: true, files: PROFILE_FILES }),
}));
add("/user/register", "post", op(T_USER, "Create a user or doctor from the admin / clinic panel", {
    auth: "Admin, SubAdmin or Clinic",
    description: "Same fields as /user/create. A Clinic token links the doctor to that clinic.",
    body: body({
        ...PROFILE_FIELDS,
        role: d(en("User", "Doctor"), "Default User"),
        password: d(STR, "Login password for doctors", { format: "password" }),
        specialization: d(STR, "JSON array of specialisation ids"),
    }, ["name", "mobile"], { multipart: true, files: PROFILE_FILES }),
}));
const updateProfileBody = body({ ...PROFILE_FIELDS, password: d(STR, "Admin only; empty keeps the current password", { format: "password" }), is_verified: d(BOOLSTR, "Admin only") },
    ["name", "email"], { multipart: true, files: PROFILE_FILES });
add("/user/update", "put", op(T_USER, "Update my profile", { body: updateProfileBody, description: "Role, password, verification and clinic can't be changed here." }));
add("/user/update/{id}", "put", op(T_USER, "Update another account", {
    auth: "Admin, SubAdmin (any user) or Clinic (its own doctors)", params: [p("id")], body: updateProfileBody,
}));
add("/user/all", "get", op(T_USER, "List users / doctors / clinics", {
    auth: false,
    params: [
        q("type", en("User", "Doctor", "Clinic"), "Role to list"),
        q("keyword", STR, "Name, email or mobile"), q("id", ID), q("url", STR, "Slug"),
        q("name"), q("email"), q("mobile"), q("status", STR),
        q("createdFrom", DATE), q("createdTo", DATE),
        q("hasAppointments", BOOLSTR), q("noAppointments", BOOLSTR), q("hasMedicalTest", BOOLSTR), q("noMedicalTest", BOOLSTR),
        q("latitude", NUM), q("longitude", NUM), q("maxDistance", INT, "Metres, default 5000"),
        q("sort", STR, "Field, default updatedAt"), q("order", en("ASC", "DESC")),
        q("exportdata", BOOLSTR, "true = no paging"),
        ...PAGE,
    ],
}));
add("/user/delete/{id}", "delete", op(T_USER, "Delete (soft) an account", { auth: ADMIN, params: [p("id")] }));
add("/user/hearing-medical-report", "get", op(T_USER, "List my uploaded hearing reports", {
    params: [q("user", ID, "Admin only: whose reports")],
}));
add("/user/hearing-medical-report", "post", op(T_USER, "Upload an outside hearing report (PDF) with the RT / LT values", {
    description: "Send the hearing level of each ear read from the report. At least one of right_ear_db, left_ear_db or hl_degree is required; without hl_degree it is the average of the ears.",
    body: body({
        session_id: d(ID, "Test session"),
        right_ear_db: d(NUM, "Right ear (RT) dB HL, -10 to 120", { minimum: -10, maximum: 120, example: 45 }),
        left_ear_db: d(NUM, "Left ear (LT) dB HL, -10 to 120", { minimum: -10, maximum: 120, example: 50 }),
        hl_degree: d(NUM, "Overall hearing loss (dB HL). Optional when an ear value is sent"),
        description: STR,
        user: d(ID, "Admin only: upload for this user"),
    }, ["session_id", "file"], { multipart: true, files: { file: "PDF report" } }),
}));
add("/user/deletePrescription/{id}", "delete", op(T_USER, "Delete one of my uploaded reports", { params: [p("id")] }));
add("/user/start-test", "get", op(T_USER, "Start a new hearing-test session", { description: "Returns the new session.", params: [q("for_self", en("Yes", "No"), "No = the test is for someone else. Default Yes")] }));
add("/user/get-test-session", "get", op(T_USER, "Get one of my test sessions", { params: [qr("session_id", ID)] }));
add("/user/group-difficulty", "post", op(T_USER, "Save the hearing-difficulty group answer", {
    body: body({ session_id: ID, group: d(ID, "Group (Setting id)") }, ["group"]),
}));
add("/user/group-difficulty", "get", op(T_USER, "Get saved group / difficulty answers", {
    params: [q("user", ID), q("group", ID), q("difficulty", ID)],
}));
add("/user/ear-medical-report", "get", op(T_USER, "Hearing report for a session", {
    description: "`hhie` = HHIE questionnaire result: { score, max, answered, total_questions, complete, version (HHIE-S 10 questions / HHIE 25), category: No handicap | Mild | Moderate | Severe, label } (null when not answered). HHIE-S bands: 0-8 none, 10-16 mild, 18-24 moderate, 26-40 severe; HHIE: 0-16, 18-30, 32-42, 44-100. Answers score No 0, Sometimes 2, Yes 4. Per-ear level = average of 500 / 1000 / 2000 Hz from the in-app test (all tested frequencies if those are missing); if the ear wasn't tested, the RT / LT values of an uploaded report. `hearingSource` says which (pta_test, uploaded_report, mixed, none); `separate_category.leftEar.available` / `rightEar.available` are false when there is no data (averageDecibal is then 0).",
    params: [qr("session_id", ID)],
}));
add("/user/filter-selection", "post", op(T_USER, "Save a product-suggestion filter answer", {
    body: body({ session_id: ID, key_name: d(STR, "Form key"), value: d(STR, "Selected value (or id)") }, ["key_name", "value"]),
}));
add("/user/sessions", "get", op(T_USER, "Test sessions of a user", {
    description: "Doctors may only read sessions of their own patients.",
    params: [qr("user_id", ID)],
}));

/* ---------- Admin */
add("/admin/dashboard", "get", op("Admin", "Admin dashboard counters", { auth: STAFF }));

/* ---------- Doctors */
const T_DOC = "Doctors";
const DOCTOR_LIST_Q = [
    q("id", ID), q("url", STR, "Doctor slug"), q("keyword"), q("clinic", ID, "Doctors working at this clinic"), q("clinic_slug"),
    q("category", STR, "Service ids, comma separated"), q("specility", STR, "Specialisation ids, comma separated"),
    q("languages", STR, "Comma separated"), q("mode", STR, "Clinic, Online, Home (comma separated)"),
    q("is_verified", BOOLSTR, "Staff only; public lists show verified doctors"),
    q("sortBy", STR, "Field, e.g. createdAt"), q("order", en("ASC", "DESC")), ...PAGE,
];
add("/doctor", "get", op(T_DOC, "Public doctor list", { auth: false, params: DOCTOR_LIST_Q }));
add("/doctor/all", "get", op(T_DOC, "Doctor list for panels (includes unverified)", { params: DOCTOR_LIST_Q }));
add("/doctor/specility/{doctor_id}", "post", op(T_DOC, "Add a specialisation to a doctor", {
    auth: "Admin, Clinic or the doctor", params: [p("doctor_id")], body: body({ spcility_id: d(ID, "Specialisation id (field name as used by the app)") }, ["spcility_id"]),
}));
add("/doctor/specility/{doctor_id}", "get", op(T_DOC, "A doctor's specialisations", { params: [p("doctor_id")] }));
add("/doctor/handle-verify/{id}", "put", op(T_DOC, "Toggle doctor verified", { auth: "Admin or Clinic (own doctors)", params: [p("id")] }));
add("/doctor/delete/{id}", "delete", op(T_DOC, "Delete a doctor", { auth: "Admin", params: [p("id")] }));

/* ---------- Clinics */
const T_CLINIC = "Clinics";
const CLINIC_Q = [q("id", ID), q("url", STR, "Slug"), q("category", STR, "Service ids, comma separated"), q("state", ID), q("city"),
    q("for_booking", BOOLSTR, "Only clinics with doctors offering `category`"), ...PAGE];
add("/clinic", "get", op(T_CLINIC, "Clinics (panel)", { params: CLINIC_Q, description: "A Clinic token sees only itself." }));
add("/clinic/all", "get", op(T_CLINIC, "Public clinic list (verified)", { auth: false, params: CLINIC_Q }));
add("/clinic/register", "post", op(T_CLINIC, "Create / update a clinic", {
    auth: ADMIN,
    body: body({
        id: d(ID, "Existing clinic id when updating"), name: STR, mobile: d(STR, "10 digits", { pattern: "^\\d{10}$" }), email: d(STR, "", { format: "email" }),
        password: d(STR, "Clinic login password", { format: "password" }), address: STR, state: ID, city: STR, pincode: STR, about_yourself: STR,
        category: d(STR, "Service ids as JSON array"),
    }, ["name", "mobile"], { multipart: true, files: PROFILE_FILES }),
}));
add("/clinic/auth", "post", op(T_CLINIC, "Clinic login", {
    auth: false, description: "Rate limited 10 / 15 min.",
    body: body({ email: d(STR, "", { format: "email" }), password: d(STR, "", { format: "password" }) }, ["email", "password"]),
}));
add("/clinic/verify/{id}", "get", op(T_CLINIC, "Toggle clinic verified", { auth: ADMIN, params: [p("id")] }));

/* ---------- Slots & schedule */
const T_SLOT = "Slots & Schedule";
add("/slot", "post", op(T_SLOT, "Create / replace a doctor's schedule at a clinic", {
    auth: "Admin, SubAdmin, Clinic or Doctor",
    description: [
        "Replaces the doctor's existing slots at that clinic on the chosen days.",
        "A doctor can't be at two clinics at the same time: overlapping days are refused (409).",
        "No slots are made inside `breaks`; after a break slots restart exactly when it ends.",
    ].join(" "),
    body: body({
        clinic_id: d(ID, "Clinic. Doctors with one clinic may omit it; Clinic tokens use their own"),
        doctor: d(ID, "Doctor (Admin / Clinic tokens). Doctors use their own"),
        dayname: d({ oneOf: [en(..."Sunday Monday Tuesday Wednesday Thursday Friday Saturday".split(" ")), arr(STR)] }, "Weekday or list of weekdays. Required unless `date` is sent"),
        date: d(DATE, "Make a schedule for one date only (overrides the weekly one that day)"),
        start_time: d(TIME, "Day starts"),
        end_time: d(TIME, "Day ends", { example: "14:00" }),
        duration: d(INT, "Minutes per patient, 5-240", { minimum: 5, maximum: 240, example: 15 }),
        gap: d(INT, "Minutes between patients, 0-240", { minimum: 0, maximum: 240, example: 0 }),
        breaks: d(arr({ type: "object", required: ["start", "end"], properties: { start: TIME, end: d(TIME, "", { example: "13:00" }) } }),
            "Breaks inside the day (max 10, must not overlap). May be sent as a JSON string", { example: [{ start: "12:00", end: "13:00" }] }),
        applyAllDoctors: d(BOOL, "Admin / Clinic: apply to every doctor of clinic_id"),
        applyAllClinicAllDoctors: d(BOOL, "Admin: apply to every doctor at their primary clinic"),
    }, ["start_time", "end_time", "duration"]),
}));
add("/slot", "get", op(T_SLOT, "Slots of a doctor / clinic for a date", {
    description: "A slot is `blocked` when the doctor is busy then anywhere (any clinic, online or in clinic). Doctor tokens always see their own slots; Clinic tokens their clinic. Returns success 0 + `isholiday` when the doctor is on leave.",
    params: [q("date", DATE, "Default today (IST)"), q("doctor", ID, "Required unless clinic is given"), q("clinic", ID, "Required unless doctor is given")],
}));
add("/slot/find", "get", op(T_SLOT, "Slots for booking (app)", {
    auth: "optional", description: "Same as GET /slot. Booking details are only included for staff tokens.",
    params: [q("date", DATE, "Default today (IST)"), q("doctor", ID, "Required unless clinic is given"), q("clinic", ID, "Required unless doctor is given")],
}));
add("/slot/next", "get", op(T_SLOT, "First free time of doctors at each of their clinics", {
    auth: false, description: "One row per doctor and clinic: `{ doctor, clinic, date, start_time, end_time }`. Clinics without timings, or with nothing free in the period, are left out.",
    params: [qr("doctor", STR, "Doctor id, or up to 50 ids separated by commas"), q("days", INT, "Days to look ahead from today, 1-31. Default 14")],
}));
add("/slot/schedule", "get", op(T_SLOT, "Weekly timings per clinic and weekday (with breaks)", {
    auth: "Admin, SubAdmin, Clinic or Doctor",
    params: [q("doctor", ID, "Required for Admin / Clinic tokens"), q("clinic", ID)],
}));
add("/slot/schedule", "delete", op(T_SLOT, "Remove one weekday from a clinic schedule", {
    auth: "Admin, SubAdmin, Clinic or Doctor",
    body: body({ dayname: en(..."Sunday Monday Tuesday Wednesday Thursday Friday Saturday".split(" ")), clinic_id: ID, doctor: d(ID, "Admin / Clinic tokens") }, ["dayname"]),
}));
add("/slot/holiday", "post", op(T_SLOT, "Mark a leave day", {
    auth: "Admin, SubAdmin, Clinic or Doctor",
    description: "Without `clinic` the doctor is on leave at every clinic. Existing appointments are not cancelled; the response counts them.",
    body: body({ date: DATE, clinic: d(ID, "Leave at this clinic only"), doctor: d(ID, "Required for Admin; Clinic tokens: one of their doctors") }, ["date"]),
}));
add("/slot/block", "post", op(T_SLOT, "Block a slot or a time range on one date", {
    auth: "Admin, SubAdmin, Clinic or Doctor",
    description: "Send `slot` to block one weekly slot, or start_time + end_time to block a range. Blocked time can't be booked online or at any clinic. Refused (409) if already booked.",
    body: body({
        date: DATE,
        slot: d(ID, "Weekly slot id (option 1)"),
        start_time: d(TIME, "Range start (option 2)"), end_time: d(TIME, "Range end (option 2)", { example: "12:30" }),
        clinic_id: d(ID, "Range blocks: clinic (doctors with several clinics)"), doctor: d(ID, "Range blocks by Admin / Clinic"),
    }, ["date"]),
}));
add("/slot/un-block", "post", op(T_SLOT, "Remove a block or leave entry", {
    auth: "Admin, SubAdmin, Clinic or Doctor", description: "Refused (409) when an active booking uses it.",
    body: body({ blocked_id: d(ID, "`blocked_id` from GET /slot, or the leave id") }, ["blocked_id"]),
}));

/* ---------- Bookings */
const T_BOOK = "Bookings";
add("/booking", "post", op(T_BOOK, "Book a slot (patient app)", {
    auth: "User",
    description: "The slot is blocked on the doctor's whole timeline (every clinic and mode). The fee comes from the doctor. With a fee: status `pending`, payment `Pending`, and the time is released when it is not paid before `pay_before`. Free: `booked` at once. Sending the same `request_key` again returns the same booking.",
    body: body({
        service: d(ID, "Service (Setting id)"), clinic_id: ID, doctor_id: ID, slot_id: d(ID, "Slot from GET /slot/find"), booking_date: DATE,
        mode: d(en("Online", "Clinic", "Home"), "Default Online"), language: STR, address: d(STR, "Home visits"), notes: STR, request_key: d(STR, "Random text, new for every booking"),
    }, ["service", "clinic_id", "doctor_id", "slot_id", "booking_date"]),
}));
add("/booking/manual", "post", op(T_BOOK, "Create an appointment without payment (staff)", {
    auth: "Admin, SubAdmin, Clinic or Doctor",
    description: "Pick a slot (slot_id) or any free time (start_time + end_time / duration). Patient: existing `patient_id` or a new `patient` (registered by mobile). Saved as `booked`, payment `Not required`.",
    body: body({
        doctor_id: d(ID, "Required for Admin / Clinic tokens"),
        patient_id: d(ID, "Existing patient. Or send `patient`"),
        patient: { type: "object", description: "New patient (when no patient_id)", required: ["name", "mobile"], properties: { name: STR, mobile: d(STR, "", { pattern: "^\\d{10}$" }), gender: en("Male", "Female", "Other"), dob: DATE } },
        date: d(DATE, "Or `booking_date`"), booking_date: DATE,
        ...SLOT_TIME_CHOICE,
        clinic_id: d(ID, "Required for Clinic / Home mode with a custom time"),
        mode: d(en("Clinic", "Online", "Home"), "Default Clinic"), service: ID, notes: STR, language: STR, address: STR,
    }, ["date"]),
}));
add("/booking", "get", op(T_BOOK, "List bookings", {
    description: "Users see their own, doctors theirs, clinics their clinic's. Times are IST strings. Each row has `can_reschedule`, `can_cancel` (with the reason in `reschedule_info` / `cancel_info` when not), `can_pay` and (patients) `reschedule_until`.",
    params: [
        q("id", ID), q("date", DATE, "booking_date"), q("when", en("upcoming", "past", "cancelled"), "Tabs of the app, sorted by time"),
        q("filters", STR, 'JSON. Allowed keys: status, payment_status, mode, user, doctor, clinic, service, manual_booking_id, bill_no, is_rescheduled, created_by_role (equality or {"$regex":"x"}), start_at / booking_date / createdAt ({"$gte":..,"$lte":..})'),
        ...PAGE,
    ],
}));
add("/booking/update", "put", op(T_BOOK, "Reschedule a booking", {
    description: "Patients may reschedule only their own **paid** bookings (payment_status Success), only until 24 hours before the appointment (403 otherwise), and must pick a slot. Staff may use a custom time, another clinic of the doctor, or (Admin/Clinic) another doctor. Every move sets is_rescheduled, increments reschedule_count and adds to reschedule_history.",
    body: body({
        booking_id: ID, booking_date: d(DATE, "New date (or `date`)"), date: DATE,
        ...SLOT_TIME_CHOICE,
        clinic_id: ID, doctor_id: d(ID, "Admin / Clinic only"), mode: en("Clinic", "Online", "Home"), reason: d(STR, "Shown in the history (max 500)"),
    }, ["booking_id"]),
}));
add("/booking/cancel", "put", op(T_BOOK, "Cancel a booking", {
    description: "Frees the time again. A patient can cancel only while the appointment is not paid (403 otherwise). When staff cancel a paid appointment, its payment is listed with `needs_refund`.",
    body: body({ booking_id: ID, reason: d(STR, "Staff only") }, ["booking_id"]),
}));
add("/booking/update-payment-status/{orderId}", "get", op(T_BOOK, "Refresh payment status from Razorpay (older apps)", { description: "Own orders only. New apps use /payment/status/{bookingId}.", params: [p("orderId", "Razorpay order id")] }));

/* ---------- Notifications */
const T_NOTE = "Notifications";
const NOTE_READ = { description: "`{ id }` for one, `{ all: true }` for all. Returns how many are left.", body: body({ id: ID, all: d({ type: "boolean" }, "All of them") }) };
const NOTE_LIST = [q("unread", en("true"), "Only the ones not read yet"), ...PAGE];
add("/notification", "get", op(T_NOTE, "My notifications", { description: "For app users, therapists and admins. `link.screen`: hearing_test, questionnaire, speech_report, user or doctor, with `link.id`. Made automatically: welcome (account created), finished test (also for the patient's therapists and the admins), PDF downloaded, new account (admins).", params: NOTE_LIST }));
add("/notification/unread", "get", op(T_NOTE, "Number of unread notifications"));
add("/notification/read", "put", op(T_NOTE, "Mark as read", NOTE_READ));
add("/notification/audience", "get", op(T_NOTE, "How many people would get a message", { auth: "Admin or SubAdmin", params: [qr("audience", en("users", "therapists", "everyone"))] }));
add("/notification/send", "post", op(T_NOTE, "Send a custom notification", {
    auth: "Admin or SubAdmin", description: "The same `request_key` never sends twice.",
    body: body({ audience: en("selected", "users", "therapists", "everyone"), receivers: d(arr(ID), "For `selected`: users or therapists, up to 500"), title: d(STR, "Up to 100 letters"), body: d(STR, "Up to 1000 letters"), request_key: d(STR, "Random text, new for every message") }, ["audience", "title", "body", "request_key"]),
}));
add("/notification/sent", "get", op(T_NOTE, "Sent notifications", { auth: STAFF, description: "With the number of receivers (`total`) and how many have read it (`read`).", params: PAGE }));

/* ---------- Payments */
const T_PAY = "Payments";
const PAY_Q = [
    q("status", en("created", "paid", "cancelled", "refunded"), "Staff only"), q("needs_refund", en("true"), "Staff only: money that has to be returned"), q("booking", ID, "One appointment"), q("user", ID, "Staff only"),
    q("keyword", STR, "Staff only: name, mobile, booking number, bill number, order or payment id"), q("from", DATE, "Staff only"), q("to", DATE, "Staff only"),
];
add("/payment/order", "post", op(T_PAY, "Start paying for an appointment", {
    description: "Returns the open Razorpay order of the booking, or creates it. Calling it again never creates a second one. Open `path` (relative to this server) in the browser to pay.",
    body: body({ booking_id: ID }, ["booking_id"]),
}));
add("/payment/status/{bookingId}", "get", op(T_PAY, "Has my appointment been paid?", { description: "Asks Razorpay at most every 8 seconds, so it also works without the webhook.", params: [p("bookingId")] }));
add("/payment", "get", op(T_PAY, "Payment history", { description: "Patients get their own, staff all. `attempts` holds every try, also the failed ones. Amounts are in rupees.", params: [...PAY_Q, ...PAGE] }));
add("/payment/export", "get", op(T_PAY, "Export payments (Excel)", { auth: STAFF, params: PAY_Q, responses: XLSX_RESPONSE }));
add("/payment/checkout/{key}", "get", op(T_PAY, "Checkout page (HTML)", { auth: false, params: [p("key", "From /payment/order")] }));
add("/payment/checkout/{key}", "post", op(T_PAY, "Result of the Razorpay window", {
    auth: false, description: "Sent by the checkout page. The signature is checked, then the payment is read from Razorpay.", params: [p("key", "From /payment/order")],
    body: body({ razorpay_order_id: STR, razorpay_payment_id: STR, razorpay_signature: STR }, ["razorpay_order_id", "razorpay_payment_id", "razorpay_signature"]),
}));
add("/payment/webhook", "post", op(T_PAY, "Razorpay webhook", {
    auth: false, description: "Only for Razorpay. Needs `X-Razorpay-Signature` (secret: RAZORPAY_WEBHOOK_SECRET). An event with a known `x-razorpay-event-id` is not handled twice.",
}));

/* ---------- Doctor panel */
const T_DP = "Doctor panel";
add("/doctor-panel/notifications", "get", op(T_DP, "My notifications", { params: NOTE_LIST }));
add("/doctor-panel/notifications/unread", "get", op(T_DP, "Number of unread notifications"));
add("/doctor-panel/notifications/read", "put", op(T_DP, "Mark as read", NOTE_READ));
const DOC = "Doctor";
const APPT_FILTERS = [
    q("status", STR, "pending, booked, Completed, Cancelled, No-Show"), q("payment_status"), q("mode", en("Clinic", "Online", "Home")),
    q("from", DATE), q("to", DATE), q("keyword", STR, "Patient name / mobile / id, booking id, bill no"), q("patient", ID),
    q("clinic", ID), q("rescheduled", en("1"), "1 = only rescheduled"), q("sort", en("asc", "desc")),
];
add("/doctor-panel/dashboard", "get", op(T_DP, "Dashboard numbers", { auth: DOC }));
add("/doctor-panel/clinics", "get", op(T_DP, "My clinics (primary first)", { auth: DOC }));
add("/doctor-panel/patient-lookup", "get", op(T_DP, "Find a patient by exact mobile", { auth: DOC, description: "Rate limited 30 / min.", params: [qr("mobile", d(STR, "", { pattern: "^\\d{10}$" }))] }));
add("/doctor-panel/appointments", "get", op(T_DP, "My appointments", { auth: DOC, params: [...APPT_FILTERS, ...PAGE] }));
add("/doctor-panel/appointments", "post", op(T_DP, "Create an appointment (no payment)", {
    auth: DOC, description: "Same rules as POST /booking/manual.",
    body: body({
        patient_id: d(ID, "Existing patient. Or send `patient`"),
        patient: { type: "object", required: ["name", "mobile"], properties: { name: STR, mobile: d(STR, "", { pattern: "^\\d{10}$" }), gender: en("Male", "Female", "Other"), dob: DATE } },
        date: DATE, ...SLOT_TIME_CHOICE,
        clinic_id: d(ID, "One of my clinics"), mode: d(en("Clinic", "Online", "Home"), "Default Clinic"), service: ID, notes: STR,
    }, ["date"]),
}));
add("/doctor-panel/appointments/export", "get", op(T_DP, "Export appointments (Excel)", { auth: DOC, params: APPT_FILTERS, responses: XLSX_RESPONSE }));
add("/doctor-panel/appointments/{id}", "get", op(T_DP, "Appointment details (+ previous visits, prescriptions, reschedule history)", { auth: DOC, params: [p("id")] }));
add("/doctor-panel/appointments/{id}/status", "put", op(T_DP, "Change appointment status", {
    auth: DOC, params: [p("id")], body: body({ status: en("booked", "Completed", "Cancelled", "No-Show") }, ["status"]),
}));
add("/doctor-panel/appointments/{id}/reschedule", "put", op(T_DP, "Reschedule an appointment", {
    auth: DOC, params: [p("id")],
    body: body({ date: DATE, ...SLOT_TIME_CHOICE, clinic_id: ID, mode: en("Clinic", "Online", "Home"), reason: STR }, ["date"]),
}));
add("/doctor-panel/patients", "get", op(T_DP, "My patients", { auth: DOC, params: [q("keyword"), q("gender", en("Male", "Female", "Other")), ...PAGE] }));
add("/doctor-panel/patients/export", "get", op(T_DP, "Export patients (Excel)", { auth: DOC, params: [q("keyword"), q("gender")], responses: XLSX_RESPONSE }));
add("/doctor-panel/patients/{id}", "get", op(T_DP, "Patient history (visits, tests, reports, prescriptions)", { auth: DOC, params: [p("id")] }));
const TEST_Q = [q("patient", ID), q("from", DATE), q("to", DATE), q("status")];
add("/doctor-panel/hearing-tests", "get", op(T_DP, "Hearing tests of my patients", { auth: DOC, params: [...TEST_Q, ...PAGE] }));
add("/doctor-panel/hearing-tests/export", "get", op(T_DP, "Export hearing tests (Excel)", { auth: DOC, params: TEST_Q, responses: XLSX_RESPONSE }));
add("/doctor-panel/hearing-tests/{id}", "get", op(T_DP, "Hearing test with audiogram", { auth: DOC, params: [p("id")] }));
add("/doctor-panel/prescriptions/categories", "get", op(T_DP, "Prescription categories", { auth: DOC }));
add("/doctor-panel/prescriptions", "get", op(T_DP, "My prescriptions", { auth: DOC, params: [q("patient", ID), q("category", ID), q("keyword", STR, "Text search"), ...PAGE] }));
const RX_BODY = body({ user: d(ID, "Patient (must have a booking with me)"), category: d(ID, "Prescription category"), text: d(STR, "Prescription text (min 2 chars)") }, ["user", "category", "text"]);
add("/doctor-panel/prescriptions", "post", op(T_DP, "Write a prescription", { auth: DOC, body: RX_BODY }));
add("/doctor-panel/prescriptions/{id}", "put", op(T_DP, "Edit a prescription", { auth: DOC, params: [p("id")], body: RX_BODY }));
add("/doctor-panel/prescriptions/{id}", "delete", op(T_DP, "Delete a prescription", { auth: DOC, params: [p("id")] }));
add("/doctor-panel/profile", "get", op(T_DP, "My profile (with clinics)", { auth: DOC }));
add("/doctor-panel/profile", "put", op(T_DP, "Update my profile", {
    auth: DOC,
    body: body({
        name: STR, gender: en("Male", "Female", "Other"), dob: DATE, address: STR, about_yourself: STR, experience: STR,
        educational_qualification: STR, languages: d(arr(STR), "Repeat the field"), mode: d(arr(en("Clinic", "Online", "Home")), "Repeat the field"), pincode: STR,
    }, [], { multipart: true, files: { profile_image: "Profile photo" } }),
}));
add("/doctor-panel/change-password", "put", op(T_DP, "Change my password", {
    auth: DOC, description: "Rate limited 5 / 15 min. New password: 8+ characters with a letter and a number.",
    body: body({ current_password: d(STR, "", { format: "password" }), new_password: d(STR, "", { format: "password", minLength: 8 }) }, ["current_password", "new_password"]),
}));

/* ---------- Prescriptions (legacy app API) */
const T_RX = "Prescriptions";
add("/prescription/category", "get", op(T_RX, "Prescription categories (sorted by order)", {
    description: "Without page/perPage the full list is returned. Each row has `used` = number of prescriptions in it.",
    params: [q("keyword", STR, "Title search"), q("id", ID), ...PAGE_OPTIONAL],
}));
const RXCAT_BODY = body({ title: d(STR, "2-100 characters, unique", { minLength: 2, maxLength: 100 }), order: d(INT, "Position in the list (0 or more). Default: at the end", { minimum: 0 }) }, ["title"]);
add("/prescription/category", "post", op(T_RX, "Create category", { auth: ADMIN, body: RXCAT_BODY }));
add("/prescription/category/update/{id}", "put", op(T_RX, "Update category", { auth: ADMIN, params: [p("id")], body: RXCAT_BODY }));
add("/prescription/category/delete/{id}", "delete", op(T_RX, "Delete category", { auth: ADMIN, params: [p("id")], description: "Refused (409) while prescriptions use it." }));
add("/prescription", "get", op(T_RX, "List prescriptions", { params: [q("user", ID), q("doctor", ID)], description: "Users see their own; doctors theirs." }));
const RX2 = body({ user: d(ID, "Patient"), category: ID, text: STR }, ["user", "category", "text"]);
add("/prescription", "post", op(T_RX, "Write a prescription", { auth: "Doctor or Admin", body: RX2 }));
add("/prescription/update/{id}", "put", op(T_RX, "Update a prescription", { auth: "Doctor or Admin", params: [p("id")], body: RX2 }));
add("/prescription/delete/{id}", "delete", op(T_RX, "Delete a prescription", { auth: "Doctor or Admin", params: [p("id")] }));

/* ---------- Hearing tests */
const T_TEST = "Hearing tests";
add("/ear-test", "get", op(T_TEST, "List ear (PTA) tests", {
    params: [q("id", ID), q("user", ID, "Staff only"), q("status"), q("for_self", en("Yes", "No")), q("created_from", DATE), q("created_to", DATE), q("page", INT), q("limit", INT)],
}));
add("/ear-test", "post", op(T_TEST, "Start an ear test", {
    description: "for_self = No registers the patient (name + mobile required) or reuses the account with that mobile. All answers and reports of the session then belong to that person.",
    body: body({
        session_id: ID, for_self: en("Yes", "No"),
        name: d(STR, "for_self = No"), mobile: d(STR, "for_self = No"), gender: STR, dob: DATE, profession: STR, marital_status: STR,
        address: STR, state: ID, city: STR, about_yourself: STR, relation: d(STR, "for_self = No, e.g. Father"),
    }, ["session_id", "for_self"]),
}));
add("/ear-test/ear-update/{id}", "put", op(T_TEST, "Save one ear's results", {
    params: [p("id")],
    body: body({
        session_id: ID, ear: en("left_ear", "right_ear"),
        eardata: d(arr({ type: "object", required: ["frequency", "decibal"], properties: { frequency: d(NUM, "Hz: 125, 250, 500, 750, 1000, 1500, 2000, 3000, 4000, 6000, 8000 (kHz values like 0.5 or 6 are converted)", { example: 1000 }), decibal: d(NUM, "dB HL, -10 to 120", { example: 25 }) } }), "Non-empty. A frequency sent again replaces its old value"),
    }, ["session_id", "ear", "eardata"]),
}));
add("/test-attempt", "post", op(T_TEST, "Save / update a questionnaire answer", {
    body: body({ session_id: ID, test_name: d(ID, "Test (Setting id)"), question: d(ID, "Test question"), selectedOption: d(ID, "Option id of the question"), user: d(ID, "Admin only") },
        ["session_id", "test_name", "question", "selectedOption"]),
}));
add("/test-attempt", "get", op(T_TEST, "List questionnaire answers", {
    params: [q("id", ID), q("user", ID), q("question", ID), q("test_name", ID), q("sortBy"), q("sortOrder", en("asc", "desc")), ...PAGE],
}));
add("/test-attempt/{id}", "delete", op(T_TEST, "Delete an answer", { params: [p("id")] }));
const RESP_Q = [q("keyword", STR, "Patient name / mobile / patient ID, or session code"), q("user", ID), q("test_name", ID, "Only sessions with answers to this questionnaire"), q("from", DATE), q("to", DATE)];
add("/test-attempt/my-responses", "get", op(T_TEST, "Questionnaires of the logged-in user (app profile)", {
    description: "Sessions taken by the user, and sessions someone else took for the user. `user` = account the test was taken from, `patient` = person tested (null when no details were given), `for_self` Yes | No, `relation`. Also questionnaires answered, HHIE and lifestyle group.",
    params: PAGE,
}));
add("/test-attempt/my-responses/{id}", "get", op(T_TEST, "One session of the logged-in user: questions + answers, HHIE, hearing level, lifestyle group", { params: [p("id", "Test session id")] }));
add("/test-attempt/responses", "get", op(T_TEST, "Questionnaire responses grouped by test session (admin)", {
    auth: STAFF, description: "Sessions with at least one answer, ear test or uploaded report, newest first. Each row: patient, questionnaires answered (with counts), HHIE, lifestyle group, hearing test / report flags.",
    params: [...RESP_Q, ...PAGE],
}));
add("/test-attempt/responses/tests", "get", op(T_TEST, "Questionnaires that have answers (for filters)", { auth: STAFF }));
add("/test-attempt/responses/export", "get", op(T_TEST, "Export every answer (Excel, one row per answer)", { auth: STAFF, params: RESP_Q, responses: XLSX_RESPONSE }));
add("/test-attempt/responses/{id}", "get", op(T_TEST, "One session: all questions + answers per questionnaire, HHIE, hearing level, lifestyle group, product filters, suggestion answers, uploaded reports", { auth: STAFF, params: [p("id", "Test session id")] }));
add("/test-question", "get", op(T_TEST, "Test questions (cached 5 min, cleared on any question / setting / form-key change)", {
    auth: false, params: [q("id", ID), q("test_name", ID), q("test_for", en("All", "Adult", "Children")), q("keyword"), ...PAGE_OPTIONAL],
}));
const TQ_BODY = body({
    question: d(STR, "Min 3 characters"), test_name: d(ID, "Test (Setting id)"), test_for: d(en("All", "Adult", "Children"), "Default All"),
    option_key: d(ID, "Form key whose settings are the options. Or send `options`"),
    options: d(arr({ oneOf: [STR, { type: "object", properties: { option: STR } }] }), "At least 2 when no option_key"),
}, ["question", "test_name"]);
add("/test-question", "post", op(T_TEST, "Create a test question", { auth: ADMIN, body: TQ_BODY }));
add("/test-question/update/{id}", "put", op(T_TEST, "Update a test question", { auth: ADMIN, params: [p("id")], body: TQ_BODY }));
add("/test-question/delete/{id}", "delete", op(T_TEST, "Delete a test question", { auth: ADMIN, params: [p("id")] }));
add("/test-question/show/{id}", "get", op(T_TEST, "One test question", { auth: false, params: [p("id")] }));
add("/test-question/filter", "get", op(T_TEST, "Product-suggestion filter questions", {
    auth: false, description: "With session_id: refreshes the session's report filters (saved only when changed) and returns the user's selections plus `hhie`. Cached 5 minutes; edits to questions / settings show at once.",
    params: [q("session_id", ID)],
}));

/* ---------- Speech therapy & language reports */
const T_SPEECH = "Speech & language reports";
const SEVERITY = en("Not assessed", "No concern", "Mild", "Moderate", "Severe");
const SR_TYPE = en("language", "therapy");
const SR_Q = [
    q("type", SR_TYPE, "language = Language Assessment, therapy = one Speech Therapy session"),
    q("source", en("auto", "upload", "staff"), "auto = made from the app questionnaire, upload = file from the patient, staff = written by a therapist"),
    q("status", en("screening", "reviewed"), "screening = not checked by a therapist yet"),
    q("user", ID, "One patient"), q("keyword", STR, "Patient name / mobile / patient ID, or report number"), q("from", DATE, "Report date from"), q("to", DATE, "Report date to"),
];
const SR_FIELDS = {
    title: STR,
    report_date: d(DATE, "Not in the future. Default: today, or the session date"),
    person: { type: "object", description: "Printed on the report. Default: from the patient's account", properties: { name: STR, age: d(INT, "0-119"), gender: STR } },
    diagnosis: STR,
    recommendations: d(STR, "Advice, one point per line"),
    test_used: d(STR, "language only"),
    sections: d(arr({
        type: "object", required: ["key"],
        properties: { key: en("understanding", "expression", "speech_sounds", "fluency", "voice", "social", "swallowing", "development"), severity: SEVERITY, note: STR },
    }), "language only. Areas that are not sent stay unchanged"),
    therapy: {
        type: "object", description: "therapy only",
        properties: {
            session_no: d(INT, "Default: next number of the patient"), session_date: d(DATE, "Default: today"), duration_min: d(INT, "1-600"), goals: STR, activities: STR,
            progress_percent: d(INT, "0-100"), observations: STR, home_practice: STR, next_session: DATE,
        },
    },
};
const SR_DOCTOR = { doctor: d(ID, "Therapist / doctor on the report (admin only; empty string removes it). The clinic follows from the doctor") };
const SR_VERSION = { updatedAt: d(DATETIME, "`updatedAt` of the report you loaded. Sends 409 when somebody changed it meanwhile") };
const SR_NEW = { type: SR_TYPE, user: d(ID, "Patient") };
const PDF_RESPONSE = { 200: { description: "PDF file", content: { "application/pdf": { schema: FILE } } }, default: { $ref: "#/components/responses/Error" } };
add("/speech-report/mine", "get", op(T_SPEECH, "Reports of the logged-in user, newest first", { params: PAGE }));
add("/speech-report/from-session", "post", op(T_SPEECH, "Language Assessment Report from the answers of the speech questionnaire", {
    description: "Call it when the speech test is finished. Calling it again refreshes the report until a therapist has reviewed it. 422 when no speech question was answered.",
    body: body({ session_id: d(ID, "Test session (own)"), person_name: d(STR, "Name, when the test was for someone else"), person_age: d(INT, "Age, when the test was for someone else") }, ["session_id"]),
}));
add("/speech-report/upload", "post", op(T_SPEECH, "Upload a report the patient already has", {
    description: "At most 30 per hour.",
    body: body({ type: SR_TYPE, title: STR, report_date: d(DATE, "Default today"), for_self: d(en("Yes", "No"), "Default Yes"), person_name: d(STR, "Required when for_self is No"), person_age: INT }, ["type", "file"], { multipart: true, files: { file: "PDF, JPG or PNG, at most 20 MB" } }),
}));
add("/speech-report", "get", op(T_SPEECH, "All reports (admin panel)", { auth: STAFF, params: [...SR_Q, ...PAGE] }));
add("/speech-report", "post", op(T_SPEECH, "Write a report for a patient", { auth: ADMIN, body: body({ ...SR_NEW, ...SR_FIELDS, ...SR_DOCTOR }, ["type", "user"]) }));
add("/speech-report/export", "get", op(T_SPEECH, "Export reports (Excel)", { auth: STAFF, params: SR_Q, responses: XLSX_RESPONSE }));
add("/speech-report/next-session", "get", op(T_SPEECH, "Next therapy session number and the last goals of a patient", { auth: STAFF, params: [qr("user", ID)] }));
add("/speech-report/{id}", "get", op(T_SPEECH, "One report", { description: "For the patient, staff, and doctors the patient has booked. `can_edit`, `can_delete` and `has_pdf` say what this account may do. `history` is sent to staff and doctors only.", params: [p("id")] }));
add("/speech-report/{id}", "put", op(T_SPEECH, "Edit a report (marks it as reviewed)", {
    auth: "Admin, SubAdmin or Doctor (own patients)", description: "Send only what changes. Every change is kept in `history`. The questionnaire result stays in `sections[].screening`.", params: [p("id")], body: body({ ...SR_FIELDS, ...SR_DOCTOR, ...SR_VERSION }),
}));
add("/speech-report/{id}", "delete", op(T_SPEECH, "Delete a report", { description: "Admin and SubAdmin: any. Doctor: reports he wrote. Patient: own upload that is not reviewed.", params: [p("id")] }));
add("/speech-report/{id}/pdf", "get", op(T_SPEECH, "Report as PDF", { params: [p("id")], responses: PDF_RESPONSE }));
add("/speech-report/{id}/pdf-link", "get", op(T_SPEECH, "Download link for the phone's browser", { description: "`data.path` is relative to this server and works for 10 minutes without a login.", params: [p("id")] }));
add("/speech-report/pdf/{key}", "get", op(T_SPEECH, "Report as PDF with a key from pdf-link", { auth: false, params: [p("key", "Key from pdf-link")], responses: PDF_RESPONSE }));
add("/doctor-panel/speech-reports", "get", op(T_SPEECH, "Reports of my patients", { auth: DOC, params: [...SR_Q, ...PAGE] }));
add("/doctor-panel/speech-reports", "post", op(T_SPEECH, "Write a report for my patient", { auth: DOC, body: body({ ...SR_NEW, ...SR_FIELDS }, ["type", "user"]) }));
add("/doctor-panel/speech-reports/export", "get", op(T_SPEECH, "Export reports of my patients (Excel)", { auth: DOC, params: SR_Q, responses: XLSX_RESPONSE }));
add("/doctor-panel/speech-reports/next-session", "get", op(T_SPEECH, "Next therapy session number and the last goals of my patient", { auth: DOC, params: [qr("user", ID)] }));
add("/doctor-panel/speech-reports/{id}", "get", op(T_SPEECH, "One report of my patient", { auth: DOC, params: [p("id")] }));
add("/doctor-panel/speech-reports/{id}", "put", op(T_SPEECH, "Edit a report of my patient (not one of another doctor)", { auth: DOC, params: [p("id")], body: body({ ...SR_FIELDS, ...SR_VERSION }) }));
add("/doctor-panel/speech-reports/{id}", "delete", op(T_SPEECH, "Delete a report I wrote", { auth: DOC, params: [p("id")] }));
add("/doctor-panel/speech-reports/{id}/pdf", "get", op(T_SPEECH, "Report as PDF", { auth: DOC, params: [p("id")], responses: PDF_RESPONSE }));

/* ---------- Suggestion questions */
const T_SUG = "Suggestion questions";
const SQ_BODY = body({
    question: STR, step: INT, type: en("Primary", "Secondary"), key: STR, hasFollowup: BOOL,
    parent_question: d(ID, "Secondary questions: the Primary question"), parent_answer: d(STR, "Secondary questions: answer that leads here"),
    options: arr({ type: "object", properties: { label: STR, value: STR } }),
}, ["question", "step", "type"]);
add("/suggestion", "get", op(T_SUG, "Suggestion questions", { auth: false, params: [q("id", ID), q("type", en("Primary", "Secondary")), q("step", INT)] }));
add("/suggestion", "post", op(T_SUG, "Create a suggestion question", { auth: STAFF, body: SQ_BODY }));
add("/suggestion/update/{id}", "put", op(T_SUG, "Update a suggestion question", { auth: STAFF, params: [p("id")], body: SQ_BODY }));
add("/suggestion/delete/{id}", "delete", op(T_SUG, "Delete a suggestion question", { auth: STAFF, params: [p("id")] }));
add("/suggestion/attempt", "post", op(T_SUG, "Answer a suggestion question (returns the next question)", {
    description: "Every answer is kept (one per user + question + session). Answering the same question again replaces that answer.",
    body: body({ question: ID, answer: d({}, "Selected value(s)"), session_id: d(ID, "Test session, to show the answer with that session") }, ["question", "answer"]),
}));
add("/suggestion/attempt", "get", op(T_SUG, "My suggestion answers", { params: [q("question", ID), q("user", ID)] }));

/* ---------- Shop */
const T_SHOP = "Shop";
const VARIANT = {
    type: "object", required: ["sku", "price"],
    properties: {
        _id: d(ID, "Existing variant (updates)"), sku: STR, price: NUM, discountPrice: NUM, stock: INT, isActive: BOOL, color: STR, ha_style: STR, brand: STR,
        connectivity: STR, rechargeable: STR, batteryLife: STR, chargingType: STR, noiseCancellation: STR, microphone: STR, waterResistance: STR,
        compatibility: arr(STR), weight: STR, warranty: STR, inBoxContents: arr(STR),
        name: d(STR, "Text of this choice, e.g. Level 7 · 1 hearing aid"), model_level: d(STR, "Manufacturer's level or model"), technology_level: STR, channels: INT, battery: STR,
        fitting_range: d(STR, "e.g. 10 – 115 dB. Sets fitting_min and fitting_max"), pack: d(STR, "Starts with the number of hearing aids, e.g. 2 hearing aids + charger. Sets pieces and price_per_aid"), images: d(arr(STR), "Updates: existing images to keep"),
    },
    additionalProperties: d(STR, "Any other form key (GET /form-keys?form=Variant)"),
};
const PRODUCT_BODY = body({
    title: STR, short_description: STR, description: d(STR, "HTML"), brand: STR, product_type: d(STR, "Hearing aid (default), CROS system, Charger, Accessory, Care and batteries"),
    category: d(STR, "JSON array of category ids"), tags: d(STR, "JSON array or comma separated"),
    specifications: d(STR, 'JSON: [{"label":"Battery","value":"30 h","group":"Power"}]'),
    isActive: BOOLSTR,
    variants: d(STR, "JSON array of variants (at least one, each with sku and price). Schema: see ProductVariant"),
    "variantImages{n}": d(arr(FILE), "Images for variant n (0-based), e.g. variantImages0, variantImages1"),
}, ["title", "variants"], { multipart: true });
add("/product/price-list", "get", op(T_SHOP, "Hearing aid models with prices, by price range", {
    auth: false, params: [q("styles", STR, "Suitable styles, e.g. RIC,BTE. Sets `suits` on each model"), q("db", NUM, "Hearing level of the worse ear in dB HL. Models that are too weak or too strong do not suit")],
    description: "Ranges come from the settings of type `price_range`. Each range: { range, min, max, models: [{ product_id, variant_id, title, name, model_level, brand, ha_style, styles, technology_level, noiseCancellation, rechargeable, fitting_range, warranty, color, image, pack, pieces, price, price_per_aid, suits }] }, cheapest first. `price` is the price charged in the cart; `price_per_aid` decides the range, so pairs stand next to single hearing aids. Only hearing aids, no accessories.",
}));
add("/product", "get", op(T_SHOP, "Products", {
    auth: false,
    description: "Hidden products and variants are only returned to staff. The filter `price_range` compares the price per hearing aid.",
    params: [q("id", ID), q("slug"), q("keyword"), q("category", ID), q("type", STR, "Kinds of product, comma separated: Hearing aid, CROS system, Charger, Accessory, Care and batteries"), q("status", en("active", "inactive"), "Staff only"), q("price_min", NUM), q("price_max", NUM),
        q("vfilters", STR, 'JSON of variant filters, e.g. {"color":["Beige"]}'), q("session_id", ID, "Apply the user's test-session filters"), ...PAGE],
}));
add("/product", "post", op(T_SHOP, "Create a product", { auth: STAFF, body: PRODUCT_BODY }));
add("/product/update/{id}", "put", op(T_SHOP, "Update a product", { auth: STAFF, params: [p("id")], body: PRODUCT_BODY }));
add("/product/delete/{id}", "delete", op(T_SHOP, "Delete a product", { auth: STAFF, params: [p("id")] }));
add("/product/handle-active", "post", op(T_SHOP, "Activate / deactivate a product or one variant", {
    auth: STAFF, body: body({ product_id: ID, variant_id: d(ID, "Only this variant"), isActive: BOOL }, ["product_id", "isActive"]),
}));
add("/cart", "get", op(T_SHOP, "My cart / wishlist", {
    description: "Staff may pass `user`.",
    params: [q("cart_status", en("Cart", "Order", "Wishlist")), q("is_ordered", en("Pending", "Ordered", "Cancelled")), q("user", ID, "Staff only"), ...PAGE],
}));
add("/cart", "post", op(T_SHOP, "Add to cart / toggle wishlist", {
    body: body({ productId: ID, variantId: ID, quantity: d(INT, "Default 1", { minimum: 1 }), cart_status: d(en("Cart", "Wishlist"), "Default Cart. Wishlist toggles") }, ["productId", "variantId"]),
}));
add("/cart/update/{id}", "put", op(T_SHOP, "Change quantity (0 removes)", { params: [p("id")], body: body({ quantity: INT }, ["quantity"]) }));
add("/cart/delete/{id}", "put", op(T_SHOP, "Remove a cart item", { params: [p("id")] }));
add("/order", "post", op(T_SHOP, "Create an order from my pending cart", { description: "No body: uses the cart items with is_ordered = Pending." }));
add("/order", "get", op(T_SHOP, "Orders", { params: [q("id", ID), q("slug", STR, "custom_order_id"), ...PAGE] }));
add("/order/apply-promo", "post", op(T_SHOP, "Apply a promo code to an order", { body: body({ order_id: ID, promo_code: STR }, ["order_id", "promo_code"]) }));
const PROMO_BODY = body({
    code: STR, short_description: STR, minimum_order: NUM, discount: NUM, discount_type: en("Percent", "INR"),
    start_at: DATE, end_at: DATE, code_for: d(en("Product", "Service"), "Default Product"), is_active: d(en("Active", "Deactive"), "Default Active"),
}, ["code", "short_description", "minimum_order", "discount", "discount_type", "start_at", "end_at"]);
add("/promo", "get", op(T_SHOP, "Promo codes", { auth: false, params: [q("code"), ...PAGE] }));
add("/promo", "post", op(T_SHOP, "Create a promo code", { auth: STAFF, body: PROMO_BODY }));
add("/promo/update/{id}", "put", op(T_SHOP, "Update a promo code", { auth: STAFF, params: [p("id")], body: PROMO_BODY }));
add("/promo/delete/{id}", "delete", op(T_SHOP, "Delete a promo code", { auth: STAFF, params: [p("id")] }));
add("/voucher", "get", op(T_SHOP, "Vouchers"));
add("/voucher", "post", op(T_SHOP, "Create a voucher", {
    auth: "Admin",
    body: body({
        code: STR, discount_type: en("Fixed", "Percent"), discount: NUM, discount_max_cap: NUM, valid_from: DATE, valid_to: DATE,
        uses_count_per_user: d(INT, "Default 1"), therapist: d(ID, "Only for this doctor"),
    }, ["code", "discount_type", "discount", "discount_max_cap", "valid_from", "valid_to"]),
}));
add("/voucher/activation/{id}", "post", op(T_SHOP, "Toggle voucher active", { auth: "Admin", params: [p("id")] }));
add("/voucher/apply", "post", op(T_SHOP, "Apply a voucher to a consultation", {
    body: body({ voucherCode: STR, expert_id: d(ID, "Doctor"), mode: en("Clinic", "Online", "Home") }, ["voucherCode", "expert_id", "mode"]),
}));
add("/voucher/delete/{id}", "delete", op(T_SHOP, "Delete a voucher", { auth: "Admin", params: [p("id")] }));

/* ---------- Content (read public, write staff) */
const T_CMS = "Content";
const W = STAFF; // write role for content routes
add("/setting", "get", op(T_CMS, "Settings / master data (services, cities, test names, options…)", {
    auth: false,
    params: [q("type", STR, "Comma separated types"), q("keyword"), q("parent", ID), q("id", ID), q("title"), q("media_value"), q("isActive", BOOLSTR), ...PAGE_OPTIONAL],
}));
add("/setting/setting-type", "get", op(T_CMS, "Distinct setting types", { auth: "Admin" }));
const SETTING_BODY = (req) => body({
    type: STR, title: d(STR, "Title or media_value is required"), media_value: STR, parent: d(ID, "Parent setting"),
    short_description: STR, description: STR, isActive: BOOLSTR,
}, req, { multipart: true, files: { file: "Optional image / file" } });
add("/setting", "post", op(T_CMS, "Create a setting", { auth: "Admin", body: SETTING_BODY(["type"]) }));
add("/setting/update/{id}", "put", op(T_CMS, "Update a setting", { auth: "Admin", params: [p("id")], body: SETTING_BODY([]) }));
add("/setting/activation/{id}", "put", op(T_CMS, "Toggle a setting active", { auth: "Admin", params: [p("id")] }));
add("/setting/delete/{id}", "delete", op(T_CMS, "Delete a setting", { auth: "Admin", params: [p("id")] }));

const FK_BODY = body({ form: d(STR, 'e.g. "Variant"'), label: STR, key: d(STR, "Letters, numbers, _; starts with a letter", { pattern: "^[A-Za-z][A-Za-z0-9_]{0,49}$" }), type: en("text", "number", "select"), order: INT },
    ["form", "label", "key", "type"]);
add("/form-keys", "get", op(T_CMS, "Form keys", {
    auth: false, description: "Without page the legacy raw array is returned.",
    params: [q("form"), q("id", ID), q("key"), q("label"), q("type", en("text", "number", "select")), q("keyword"), ...PAGE_OPTIONAL],
}));
add("/form-keys/forms", "get", op(T_CMS, "Form names in use", { auth: false }));
add("/form-keys", "post", op(T_CMS, "Create a form key", { auth: ADMIN, body: FK_BODY }));
add("/form-keys/update/{id}", "put", op(T_CMS, "Update a form key", { auth: ADMIN, params: [p("id")], body: FK_BODY }));
add("/form-keys/delete/{id}", "delete", op(T_CMS, "Delete a form key", { auth: ADMIN, params: [p("id")] }));

const POLICY_BODY = body({
    title: d(STR, "Min 2 characters"), description: d(STR, "HTML (scripts are stripped)"), version: d(STR, "Default 1.0"), effective_from: DATE,
    is_active: d(BOOL, "Default true"), url: d(STR, "Slug, default from title"), policy_id: d(ID, "Send to update an existing policy"),
}, ["title"]);
add("/policy", "get", op(T_CMS, "Policies", { auth: false, params: [q("url", STR, "Slug"), q("id", ID), q("keyword"), q("is_active", BOOLSTR), ...PAGE_OPTIONAL] }));
add("/policy", "post", op(T_CMS, "Create (or update with policy_id) a policy", { auth: ADMIN, body: POLICY_BODY }));
add("/policy/delete/{id}", "delete", op(T_CMS, "Delete a policy", { auth: ADMIN, params: [p("id")] }));

add("/banner", "get", op(T_CMS, "Banners", { auth: false, params: [q("type", STR, "Banner placement")] }));
add("/banner", "post", op(T_CMS, "Create a banner", {
    auth: W, body: body({ type: STR, order: INT, heading: STR, url: d(STR, "Link"), short_description: STR }, ["image"], { multipart: true, files: { image: "Banner image" } }),
}));
add("/banner/update/{id}", "put", op(T_CMS, "Replace a banner image", { auth: W, params: [p("id")], body: body({}, ["image"], { multipart: true, files: { image: "Banner image" } }) }));
add("/banner/{id}", "delete", op(T_CMS, "Delete a banner", { auth: W, params: [p("id")] }));

add("/faq", "get", op(T_CMS, "FAQs", { auth: false, params: [q("id", ID), ...PAGE] }));
add("/faq", "post", op(T_CMS, "Create an FAQ", { auth: W, body: body({ question: STR, answer: STR }, ["question", "answer"]) }));
add("/faq/update/{_id}", "put", op(T_CMS, "Update an FAQ", { auth: W, params: [p("_id")], body: body({ question: STR, answer: STR }, ["question", "answer"]) }));
add("/faq/destroy/{_id}", "delete", op(T_CMS, "Delete an FAQ", { auth: W, params: [p("_id")] }));

const BLOG_BODY = (req) => body({ title: STR, content: d(STR, "HTML"), categories: STR, metaDescription: STR, keywords: STR }, req,
    { multipart: true, files: { banner: "Banner image", thumbnail: "Thumbnail" } });
add("/blog", "get", op(T_CMS, "Blogs", { auth: false, params: [q("id", ID), q("url", STR, "Slug"), q("category"), ...PAGE] }));
add("/blog", "post", op(T_CMS, "Create a blog", { auth: W, body: BLOG_BODY(["title"]) }));
add("/blog/update/{id}", "put", op(T_CMS, "Update a blog", { auth: W, params: [p("id")], body: BLOG_BODY([]) }));
add("/blog/delete/{id}", "delete", op(T_CMS, "Delete a blog", { auth: W, params: [p("id")] }));

const VIDEO_BODY = (req) => body({ title: STR, description: STR, url: d(STR, "External video URL"), source: STR, specialization: ID, page_section: STR }, req,
    { multipart: true, files: { video: "Video file", banner: "Banner image", thumbnail: "Thumbnail" } });
const VIDEO_Q = [q("id", ID), q("url", STR, "Slug"), q("category"), ...PAGE];
add("/video/view", "get", op(T_CMS, "Videos", { auth: false, params: VIDEO_Q }));
add("/video/view/{page_name}", "get", op(T_CMS, "Videos of a page section", { auth: false, params: [p("page_name", "Page section name"), ...VIDEO_Q] }));
add("/video", "post", op(T_CMS, "Create a video", { auth: W, body: VIDEO_BODY(["title"]) }));
add("/video/update/{id}", "put", op(T_CMS, "Update a video", { auth: W, params: [p("id")], body: VIDEO_BODY([]) }));
add("/video/delete/{id}", "delete", op(T_CMS, "Delete a video", { auth: W, params: [p("id")] }));

const ICON_BODY = (req, extra = {}) => body({ title: STR, ...extra }, req, { multipart: true, files: { icon: "Icon image" } });
add("/category", "get", op(T_CMS, "Product categories", { auth: false }));
add("/category", "post", op(T_CMS, "Create a category", { auth: W, body: ICON_BODY(["title"], { parent: ID, order: INT }) }));
add("/category/update/{id}", "put", op(T_CMS, "Update a category", { auth: W, params: [p("id")], body: ICON_BODY(["title"], { parent: ID, order: INT }) }));
add("/category/delete/{id}", "delete", op(T_CMS, "Delete a category", { auth: W, params: [p("id")] }));

add("/specialization", "get", op(T_CMS, "Doctor specialisations", { auth: false, params: [q("id", ID), q("keyword")] }));
add("/specialization", "post", op(T_CMS, "Create a specialisation", { auth: W, body: ICON_BODY(["title"]) }));
add("/specialization/update/{id}", "put", op(T_CMS, "Update a specialisation", { auth: W, params: [p("id")], body: ICON_BODY(["title"]) }));
add("/specialization/delete/{id}", "delete", op(T_CMS, "Delete a specialisation", { auth: W, params: [p("id")] }));

add("/service-page", "get", op(T_CMS, "Service pages", { auth: false, params: [q("type"), q("slug")] }));
add("/service-page/category", "get", op(T_CMS, "Service page categories", { auth: false }));
add("/service-page", "post", op(T_CMS, "Create a service page", {
    auth: W, body: body({ title: STR, type: STR, parent_id: ID, isActive: BOOLSTR }, ["title"], { multipart: true, files: { banner: "Banner image" } }),
}));
add("/service-page/add-section/{id}", "post", op(T_CMS, "Add a section to a page", {
    auth: W, params: [p("id")], body: body({ description: STR, isActive: BOOLSTR }, [], { multipart: true, files: { image: "Section image" } }),
}));
add("/service-page/delete/{id}", "delete", op(T_CMS, "Delete a service page", { auth: W, params: [p("id")] }));

/* ---------- Misc */
const T_MISC = "Misc";
add("/query", "post", op(T_MISC, "Contact / call-back request", {
    auth: false, description: "Rate limited 20 / hour.", body: body({ name: STR, mobile: STR, city: STR, message: STR }, ["name", "mobile"]),
}));
add("/query", "get", op(T_MISC, "Contact requests", { auth: STAFF }));
add("/agora", "post", op(T_MISC, "Video-call token for an online booking", { body: body({ booking_id: ID }, ["booking_id"]) }));

/* ------------------------------------------------------------------ document */
module.exports = {
    openapi: "3.0.3",
    info: {
        title: "SoftHear (HearzApp) API",
        version: "1.0.0",
        description: [
            "Every response uses `{ success: 1 | 0, message, data, pagination? }`.",
            "Log in with **POST /user/auth** (staff, doctors) or **/user/send-otp → /user/verify-otp** (patients), then click **Authorize** and paste the token.",
            "Fields marked * are required; everything else is optional. Dates are `YYYY-MM-DD` and times `HH:mm`, both in India time (IST).",
        ].join("\n\n"),
    },
    servers: [{ url: "/api/v1", description: "This server" }],
    tags: [T_USER, "Admin", T_DOC, T_CLINIC, T_SLOT, T_BOOK, T_PAY, T_NOTE, T_DP, T_RX, T_TEST, T_SPEECH, T_SUG, T_SHOP, T_CMS, T_MISC].map((name) => ({ name })),
    components: {
        securitySchemes: { bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" } },
        schemas: {
            Pagination: { type: "object", properties: { page: INT, perPage: INT, totalPages: INT, totalDocs: INT } },
            Envelope: {
                type: "object",
                properties: {
                    success: { type: "integer", enum: [0, 1] },
                    message: STR,
                    data: { nullable: true, description: "Object, list or null" },
                    pagination: { $ref: "#/components/schemas/Pagination" },
                },
            },
            ProductVariant: VARIANT,
        },
        responses: {
            Ok: {
                description: "Success. Some validation errors also come back as 200 with `success: 0` and the reason in `message`.",
                content: { "application/json": { schema: { $ref: "#/components/schemas/Envelope" }, example: { success: 1, message: "ok", data: {} } } },
            },
            Error: {
                description: "400 invalid or missing fields · 401 missing / expired token · 403 your role may not do this · 404 not found · 409 conflict (e.g. time already booked) · 429 too many requests · 500 server error",
                content: { "application/json": { schema: { $ref: "#/components/schemas/Envelope" }, example: { success: 0, message: "Reason shown to the user", data: null } } },
            },
            ErrorPublic: {
                description: "400 invalid or missing fields · 404 not found · 409 conflict · 429 too many requests · 500 server error",
                content: { "application/json": { schema: { $ref: "#/components/schemas/Envelope" }, example: { success: 0, message: "Reason shown to the user", data: null } } },
            },
        },
    },
    paths,
};
