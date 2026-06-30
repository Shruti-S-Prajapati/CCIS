/// server.js (final)
const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const db = require('./config');

const app = express();
app.use(cors());
app.use(bodyParser.urlencoded({ extended: false }));
app.use(bodyParser.json());
app.use(express.static('public'));

/* -------------------------
   SIGNUP
------------------------- */
app.post('/signup', (req, res) => {
  const { aadhaar_demo, password, full_name, age, gender, address } = req.body;

  if (!aadhaar_demo || !password)
    return res.json({ success: false, error: 'Aadhaar & password required' });

  db.query(
    "SELECT person_id FROM persons WHERE aadhaar_demo=?",
    [aadhaar_demo],
    (err, rows) => {
      if (err) return res.json({ success: false, error: err });

      if (rows.length > 0) {
        const pid = rows[0].person_id;

        db.query(
          "INSERT INTO users (username,password,role,aadhaar_demo) VALUES (?, ?, 'viewer', ?)",
          [aadhaar_demo, password, aadhaar_demo],
          (e) =>
            e
              ? res.json({ success: false, error: e })
              : res.json({ success: true, person_id: pid })
        );
      } else {
        db.query(
          "INSERT INTO persons (full_name,age,gender,aadhaar_demo,address) VALUES (?, ?, ?, ?, ?)",
          [
            full_name || 'Unknown',
            age || null,
            gender || '',
            aadhaar_demo,
            address || '',
          ],
          (e, r) => {
            if (e) return res.json({ success: false, error: e });

            const pid = r.insertId;

            db.query(
              "INSERT INTO users (username,password,role,aadhaar_demo) VALUES (?, ?, 'viewer', ?)",
              [aadhaar_demo, password, aadhaar_demo],
              (e2) =>
                e2
                  ? res.json({ success: false, error: e2 })
                  : res.json({ success: true, person_id: pid })
            );
          }
        );
      }
    }
  );
});

/* -------------------------
   LOGIN
------------------------- */
app.post('/login', (req, res) => {
  const { username, aadhaar_demo, password } = req.body;

  // Viewer login → Aadhaar + password
  if (aadhaar_demo) {
    db.query(
      `SELECT u.role, p.person_id
       FROM users u
       JOIN persons p ON u.aadhaar_demo = p.aadhaar_demo
       WHERE u.aadhaar_demo=? AND u.password=?`,
      [aadhaar_demo, password],
      (err, rows) => {
        if (err) return res.json({ success: false, error: err });
        if (rows.length === 0) return res.json({ success: false });

        return res.json({
          success: true,
          role: 'viewer',
          person_id: rows[0].person_id,
        });
      }
    );
    return;
  }

  // Admin / Police login → username + password
  db.query(
    `SELECT role, username FROM users WHERE username=? AND password=?`,
    [username, password],
    (err, rows) => {
      if (err) return res.json({ success: false, error: err });
      if (rows.length === 0) return res.json({ success: false });

      return res.json({
        success: true,
        role: rows[0].role,
      });
    }
  );
});

/* -------------------------
   ADD PERSON (Admin)
------------------------- */
app.post('/add-person', (req, res) => {
  const { full_name, age, gender, aadhaar_demo, address } = req.body;

  db.query(
    'INSERT INTO persons (full_name, age, gender, aadhaar_demo, address) VALUES (?, ?, ?, ?, ?)',
    [full_name, age, gender, aadhaar_demo, address],
    (err) =>
      err
        ? res.json({ success: false, error: err })
        : res.json({ success: true })
  );
});

/* -------------------------
   ADD CRIME (Police)
------------------------- */
app.post('/add-crime', (req, res) => {
  const { person_id, crime_type, severity_level, crime_date, description } =
    req.body;

  db.query(
    'INSERT INTO crimes (person_id, crime_type, severity_level, crime_date, description) VALUES (?, ?, ?, ?, ?)',
    [person_id, crime_type, severity_level, crime_date, description],
    (err) =>
      err
        ? res.json({ success: false, error: err })
        : res.json({ success: true })
  );
});

/* -------------------------
   VIEW SCORE & CRIMES
------------------------- */
app.get('/score/:person_id', (req, res) => {
  db.query(
    'SELECT * FROM v_criminal_score WHERE person_id = ?',
    [req.params.person_id],
    (err, rows) => (err ? res.json({ error: err }) : res.json(rows[0] || {}))
  );
});

app.get('/crimes/:person_id', (req, res) => {
  db.query(
    'SELECT crime_type, severity_level, crime_date, description FROM crimes WHERE person_id = ? ORDER BY crime_date DESC',
    [req.params.person_id],
    (err, rows) => (err ? res.json({ error: err }) : res.json(rows))
  );
});

/* ======================
   ADMIN ANALYTICS API
====================== */

/* 1) Total crimes this month */
app.get('/admin/analytics/total-crimes-month', (req, res) => {
  db.query(
    `SELECT COUNT(*) AS total
     FROM crimes
     WHERE MONTH(crime_date)=MONTH(CURRENT_DATE())
       AND YEAR(crime_date)=YEAR(CURRENT_DATE())`,
    (err, rows) =>
      err ? res.json({ error: err }) : res.json(rows[0] || { total: 0 })
  );
});

