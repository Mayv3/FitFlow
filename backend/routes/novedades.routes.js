import express from 'express'
import { verifyToken } from '../middleware/auth.js'
import { supaPerRequest } from '../middleware/supaPerRequest.js'
import {
  getNovedades,
  getNovedadById,
  createNovedad,
  updateNovedad,
  deleteNovedad,
  toggleActivoNovedad,
  updateOrdenNovedad,
  getNovedadesActivas
} from '../controllers/novedades.controller.js'
import { subirImagen } from '../middleware/uploadImage.js';
import { requireRole } from '../middleware/requireRole.js';
import { uploadNovedadImage } from '../controllers/novedades.controller.js';

const router = express.Router()

// Las novedades son el blog de la plataforma, visible en todos los gimnasios:
// solo el OWNER las escribe.
const ownerOnly = requireRole(1)

router.use(verifyToken)
router.use(supaPerRequest)

// Rutas estáticas primero (antes de las rutas con :id)
router.get('/', getNovedades)
router.get('/activas', getNovedadesActivas)
router.post('/', ownerOnly, createNovedad)
router.post('/upload-image', ownerOnly, subirImagen('image'), uploadNovedadImage);

// Rutas con parámetros dinámicos después
router.get('/:id', getNovedadById)
router.put('/:id', ownerOnly, updateNovedad)
router.delete('/:id', ownerOnly, deleteNovedad)
router.patch('/:id/activo', ownerOnly, toggleActivoNovedad)
router.patch('/:id/orden', ownerOnly, updateOrdenNovedad)

export default router