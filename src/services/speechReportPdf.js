/** PDF of a speech report (services/speechReport.js). Needs the npm package "pdfkit". */
const path = require("path");
const moment = require("moment-timezone");
const { SECTIONS } = require("./speechReport");

const FONTS = path.join(__dirname, "../assets/fonts");
const TZ = "Asia/Kolkata";
const NAVY = "#14467B", TEXT = "#1F2937", MUTED = "#5B6878", LINE = "#D7DEE8", TINT = "#EEF3F9";
const COLORS = { "No concern": "#1F7A45", Mild: "#5F7F12", Moderate: "#A85B00", Severe: "#B3261E", "Not assessed": MUTED };
const LEFT = 48, WIDTH = 595.28 - 2 * LEFT, BOTTOM = 841.89 - 70;

const date = (d) => (d ? moment(d).tz(TZ).format("DD MMM YYYY") : "");
const drName = (n) => (!n ? "" : /^dr\b/i.test(n) ? n : `Dr. ${n}`);

/** @returns {Promise<Buffer>} report: lean, with doctor and clinic populated */
function speechReportPdf(report) {
    const PDFDocument = require("pdfkit"); // here, so the API also starts before `npm install`
    return new Promise((resolve, reject) => {
        const doc = new PDFDocument({ size: "A4", margins: { top: 48, bottom: 40, left: LEFT, right: LEFT }, bufferPages: true, info: { Title: `${report.title} ${report.report_no}`, Author: "SoftHear" } });
        const parts = [];
        doc.on("data", (c) => parts.push(c)).on("end", () => resolve(Buffer.concat(parts))).on("error", reject);
        doc.registerFont("text", path.join(FONTS, "NotoSans-Regular.ttf"));
        doc.registerFont("bold", path.join(FONTS, "NotoSans-Bold.ttf"));
        doc.registerFont("hindi", path.join(FONTS, "NotoSansDevanagari-Regular.ttf"));

        /** Text in Latin or Hindi letters (the main font has no Devanagari). */
        const write = (value, x, y, { font = "text", size = 10, color = TEXT, ...options } = {}) => {
            const runs = String(value ?? "").match(/[\u0900-\u097F\u200C\u200D]+(?:[\s.,]+[\u0900-\u097F\u200C\u200D]+)*|[^\u0900-\u097F\u200C\u200D]+/g) || [""];
            doc.fontSize(size).fillColor(color);
            runs.forEach((run, i) => {
                doc.font(/[\u0900-\u097F]/.test(run) ? "hindi" : font);
                const o = { ...options, continued: i < runs.length - 1 };
                if (i === 0) doc.text(run, x, y, o); else doc.text(run, o);
            });
        };
        const room = (h) => { if (doc.y + h > BOTTOM) { doc.addPage(); doc.y = 48; } };
        const heading = (t) => { room(60); doc.moveDown(0.9); write(t, LEFT, doc.y, { font: "bold", size: 12, color: NAVY, width: WIDTH }); doc.moveDown(0.3); };
        const paragraph = (title, value) => {
            if (!value) return;
            heading(title);
            for (const line of String(value).split(/\r?\n/)) { room(16); write(line || " ", LEFT, doc.y, { width: WIDTH, lineGap: 2 }); }
        };

        /* ---- header */
        const doctor = drName(report.doctor?.name);
        write(report.clinic?.name || "SoftHear", LEFT, 44, { font: "bold", size: 17, color: NAVY, width: WIDTH - 150 });
        const contact = [report.clinic?.address, report.clinic?.mobile].filter(Boolean).join(" · ");
        if (contact) write(contact, LEFT, doc.y, { size: 9, color: MUTED, width: WIDTH - 150 });
        const under = doc.y;
        write(report.report_no, LEFT + WIDTH - 140, 50, { font: "bold", size: 10, width: 140, align: "right" });
        write(date(report.report_date), LEFT + WIDTH - 140, doc.y, { size: 9, color: MUTED, width: 140, align: "right" });
        doc.y = Math.max(under, doc.y) + 10;
        doc.moveTo(LEFT, doc.y).lineTo(LEFT + WIDTH, doc.y).lineWidth(1).strokeColor(NAVY).stroke();
        doc.y += 14;
        write(report.title || (report.type === "therapy" ? "Speech Therapy Report" : "Language Assessment Report"), LEFT, doc.y, { font: "bold", size: 15, width: WIDTH });
        doc.y += 6;

        /* ---- facts, two columns */
        const facts = (rows) => {
            const list = rows.filter(([, v]) => v !== "" && v !== null && v !== undefined);
            for (let i = 0; i < list.length; i += 2) {
                room(20);
                const y = doc.y;
                let end = y;
                list.slice(i, i + 2).forEach(([k, v], c) => {
                    const x = LEFT + c * (WIDTH / 2);
                    write(k, x, y, { size: 9, color: MUTED, width: 88 });
                    write(v, x + 92, y, { font: "bold", size: 9.5, width: WIDTH / 2 - 100 });
                    end = Math.max(end, doc.y);
                });
                doc.y = end + 3;
            }
        };
        const t = report.therapy || {};
        const age = report.person?.age;
        facts([
            ["Patient", report.person?.name || (report.for_self === "No" ? "Name not given" : "")],
            ["Age / Gender", [age !== null && age !== undefined ? `${age} years` : "", report.person?.gender].filter(Boolean).join(" / ")],
            ["Therapist", doctor],
            ["Test used", report.type === "language" ? report.test_used : ""],
            ...(report.type === "therapy" ? [
                ["Session", t.session_no ? `No. ${t.session_no}` : ""],
                ["Session date", date(t.session_date)],
                ["Duration", t.duration_min ? `${t.duration_min} minutes` : ""],
                ["Next session", date(t.next_session)],
            ] : []),
        ]);

        if (report.status !== "reviewed") {
            room(50);
            doc.y += 6;
            const text = report.source === "auto"
                ? `Screening result from the patient's own answers (${report.answered} of ${report.questions} questions). It has not been checked by a therapist and is not a diagnosis.`
                : "This report has not been checked by a SoftHear therapist.";
            doc.font("text").fontSize(9.5);
            const h = doc.heightOfString(text, { width: WIDTH - 24 }) + 16;
            const y = doc.y;
            doc.roundedRect(LEFT, y, WIDTH, h, 4).fill("#FFF4E0");
            write(text, LEFT + 12, y + 8, { size: 9.5, color: "#6B4300", width: WIDTH - 24 });
            doc.y = y + h;
        }

        /* ---- content */
        if (report.type === "language" && report.sections?.length) {
            heading("Assessment");
            const y0 = doc.y;
            doc.rect(LEFT, y0, WIDTH, 20).fill(TINT);
            write("Area", LEFT + 8, y0 + 4, { font: "bold", size: 9, color: NAVY });
            write("Result", LEFT + 172, y0 + 4, { font: "bold", size: 9, color: NAVY });
            write("Notes", LEFT + 262, y0 + 4, { font: "bold", size: 9, color: NAVY });
            doc.y = y0 + 24;
            for (const s of report.sections) {
                const details = [s.note, ...(s.findings || []).map((f) => `Yes: ${f}`)].filter(Boolean);
                doc.font("text").fontSize(9);
                const h = details.reduce((a, d) => a + doc.heightOfString(d, { width: WIDTH - 270 }) + 2, 0);
                room(Math.max(h, 14) + 10);
                const y = doc.y;
                write(SECTIONS[s.key]?.title || s.key, LEFT + 8, y, { font: "bold", size: 9.5, width: 158 });
                let end = doc.y;
                write(s.severity, LEFT + 172, y, { font: "bold", size: 9.5, color: COLORS[s.severity], width: 86 });
                end = Math.max(end, doc.y);
                doc.y = y;
                for (const d of details) { write(d, LEFT + 262, doc.y, { size: 9, color: d === s.note ? TEXT : MUTED, width: WIDTH - 270 }); doc.y += 2; }
                doc.y = Math.max(end, doc.y) + 4;
                doc.moveTo(LEFT, doc.y).lineTo(LEFT + WIDTH, doc.y).lineWidth(0.5).strokeColor(LINE).stroke();
                doc.y += 5;
            }
        }
        if (report.type === "therapy") {
            if (t.progress_percent !== null && t.progress_percent !== undefined) {
                heading("Progress towards the goals");
                const y = doc.y + 3;
                doc.roundedRect(LEFT, y, 300, 8, 4).fill(LINE);
                if (t.progress_percent > 0) doc.roundedRect(LEFT, y, Math.max(3 * t.progress_percent, 8), 8, 4).fill(NAVY);
                write(`${t.progress_percent}%`, LEFT + 312, y - 4, { font: "bold", size: 11 });
            }
            paragraph("Goals", t.goals);
            paragraph("Activities in this session", t.activities);
            paragraph("Observations", t.observations);
            paragraph("Practice at home", t.home_practice);
        }
        paragraph(report.status === "reviewed" ? "Diagnosis" : "Summary", report.diagnosis);
        paragraph("Advice", report.recommendations);

        if (doctor && report.status === "reviewed") {
            room(80);
            doc.y += 34;
            const y = doc.y;
            doc.moveTo(LEFT + WIDTH - 190, y).lineTo(LEFT + WIDTH, y).lineWidth(0.7).strokeColor(MUTED).stroke();
            write(doctor, LEFT + WIDTH - 190, y + 5, { font: "bold", size: 10, width: 190, align: "center" });
            if (report.doctor?.educational_qualification) write(report.doctor.educational_qualification, LEFT + WIDTH - 190, doc.y, { size: 9, color: MUTED, width: 190, align: "center" });
        }

        /* ---- footer */
        const { count } = doc.bufferedPageRange();
        for (let i = 0; i < count; i++) {
            doc.switchToPage(i);
            doc.page.margins.bottom = 0; // otherwise text this low starts a new page
            write(`SoftHear · ${report.report_no}`, LEFT, 805, { size: 8, color: MUTED, lineBreak: false });
            write(`Page ${i + 1} of ${count}`, LEFT, 805, { size: 8, color: MUTED, width: WIDTH, align: "right" });
        }
        doc.end();
    });
}

module.exports = { speechReportPdf };
