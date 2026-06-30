const mysql = require('mysql2');

const db = mysql.createConnection({
    host: 'localhost',
    user: 'root',         // change if your MySQL username is different
    password: 'Shrutisql!1995',         // add password if you set one
    database: 'new_schema'  // your MySQL schema name
});

db.connect((err) => {
    if (err) throw err;
    console.log("MySQL Connected!");
});

module.exports = db;
