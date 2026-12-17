//! Salami: NBT aus fremden Welten und Modpacks (`level.dat`, `servers.dat`) lesen. Der Parser ruft
//! sich je Verschachtelung selbst auf; eine präparierte Datei mit Millionen Ebenen würde den
//! Launcher zum Absturz bringen. Deshalb erst die Tiefe zählen, dann lesen.

use serde::de::DeserializeOwned;

/// Wie in Minecraft selbst.
const MAX_DEPTH: usize = 512;

pub fn from_bytes<T: DeserializeOwned>(bytes: &[u8]) -> Result<T, fastnbt::error::Error> {
    if !depth_ok(bytes) {
        return Err(serde::de::Error::custom("NBT is nested too deeply"));
    }
    fastnbt::from_bytes(bytes)
}

struct Reader<'a>(&'a [u8]);

impl Reader<'_> {
    fn skip(&mut self, count: usize) -> Option<()> {
        self.0 = self.0.get(count..)?;
        Some(())
    }
    fn u8(&mut self) -> Option<u8> {
        let value = *self.0.first()?;
        self.skip(1)?;
        Some(value)
    }
    fn text(&mut self) -> Option<()> {
        let length = u16::from_be_bytes([self.u8()?, self.u8()?]);
        self.skip(length as usize)
    }
    fn length(&mut self) -> Option<usize> {
        let length = i32::from_be_bytes([self.u8()?, self.u8()?, self.u8()?, self.u8()?]);
        Some(length.max(0) as usize)
    }
}

enum Frame {
    Compound,
    List { tag: u8, left: usize },
}

/// `false` nur bei zu tiefer Verschachtelung. Kaputte Daten lehnt der eigentliche Parser an
/// derselben Stelle ab, tiefer als bis dorthin kommt auch er nicht.
fn depth_ok(bytes: &[u8]) -> bool {
    walk(bytes).unwrap_or(true)
}

fn walk(bytes: &[u8]) -> Option<bool> {
    let mut reader = Reader(bytes);
    if reader.u8()? != 10 {
        return Some(true);
    }
    reader.text()?;
    let mut stack = vec![Frame::Compound];
    while let Some(frame) = stack.last_mut() {
        let tag = match frame {
            Frame::Compound => match reader.u8()? {
                0 => {
                    stack.pop();
                    continue;
                }
                tag => {
                    reader.text()?;
                    tag
                }
            },
            Frame::List { left: 0, .. } => {
                stack.pop();
                continue;
            }
            Frame::List { tag, left } => {
                *left -= 1;
                *tag
            }
        };
        match tag {
            // leere Elemente verbrauchen keine Bytes – nicht milliardenfach durchzählen
            0 => {
                stack.pop();
            }
            1 => reader.skip(1)?,
            2 => reader.skip(2)?,
            3 | 5 => reader.skip(4)?,
            4 | 6 => reader.skip(8)?,
            7 => {
                let count = reader.length()?;
                reader.skip(count)?
            }
            8 => reader.text()?,
            9 => {
                let tag = reader.u8()?;
                let left = reader.length()?;
                stack.push(Frame::List { tag, left });
            }
            10 => stack.push(Frame::Compound),
            11 => {
                let count = reader.length()?;
                reader.skip(count.checked_mul(4)?)?
            }
            12 => {
                let count = reader.length()?;
                reader.skip(count.checked_mul(8)?)?
            }
            _ => return None,
        }
        if stack.len() > MAX_DEPTH {
            return Some(false);
        }
    }
    Some(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn nested(depth: usize) -> Vec<u8> {
        let mut bytes = vec![10, 0, 0];
        for _ in 0..depth {
            bytes.extend([10, 0, 1, b'a']);
        }
        bytes.extend(std::iter::repeat(0).take(depth + 1));
        bytes
    }

    #[test]
    fn rejects_deep_nesting_but_reads_normal_files() {
        assert!(from_bytes::<fastnbt::Value>(&nested(20)).is_ok());
        assert!(from_bytes::<fastnbt::Value>(&nested(2_000_000)).is_err());
        // Listen in Listen: Wurzel, dann je Ebene „Liste mit einem Element vom Typ Liste“
        let mut lists = vec![10, 0, 0, 9, 0, 1, b'a'];
        for _ in 0..1_000_000 {
            lists.extend([9, 0, 0, 0, 1]);
        }
        assert!(from_bytes::<fastnbt::Value>(&lists).is_err());
    }

    #[test]
    fn every_tag_type_is_walked() {
        #[derive(serde::Serialize)]
        struct All {
            byte: i8,
            long: i64,
            text: String,
            double: f64,
            ints: fastnbt::IntArray,
            longs: fastnbt::LongArray,
            bytes: fastnbt::ByteArray,
            list: Vec<String>,
            empty: Vec<i32>,
        }
        let all = All {
            byte: 1,
            long: 2,
            text: "hallo".into(),
            double: 1.5,
            ints: fastnbt::IntArray::new(vec![1, 2, 3]),
            longs: fastnbt::LongArray::new(vec![1, 2]),
            bytes: fastnbt::ByteArray::new(vec![1]),
            list: vec!["a".into(), "b".into()],
            empty: vec![],
        };
        let bytes = fastnbt::to_bytes(&all).unwrap();
        assert_eq!(walk(&bytes), Some(true));
    }
}
