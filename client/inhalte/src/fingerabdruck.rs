//! Fingerabdruck von CurseForge: MurmurHash2 (32 Bit, Startwert 1) ohne Leerraumzeichen.

use std::io::{self, BufRead, BufReader, Read, Seek};

struct Murmur2 {
    h: u32,
    rest: [u8; 4],
    n: usize,
}

const M: u32 = 0x5bd1_e995;

impl Murmur2 {
    fn neu(start: u32, laenge: u32) -> Self {
        Self {
            h: start ^ laenge,
            rest: [0; 4],
            n: 0,
        }
    }

    fn dazu(&mut self, b: u8) {
        self.rest[self.n] = b;
        self.n += 1;
        if self.n == 4 {
            let mut k = u32::from_le_bytes(self.rest).wrapping_mul(M);
            k ^= k >> 24;
            self.h = self.h.wrapping_mul(M) ^ k.wrapping_mul(M);
            self.n = 0;
        }
    }

    fn fertig(mut self) -> u32 {
        if self.n > 0 {
            for (i, b) in self.rest[..self.n].iter().enumerate() {
                self.h ^= u32::from(*b) << (8 * i);
            }
            self.h = self.h.wrapping_mul(M);
        }
        self.h ^= self.h >> 13;
        self.h = self.h.wrapping_mul(M);
        self.h ^ (self.h >> 15)
    }
}

/// Liest zweimal: Der Rechenweg braucht zuerst die Länge ohne Leerraum.
pub fn fingerabdruck(mut quelle: impl Read + Seek) -> io::Result<u32> {
    let mut durchgehen = |arbeit: &mut dyn FnMut(u8)| -> io::Result<()> {
        quelle.rewind()?;
        let mut puffer = BufReader::with_capacity(128 * 1024, &mut quelle);
        loop {
            let stueck = puffer.fill_buf()?;
            if stueck.is_empty() {
                return Ok(());
            }
            stueck
                .iter()
                .filter(|b| !matches!(b, 9 | 10 | 13 | 32))
                .for_each(|b| arbeit(*b));
            let n = stueck.len();
            puffer.consume(n);
        }
    };
    let mut laenge = 0u32;
    durchgehen(&mut |_| laenge = laenge.wrapping_add(1))?;
    let mut m = Murmur2::neu(1, laenge);
    durchgehen(&mut |b| m.dazu(b))?;
    Ok(m.fertig())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    /// Öffentliche Prüfwerte der Kafka-Tests für dasselbe Verfahren (anderer Startwert).
    #[test]
    fn rechenweg_stimmt() {
        for (text, soll) in [
            ("21", -973932308i32),
            ("foobar", -790332482),
            ("a-little-bit-long-string", -985981536),
            ("a-little-bit-longer-string", -1486304829),
            ("abc", 479470107),
        ] {
            let mut m = Murmur2::neu(0x9747_b28c, text.len() as u32);
            text.bytes().for_each(|b| m.dazu(b));
            assert_eq!(m.fertig() as i32, soll, "{text}");
        }
    }

    #[test]
    fn leerraum_zaehlt_nicht() {
        let f = |t: &str| fingerabdruck(Cursor::new(t.as_bytes())).unwrap();
        assert_eq!(f("a b\tc\r\nd e"), f("abcde"));
        assert_ne!(f("abcde"), f("abcdf"));
        assert_ne!(f("a\u{b}b"), f("ab"));
    }
}
