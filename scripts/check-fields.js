require('dotenv').config();
const mysql = require('mysql2/promise');
(async () => {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST, user: process.env.DB_USER,
    password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
    port: parseInt(process.env.DB_PORT) || 3306
  });

  const [acc] = await conn.query("SELECT acreditacion, COUNT(*) as n FROM sc2_servicio WHERE servicio_activo=1 AND acreditacion IS NOT NULL AND TRIM(acreditacion)!='' GROUP BY acreditacion ORDER BY n DESC LIMIT 10");
  console.log('Valores acreditacion:'); acc.forEach(r => console.log(' ', r.acreditacion, '->', r.n));

  const [inn] = await conn.query("SELECT servicio_certificacion_inn, COUNT(*) as n FROM sc2_servicio WHERE servicio_activo=1 AND servicio_certificacion_inn IS NOT NULL AND TRIM(servicio_certificacion_inn)!='' GROUP BY servicio_certificacion_inn ORDER BY n DESC LIMIT 10");
  console.log('Valores certificacion_inn:'); inn.forEach(r => console.log(' ', r.servicio_certificacion_inn, '->', r.n));

  const [normas] = await conn.query("SELECT servicio_norma, COUNT(*) as n FROM sc2_servicio WHERE servicio_activo=1 AND servicio_norma IS NOT NULL AND TRIM(servicio_norma)!='' GROUP BY servicio_norma ORDER BY n DESC LIMIT 15");
  console.log('Normas mas frecuentes:'); normas.forEach(r => console.log(' ', r.servicio_norma, '->', r.n));

  await conn.end();
})().catch(console.error);
