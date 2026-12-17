/* =====================================================================
   SITE SETTINGS — the only file you normally need to edit.
   ===================================================================== */
window.REQ_CONFIG = {
  /* Paste the Web App URL from Google Apps Script here (Deploy → Manage
     deployments → Web app → Copy). Until you do, the site runs in PREVIEW
     mode: nothing is recorded and the PDF is marked PREVIEW. */
  API_URL: "https://script.google.com/macros/s/AKfycbySqiU536kqtr5DViSNY4BQTN4PeUmDVSQLQaRKl_QGciLjNzeGvaB4Lxf7Z4sOTKNg/exec",

  /* Departments. Must match DEPARTMENTS in Code.gs (which also sets who approves). */
  DEPARTMENTS: ["Civil Engineering", "Water Engineering", "Mechanical Engineering", "Electrical Engineering"],

  /* Academic years offered: 2026/2027 and the next five. Must match FIRST_ACADEMIC_YEAR
     and ACADEMIC_YEARS_SHOWN in Code.gs. */
  FIRST_ACADEMIC_YEAR: 2026,
  ACADEMIC_YEARS_SHOWN: 6,

  SEMESTERS: ["Semester I", "Semester II"],

  /* Programmes (classes). A practical is registered for a year of study of one or more programmes,
     e.g. BCE Year 3. Must match PROGRAMMES in Code.gs. */
  PROGRAMMES: [
    { code: "BCE", name: "BSc Civil Engineering", years: 4 },
    { code: "BEE", name: "BSc Electrical Engineering", years: 4 },
    { code: "BME", name: "BSc Mechanical & Manufacturing Engineering", years: 4 },
    { code: "DCE", name: "Diploma in Civil Engineering", years: 2 },
    { code: "DWE", name: "Diploma in Water Engineering", years: 2 },
    { code: "DEE", name: "Diploma in Electrical Engineering", years: 2 },
    { code: "DME", name: "Diploma in Mechanical Engineering", years: 2 }
  ],

  /* Logging a practical as completed. Must match the same settings in Code.gs. */
  EVIDENCE: { MIN_WORK_PHOTOS: 2, MIN_STUDENT_PHOTOS: 1, MAX_PHOTOS_EACH: 8, MAX_ATTENDANCE_PAGES: 12, MAX_LOG_AGE_DAYS: 60 },
  LOCATIONS: ["Workshop", "Laboratory", "Field"],

  /* Lecturers must use an address at one of these domains. Must match ALLOWED_EMAIL_DOMAINS in Code.gs. */
  EMAIL_DOMAINS: ["umu.ac.ug"],

  MAX_SESSIONS: 30,
  MAX_ITEMS: 60,

  /* Printed on the PDF. */
  PRINT: {
    university: "Uganda Martyrs University",
    faculty: "Faculty of Engineering and Applied Sciences",
    campus: "Fort Portal Campus",
    title: "PRACTICAL MATERIALS SUBMISSION"
  }
};