/* 2) Most common crime */
app.get('/admin/analytics/common-crime', (req, res) => {
  db.query(
    `SELECT crime_type, COUNT(*) AS count
     FROM crimes
     GROUP BY crime_type
     ORDER BY count DESC
     LIMIT 1`,
    (err, rows) =>
      err
        ? res.json({ error: err })
        : res.json(rows[0] || { crime_type: null, count: 0 })
  );
});

/* 3) Top city */
/* 3) Top city */
app.get('/admin/analytics/top-city', (req, res) => {
  db.query(
    `SELECT SUBSTRING_INDEX(p.address, ',', 1) AS city, COUNT(*) AS count
     FROM persons p
     JOIN crimes c ON p.person_id = c.person_id
     GROUP BY city
     ORDER BY count DESC
     LIMIT 1`,
    (err, rows) =>
      err ? res.json({ error: err }) : res.json(rows[0] || { city: null, count: 0 })
  );
});

/* 4) Crime distribution */
app.get('/admin/analytics/crime-distribution', (req, res) => {
  db.query(
    `SELECT
        CASE
          WHEN crime_type LIKE '%Harass%' THEN 'Harassment'
          WHEN crime_type LIKE '%Violence%' THEN 'Violence'
          WHEN crime_type LIKE '%Fraud%' THEN 'Fraud'
          WHEN crime_type LIKE '%Robber%' THEN 'Robbery'
          WHEN crime_type LIKE '%Burglary%' THEN 'Burglary'
          WHEN crime_type LIKE '%Kidnap%' THEN 'Kidnapping'
          WHEN crime_type LIKE '%Extort%' THEN 'Extortion'
          WHEN crime_type LIKE '%Cyber%' THEN 'Cyber'
          ELSE 'Other'
        END AS category,
        COUNT(*) AS count
     FROM crimes
     GROUP BY category
     ORDER BY count DESC`,
    (err, rows) => (err ? res.json({ error: err }) : res.json(rows))
  );
});

/* 5) Crimes per city */
app.get('/admin/analytics/crimes-per-city', (req, res) => {
  db.query(
    `SELECT SUBSTRING_INDEX(p.address, ',', 1) AS city, COUNT(*) AS count
     FROM persons p
     JOIN crimes c ON p.person_id = c.person_id
     GROUP BY city
     ORDER BY count DESC`,
    (err, rows) => (err ? res.json({ error: err }) : res.json(rows))
  );
});

/* 6) Crimes by month */
app.get('/admin/analytics/crimes-by-month', (req, res) => {
  db.query(
    `SELECT DATE_FORMAT(crime_date, '%Y-%m') AS month, COUNT(*) AS count
     FROM crimes
     WHERE crime_date >= DATE_SUB(CURRENT_DATE(), INTERVAL 12 MONTH)
     GROUP BY month
     ORDER BY month`,
    (err, rows) => (err ? res.json({ error: err }) : res.json(rows))
  );
});

/* ============================
   ✔ ADMIN RECORDS WITH REAL CRIMINAL SCORE
============================ */
app.get('/admin/records', (req, res) => {
  const search = req.query.search ? `%${req.query.search}%` : '%';

  // 1️⃣ Fetch persons
  const personQuery = `
      SELECT 
        p.person_id,
        p.full_name,
        p.age,
        p.gender,
        p.aadhaar_demo,
        SUBSTRING_INDEX(p.address, ',', 1) AS city
      FROM persons p
      WHERE 
        p.full_name LIKE ?
        OR p.aadhaar_demo LIKE ?
        OR p.address LIKE ?
      ORDER BY p.person_id ASC
  `;

  db.query(personQuery, [search, search, search], (err, persons) => {
    if (err) return res.json({ success: false, error: err });

    if (persons.length === 0) return res.json([]);

    // 2️⃣ Fetch crimes of all persons
    const ids = persons.map(p => p.person_id);

    const crimeQuery = `
        SELECT 
            person_id,
            crime_type,
            severity_level,
            DATE_FORMAT(crime_date, '%Y-%m-%d') AS crime_date,
            crime_date AS raw_date
        FROM crimes
        WHERE person_id IN (?)
        ORDER BY crime_date DESC
    `;

    db.query(crimeQuery, [ids], (err2, crimes) => {
      if (err2) return res.json({ success: false, error: err2 });

      // 3️⃣ Merge crimes + calculate criminal_score
      const final = persons.map(p => {
        const personCrimes = crimes.filter(c => c.person_id === p.person_id);

        if (personCrimes.length === 0) {
          return {
            ...p,
            crimes: [],
            total_score: 0
          };
        }

        // Total crimes
        const totalCrimes = personCrimes.length;

        // Avg severity
        const avgSeverity = personCrimes.reduce((s, c) => s + c.severity_level, 0) / totalCrimes;

        // Years since last crime
        const lastCrimeDate = new Date(personCrimes[0].raw_date);
        const currentYear = new Date().getFullYear();
        const yearsSinceLastCrime = Math.max(0, currentYear - lastCrimeDate.getFullYear());

        // ⭐ Apply your formula:
        const criminalScore =
          (totalCrimes * 50) +
          (avgSeverity * 80) -
          (yearsSinceLastCrime * 30);

        return {
          ...p,
          crimes: personCrimes,
          total_score: Math.max(0, Math.round(criminalScore)) // avoid negative score
        };
      });

      res.json(final);
    });
  });
});





/* -------------------------
   START
------------------------- */
app.listen(3000, () => {
  console.log('Server running on http://localhost:3000');
});
