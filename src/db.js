const mysql = require('mysql2/promise');
require('dotenv').config();

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  port: parseInt(process.env.DB_PORT) || 3306,
  waitForConnections: true,
  connectionLimit: 5,
});

async function getAllServices() {
  const [rows] = await pool.query(`
    SELECT
      s.servicio_id,
      s.servicio_codigo,
      s.servicio_nombre,
      s.servicio_es_grupo,
      s.servicio_id_padre,
      s.servicio_norma,
      s.acreditacion,
      u.nombre AS unidad_nombre,
      u.correo  AS unidad_correo
    FROM sc2_servicio s
    LEFT JOIN sc2_unidad u ON s.id_unidad = u.id
    WHERE s.servicio_activo = 1
      AND s.servicio_nombre IS NOT NULL
      AND TRIM(s.servicio_nombre) != ''
    ORDER BY u.nombre, s.servicio_nombre
  `);
  return rows;
}

module.exports = { pool, getAllServices };
