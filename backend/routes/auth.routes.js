import express from 'express'
import rateLimit from 'express-rate-limit'
import { handleRegisterUser,handleLoginUser , handleLogoutUser, handleRefreshToken, handleForgotPassword, handleResetPassword } from '../controllers/auth.controller.js'
import { gymLoginController, getAlumnoInfoController } from '../controllers/gymLogin.controller.js'
import { verifyToken } from '../middleware/auth.js'
import { requireRole } from '../middleware/requireRole.js'
import { limitar, limiteIngresoPortal } from '../utilities/limites.js'

const router = express.Router()

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 50,
  skipSuccessfulRequests: true, // solo cuenta intentos fallidos
  message: { error: 'Demasiados intentos. Intentá de nuevo en 15 minutos.' },
  standardHeaders: true,
  legacyHeaders: false,
})

router.post('/register', authLimiter, verifyToken, requireRole(1, 2), handleRegisterUser)
router.post('/login', authLimiter, handleLoginUser)
router.post('/refresh', authLimiter, handleRefreshToken)
router.post('/logout', verifyToken, handleLogoutUser)
router.post("/forgot-password", limitar({ max: 10 }), handleForgotPassword)
router.post("/reset-password", limitar({ max: 20 }), handleResetPassword)
router.post('/gym-login', limiteIngresoPortal, gymLoginController)
router.get('/gym-alumno/:gym_id/:dni', limiteIngresoPortal, getAlumnoInfoController)

export default router