//! Límite de intentos en memoria (ventana deslizante): p. ej. 5 por IP y 5 por usuario cada 15 minutos.
//! Se pierde al reiniciar el proceso; basta para frenar el abuso de los endpoints de contraseña.

use std::collections::HashMap;
use std::time::{Duration, Instant};
use tokio::sync::Mutex;

pub struct Limitador {
    max: usize,
    ventana: Duration,
    intentos: Mutex<HashMap<String, Vec<Instant>>>,
}

impl Limitador {
    pub fn new(max: usize, ventana: Duration) -> Self {
        Limitador {
            max,
            ventana,
            intentos: Mutex::new(HashMap::new()),
        }
    }

    /// 5 intentos cada 15 minutos.
    pub fn por_defecto() -> Self {
        Self::new(5, Duration::from_secs(15 * 60))
    }

    /// Registra un intento con `clave` y dice si está dentro del límite. Superado el límite el intento
    /// no se cuenta (no alarga el bloqueo indefinidamente).
    pub async fn permitir(&self, clave: &str) -> bool {
        let ahora = Instant::now();
        let mut m = self.intentos.lock().await;
        // limpieza perezosa para que el mapa no crezca sin límite
        if m.len() > 10_000 {
            m.retain(|_, v| v.iter().any(|t| ahora.duration_since(*t) < self.ventana));
        }
        let v = m.entry(clave.to_string()).or_default();
        v.retain(|t| ahora.duration_since(*t) < self.ventana);
        if v.len() >= self.max {
            return false;
        }
        v.push(ahora);
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn bloquea_al_sexto_intento_y_por_clave() {
        let l = Limitador::por_defecto();
        for _ in 0..5 {
            assert!(l.permitir("ip:1").await);
        }
        assert!(!l.permitir("ip:1").await);
        assert!(l.permitir("ip:2").await);
    }

    #[tokio::test]
    async fn la_ventana_caduca() {
        let l = Limitador::new(1, Duration::from_millis(30));
        assert!(l.permitir("k").await);
        assert!(!l.permitir("k").await);
        tokio::time::sleep(Duration::from_millis(40)).await;
        assert!(l.permitir("k").await);
    }
}
