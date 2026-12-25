use crate::sperren;
use std::collections::VecDeque;
use std::sync::Mutex;
use std::time::Duration;
use tokio::time::Instant;

/// Höchstens so viele Anfragen in jeder Minute; wer zu früh kommt, wartet.
pub(crate) struct Bremse {
    je_minute: usize,
    letzte: Mutex<VecDeque<Instant>>,
}

const MINUTE: Duration = Duration::from_secs(60);

impl Bremse {
    pub fn neu(je_minute: usize) -> Self {
        Self {
            je_minute,
            letzte: Default::default(),
        }
    }

    pub async fn warten(&self) {
        loop {
            let frei = {
                let mut l = sperren(&self.letzte);
                let jetzt = Instant::now();
                while l.front().is_some_and(|t| jetzt - *t >= MINUTE) {
                    l.pop_front();
                }
                if l.len() < self.je_minute {
                    l.push_back(jetzt);
                    return;
                }
                l[0] + MINUTE
            };
            tokio::time::sleep_until(frei).await;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn haelt_die_grenze() {
        let b = Bremse::neu(3);
        for _ in 0..3 {
            b.warten().await;
        }
        let vierte = tokio::time::timeout(Duration::from_millis(50), b.warten());
        assert!(vierte.await.is_err());
    }
}
