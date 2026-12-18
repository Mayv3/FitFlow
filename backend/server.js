import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import http from 'http';

import alumnosRoutes from './routes/members.routes.js';
import pagosRoutes from './routes/payments.routes.js';
import rolesRoutes from './routes/roles.routes.js';
import asistenciasRoutes from './routes/attendance.routes.js';
import authRoutes from './routes/auth.routes.js'
import gymsRoutes from './routes/gyms.routes.js'
import statsRoutes from './routes/stats.routes.js'
import planesRoutes from './routes/planes.routes.js';
import paymentMethodsRoutes from './routes/paymentMethods.routes.js';
import servicesRoutes from './routes/services.routes.js';
import appointmentsRoutes from "./routes/appointments.routes.js"
import appointmentsPublicRoutes from "./routes/appointments.public.routes.js"
import usersRoutes from "./routes/users.routes.js"
import clasesRoutes from "./routes/clases.routes.js"
import sesionesRoutes from "./routes/sesiones.routes.js"
import gymPlansRoutes from "./routes/gymPlans.routes.js"
import suscriptionsRoutes from "./routes/suscriptions.routes.js"
import productosRoutes from "./routes/productos.routes.js"
import emailsRoutes from "./routes/emails.routes.js"
import novedadesRoutes from "./routes/novedades.routes.js"
import whatsappRoutes from "./routes/whatsapp.routes.js"
import integracionesRoutes from "./routes/integraciones.routes.js"
import { ensureConnectedGyms } from './services/whatsapp/reminders.js'
import { workerEnvios } from './services/cola/worker.js'

import { supabaseAdmin } from './config/supabaseClient.js'
import { verifyToken } from '../backend/middleware/auth.js'
import { createServer } from 'http';
import { Server } from 'socket.io';
import { supaPerRequest } from './middleware/supaPerRequest.js';
import { cuentaActiva } from './services/cuentas.supabase.js';
import { ocultarErroresInternos, manejadorDeErrores } from './utilities/errores.js';

// await enviarEmailsPorVencer(); // Comentado - ahora se usa via endpoint

dotenv.config({ path: '.env.local' }); // development (local Supabase)
// dotenv.config();                     // production

const app = express();

// Render termina la conexión TLS en su proxy y reenvía la IP del cliente en
// X-Forwarded-For. Confiar en ese único proxy permite que express-rate-limit
// identifique correctamente a cada visitante.
app.set('trust proxy', 1);

const allowedOrigins = [
  "http://localhost:3000",
  "https://fit-flow-rouge.vercel.app",
  "https://fit-flow-f7a3ewq3f-mavy3s-projects.vercel.app",
  "https://fitnessflow.com.ar",
  "https://www.fitnessflow.com.ar"
];

app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);

    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error("Not allowed by CORS"));
  },
  credentials: true,
}));

app.use(helmet());
app.use(ocultarErroresInternos);
app.use(express.json());


// supaPerRequest lo monta cada router; montarlo acá también creaba dos clientes por request.
app.use('/api/alumnos', verifyToken, alumnosRoutes);
app.use('/api/pagos', verifyToken, pagosRoutes);
app.use('/api/planes', verifyToken, planesRoutes);

app.use('/api/turnos', appointmentsRoutes);

app.use('/api/stats', verifyToken, supaPerRequest, statsRoutes);

app.use('/api/roles', verifyToken, rolesRoutes);
app.use('/api/asistencias', asistenciasRoutes);
app.use('/api/gyms', gymsRoutes)

app.use('/api/servicios', servicesRoutes);

app.use('/api/public/appointments', appointmentsPublicRoutes);
app.use("/api/users", verifyToken, usersRoutes)
app.use('/api/clases', verifyToken, clasesRoutes);
app.use('/api/sesiones', sesionesRoutes);
app.use('/api/gym-plans', verifyToken, gymPlansRoutes);
app.use('/api/suscriptions', verifyToken, suscriptionsRoutes);
app.use('/api/productos', productosRoutes);

app.use('/api/novedades', novedadesRoutes);

app.use('/api/payment-methods', paymentMethodsRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/emails', emailsRoutes);
app.use('/api/whatsapp', whatsappRoutes);
app.use('/api/integraciones', integracionesRoutes);

app.get('/ping', (req, res) => res.sendStatus(200));
app.use(manejadorDeErrores);

const PORT = process.env.PORT || 3001;

const server = createServer(app);

const io = new Server(server, {
  cors: {
    origin: allowedOrigins,
    credentials: true,
  },
});

io.on('connection', async (socket) => {
  try {
    const token = socket.handshake.auth?.token
    if (!token) return

    const { data: { user }, error } = await supabaseAdmin.auth.getUser(token)
    if (error || !user || !(await cuentaActiva(user.id))) return

    const gymId = user.app_metadata?.gym_id
    if (typeof gymId === 'string' && gymId) {
      socket.join(`gym:${gymId}`)
    }
  } catch (e) {
    console.warn('[socket] auth error:', e?.message)
  }
});

app.set('io', io);

export function emitToGym(gymId, event, payload) {
  io.to(`gym:${gymId}`).emit(event, payload);
}

server.listen(PORT, () => {
  console.log(`Servidor corriendo en http://localhost:${PORT}`);

  // Solo UN proceso puede tener el socket de WhatsApp abierto por gym: dos
  // procesos con las mismas credenciales (ej. este server local + Render)
  // provocan un loop de reconexión 440 que tira abajo los envíos reales.
  // WHATSAPP_WORKER=true va SOLO en Render (o en quien sea la instancia
  // designada) — nunca en .env.local, así levantar el backend en la
  // compu no le pelea la sesión al servidor de producción.
  if (process.env.WHATSAPP_WORKER === 'true') {
    ensureConnectedGyms().catch((e) =>
      console.warn('[wa boot] ensureConnectedGyms failed:', e.message)
    );
    // La cola de envíos (WhatsApp + emails) se procesa en este mismo proceso,
    // que es el que tiene los sockets de WhatsApp. Retoma lo pendiente.
    workerEnvios.iniciar();
    console.log('[cola] worker de envíos iniciado.');
  } else {
    console.log('[wa boot] WHATSAPP_WORKER != "true" — no conecto WhatsApp ni proceso la cola de envíos desde este proceso.');
  }
});
