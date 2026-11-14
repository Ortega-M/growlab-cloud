const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Estado actual del invernadero
let estadoGrowLab = {
  humSuelo: 0,
  phSuelo: 0,
  tempSuelo: 0,
  humAmb: 65,
  riego: false,
  luz: false,
  modoAuto: false,
  umbralHumedad: 45,
  riegoProgramadoActivo: false,
  horaProgramada: '14:00',
  duracionProgramada: 15, // Duración en segundos (configurable desde la web)
  ultimaActualizacion: null
};

let historial = [];
let ultimoMinutoRegado = '';
let finRiegoProgramado = 0;

// Verificador cada segundo para el riego programado por hora (Zona horaria México)
setInterval(() => {
  const ahora = new Date();
  const horaMX = ahora.toLocaleTimeString('es-MX', {
    timeZone: 'America/Mexico_City',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
  const fechaHoy = ahora.toLocaleDateString('es-MX', { timeZone: 'America/Mexico_City' });
  const marcaMinuto = `${fechaHoy}_${horaMX}`;

  if (
    estadoGrowLab.riegoProgramadoActivo &&
    horaMX === estadoGrowLab.horaProgramada &&
    ultimoMinutoRegado !== marcaMinuto
  ) {
    ultimoMinutoRegado = marcaMinuto;
    estadoGrowLab.riego = true;
    const ms = Math.max(1, Number(estadoGrowLab.duracionProgramada)) * 1000;
    finRiegoProgramado = Date.now() + ms;
  }

  if (finRiegoProgramado > 0 && Date.now() > finRiegoProgramado) {
    finRiegoProgramado = 0;
    estadoGrowLab.riego = false;
  }
}, 1000);

// Ruta 1: El ESP32 envía lecturas de sensores (POST)
app.post('/api/datos', (req, res) => {
  const { humSuelo, phSuelo, tempSuelo, humAmb } = req.body;

  estadoGrowLab.humSuelo = humSuelo ?? estadoGrowLab.humSuelo;
  estadoGrowLab.phSuelo = phSuelo ?? estadoGrowLab.phSuelo;
  estadoGrowLab.tempSuelo = tempSuelo ?? estadoGrowLab.tempSuelo;
  estadoGrowLab.humAmb = humAmb ?? 65;
  estadoGrowLab.ultimaActualizacion = new Date().toISOString();

  if (estadoGrowLab.modoAuto && finRiegoProgramado === 0) {
    estadoGrowLab.riego = estadoGrowLab.humSuelo < estadoGrowLab.umbralHumedad;
  }

  historial.push({
    hora: new Date().toLocaleTimeString('es-MX', {
      timeZone: 'America/Mexico_City',
      hour12: false
    }),
    humSuelo: estadoGrowLab.humSuelo,
    phSuelo: estadoGrowLab.phSuelo,
    tempSuelo: estadoGrowLab.tempSuelo
  });
  if (historial.length > 20) historial.shift();

  res.json({
    riego: estadoGrowLab.riego,
    luz: estadoGrowLab.luz
  });
});

// Ruta 2: La página web consulta estado e historial (GET)
app.get('/api/estado', (req, res) => {
  res.json({ estado: estadoGrowLab, historial });
});

// Ruta 3: La página web envía órdenes de control o programación (POST)
app.post('/api/control', (req, res) => {
  const { accion, valor } = req.body;

  if (accion === 'riego' && !estadoGrowLab.modoAuto) {
    finRiegoProgramado = 0;
    estadoGrowLab.riego = !estadoGrowLab.riego;
  } else if (accion === 'luz') {
    estadoGrowLab.luz = !estadoGrowLab.luz;
  } else if (accion === 'modoAuto') {
    estadoGrowLab.modoAuto = Boolean(valor);
    if (estadoGrowLab.modoAuto) {
      estadoGrowLab.riego = estadoGrowLab.humSuelo < estadoGrowLab.umbralHumedad;
    }
  } else if (accion === 'umbral') {
    estadoGrowLab.umbralHumedad = Number(valor);
  } else if (accion === 'riegoProgramadoActivo') {
    estadoGrowLab.riegoProgramadoActivo = Boolean(valor);
  } else if (accion === 'horaProgramada') {
    estadoGrowLab.horaProgramada = String(valor);
  } else if (accion === 'duracionProgramada') {
    estadoGrowLab.duracionProgramada = Math.max(1, Number(valor));
  }

  res.json(estadoGrowLab);
});

app.listen(PORT, () => {
  console.log(`Servidor GrowLab corriendo en http://localhost:${PORT}`);
});