'use client'
import { useState, useEffect } from 'react'
import { useParams, useRouter } from 'next/navigation'
import {
    Box,
    Container,
    Paper,
    TextField,
    Button,
    Typography,
    Stack,
    Alert,
    CircularProgress,
} from '@mui/material'
import { slugify } from '@/utils/slugify'
import { api } from '@/lib/api'
import { notify } from '@/lib/toast'
import { Gym } from '@/models/Gym/Gym'
import { portalApi, cerrarSesionPortal, PORTAL_TOKEN_KEY } from '@/lib/portalApi'
import { getApiErrorMessage } from '@/utils/errors/apiError'

export default function GymLoginPage() {
    const params = useParams()
    const router = useRouter()
    const gymSlug = params.gymSlug as string

    const [dni, setDni] = useState('')
    const [codigo, setCodigo] = useState('')
    // Paso 1: DNI. Paso 2: el código que llegó por mail.
    const [codigoPedido, setCodigoPedido] = useState(false)
    const [loading, setLoading] = useState(false)
    const [gymLoading, setGymLoading] = useState(true)
    const [gymInfo, setGymInfo] = useState<Gym | null>(null)
    const [error, setError] = useState('')

    // Cargar información del gimnasio
    useEffect(() => {
        const fetchGymInfo = async () => {
            try {
                setGymLoading(true)
                // Buscar gym por nombre (el slug es el nombre)
                const response = await api.get<Gym[]>(`/api/gyms`)

                // Buscar el gym cuyo nombre coincida con el slug
                const gym = response.data.find((g) =>
                    slugify(g.name) === gymSlug
                )

                if (gym) {
                    setGymInfo(gym)
                } else {
                    setError('Gimnasio no encontrado')
                }
            } catch (err) {
                console.error('Error cargando gimnasio:', err)
                setError('Error al cargar información del gimnasio')
            } finally {
                setGymLoading(false)
            }
        }

        fetchGymInfo()
    }, [gymSlug])

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault()
        
        if (!dni.trim()) {
            notify.error('Por favor ingresa tu DNI')
            return
        }

        // Validar que el DNI solo contenga números
        if (!/^\d+$/.test(dni.trim())) {
            notify.error('El DNI solo debe contener números')
            return
        }

        // Validar longitud del DNI (7-8 dígitos)
        if (dni.trim().length < 7 || dni.trim().length > 8) {
            notify.error('El DNI debe tener entre 7 y 8 dígitos')
            return
        }

        if (!gymInfo) {
            notify.error('Información del gimnasio no disponible')
            return
        }

        try {
            setLoading(true)

            if (!codigoPedido) {
                await portalApi.post('/api/portal/codigo', { gym_id: gymInfo.id, dni: dni.trim() })
                setCodigoPedido(true)
                return
            }

            if (!/^\d{6}$/.test(codigo)) {
                notify.error('El código tiene 6 números')
                return
            }

            const { data } = await portalApi.post<{ token: string }>('/api/portal/verificar', {
                gym_id: gymInfo.id,
                dni: dni.trim(),
                codigo,
            })

            cerrarSesionPortal()
            localStorage.setItem(PORTAL_TOKEN_KEY, data.token)
            localStorage.setItem('gym_id', gymInfo.id)
            localStorage.setItem('gym_slug', gymSlug)

            router.push(`/gym/${gymSlug}/panel`)
        } catch (err) {
            console.error('Error en login:', err)
            notify.error(getApiErrorMessage(err) || 'No pudimos ingresar. Probá de nuevo.')
        } finally {
            setLoading(false)
        }
    }

    const cambiarDni = () => {
        setCodigoPedido(false)
        setCodigo('')
    }

    if (gymLoading) {
        return (
            <Box
                sx={{
                    minHeight: '100vh',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                }}
            >
                <CircularProgress />
            </Box>
        )
    }

    if (error) {
        return (
            <Container maxWidth="sm">
                <Box
                    sx={{
                        minHeight: '100vh',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                    }}
                >
                    <Alert severity="error">{error}</Alert>
                </Box>
            </Container>
        )
    }

    return (
        <Box
            sx={{
                minHeight: '100vh',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                bgcolor: 'background.default',
                py: 4,
            }}
        >
            <Container maxWidth="sm">
                <Paper
                    elevation={3}
                    sx={{
                        p: { xs: 3, sm: 4 },
                        borderRadius: 2,
                    }}
                >
                    <Stack spacing={3} alignItems="center">
                        {/* Logo o nombre del gym */}
                        <Box textAlign="center">
                            <Typography variant="h4" fontWeight="bold" gutterBottom>
                                {gymInfo?.name}
                            </Typography>
                            <Typography variant="body2" color="text.secondary">
                                Portal de acceso para socios
                            </Typography>
                        </Box>

                        {/* Formulario de login */}
                        <Box component="form" onSubmit={handleLogin} sx={{ width: '100%' }}>
                            <Stack spacing={3}>
                                <TextField
                                    label="DNI"
                                    placeholder="Ingresa tu DNI (7-8 dígitos)"
                                    value={dni}
                                    onChange={(e) => {
                                        // Solo permitir números
                                        const value = e.target.value.replace(/\D/g, '')
                                        // Limitar a 8 dígitos
                                        if (value.length <= 8) {
                                            setDni(value)
                                        }
                                    }}
                                    fullWidth
                                    required
                                    autoFocus
                                    disabled={codigoPedido}
                                    type="text"
                                    inputProps={{
                                        inputMode: 'numeric',
                                        maxLength: 8,
                                    }}
                                    helperText="Ingresa tu DNI sin puntos ni espacios"
                                />

                                {codigoPedido && (
                                    <>
                                        <Alert severity="info">
                                            Si tu DNI está registrado y tiene un email cargado, te enviamos un código.
                                            ¿No llega? Revisá el spam o pedí en recepción que carguen tu email.
                                        </Alert>
                                        <TextField
                                            label="Código"
                                            placeholder="6 números"
                                            value={codigo}
                                            onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                            fullWidth
                                            required
                                            autoFocus
                                            autoComplete="one-time-code"
                                            inputProps={{ inputMode: 'numeric', maxLength: 6 }}
                                        />
                                    </>
                                )}

                                <Button
                                    type="submit"
                                    variant="contained"
                                    size="large"
                                    fullWidth
                                    disabled={loading}
                                >
                                    {loading ? <CircularProgress size={24} /> : codigoPedido ? 'Ingresar' : 'Enviarme el código'}
                                </Button>

                                {codigoPedido && (
                                    <Button variant="text" onClick={cambiarDni} disabled={loading}>
                                        Cambiar DNI o pedir otro código
                                    </Button>
                                )}
                            </Stack>
                        </Box>

                        {/* Información adicional */}
                        <Box textAlign="center">
                            <Typography variant="caption" color="text.secondary">
                                ¿No tienes acceso? Consulta en recepción
                            </Typography>
                        </Box>
                    </Stack>
                </Paper>
            </Container>
        </Box>
    )
}
