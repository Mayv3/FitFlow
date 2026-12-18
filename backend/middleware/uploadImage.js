import multer from 'multer';
import { tipoDeImagen } from '../utilities/imagen.js';

const PERMITIDOS = ['image/jpeg', 'image/png', 'image/webp'];
const MENSAJE = 'Solo se permiten imágenes JPG, PNG o WebP';

const subida = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 5 * 1024 * 1024, // 5MB
        files: 1,
        fields: 5,
        parts: 6,
    },
    fileFilter: (req, file, cb) => {
        if (!PERMITIDOS.includes(file.mimetype)) {
            return cb(new Error(MENSAJE));
        }
        cb(null, true);
    },
});

/** Recibe un único archivo `campo` y comprueba que de verdad sea una imagen. */
export function subirImagen(campo) {
    const recibir = subida.single(campo);
    return (req, res, next) => {
        recibir(req, res, (err) => {
            if (err) {
                const grande = err.code === 'LIMIT_FILE_SIZE';
                return res.status(grande ? 413 : 400).json({
                    message: grande ? 'La imagen no puede pesar más de 5 MB' : MENSAJE,
                });
            }
            if (req.file && !tipoDeImagen(req.file.buffer)) {
                return res.status(400).json({ message: MENSAJE });
            }
            next();
        });
    };
}
